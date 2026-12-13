#!/usr/bin/env python3
"""Repository validator for anzu-rewrites (zero external dependencies).

Enforces:
1. registry.json (schema v2) integrity & bidirectional consistency with modules/ and assets/
   - Supports origin: "upstream" (1 upstream), "composed" (1+ upstreams), "original" (0 upstreams)
2. UTF-8 (no BOM), LF line endings, and anti-HTML-error-page sanity checks
3. Zero third-party runtime asset URL leaks (strict self-hosting under raw_base)
4. Clash (clash.md / Clash-Client) syntax, Loon/Surge family isolation, and merge-conflict checks
5. Static JavaScript security scanning on vendored scripts
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
REGISTRY_PATH = ROOT / "registry.json"

ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

VALID_FAMILIES = {"loon", "surge"}
VALID_ORIGINS = {"upstream", "composed", "original"}
VALID_UPSTREAM_KINDS = {"module", "script", "rule", "jq", "mock"}
VALID_ASSET_KINDS = {"script", "rule", "jq", "mock", "icon"}
VALID_AUDIT_STATUSES = {"passed", "passed_with_patches"}

FORBIDDEN_SECTIONS = {
    "proxy",
    "proxygroup",
    "replica",
    "plugin",
    "rewrite_local",
    "rewrite_remote",
    "filter_local",
    "filter_remote",
    "task_local",
    "server_local",
    "server_remote",
    "http_backend",
}

LOON_ONLY_SECTIONS = {"rewrite", "argument"}
SURGE_ONLY_SECTIONS = {"headerrewrite", "bodyrewrite", "maplocal"}

FORBIDDEN_RULE_TYPES = {
    "MATCH",
    "FINAL",
    "DEVICE-NAME",
    "MAC-ADDRESS",
    "CELLULAR-CARRIER",
    "CELLULAR-RADIO",
}

FORBIDDEN_MITM_KEYS = {"ca-p12", "ca-passphrase", "ca-keystore-name"}
OVERBROAD_MITM_HOSTS = {"*", "*.*", "*.com", "*.cn", "*.net", "*.org", "*.io", "*.app", "*.co"}

HTML_PREFIXES = (
    "<!doctype html",
    "<html",
    "<head",
    "<body",
    "<title",
    "<meta",
    "<script",
)

TEXT_ASSET_KINDS = {"script", "rule", "jq"}
JS_REMOTE_ASSET_RE = re.compile(
    r"""https?://[^\s"'`<>]+\.(?:js|mjs|cjs|plugin|lpx|sgmodule|module|list|jq)(?:[?#][^\s"'`<>]*)?""",
    re.IGNORECASE,
)
CLASH_UNSUPPORTED_WEB_API_RE = re.compile(
    r"\b(?:CompressionStream|DecompressionStream|ReadableStream|WritableStream|TransformStream)\b"
)
REQUEST_BODY_ACCESS_RE = re.compile(
    r"""\$request\s*\??\.\s*body\b|\$request\s*(?:\?\.)?\[\s*['"]body['"]\s*\]"""
)


class Reporter:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def error(self, scope: str, msg: str) -> None:
        self.errors.append(f"[ERROR] {scope}: {msg}")

    def warn(self, scope: str, code: str, msg: str, allow_warnings: set[str] | None = None) -> None:
        if allow_warnings and code in allow_warnings:
            return
        self.warnings.append(f"[WARN:{code}] {scope}: {msg}")


def normalize_section(name: str) -> str:
    return re.sub(r"\s+", "", name.strip().lower())


def is_comment_or_empty(line: str) -> bool:
    s = line.strip()
    return not s or s.startswith("#") or s.startswith(";") or s.startswith("//")


def is_newer_loon_syntax(line: str) -> bool:
    parts = line.strip().split(None, 2)
    if len(parts) < 2:
        return False
    w0, w1 = parts[0].lower(), parts[1].lower()
    if w0 in ("request", "response") and w1 == "if":
        return True
    if w0 == "cron" and re.search(r"\s+then\s+", line, re.IGNORECASE):
        return True
    if w0 in ("network-changed", "generic") and w1 == "then":
        return True
    return False


def is_classic_loon_script(line: str) -> bool:
    parts = line.strip().split(None, 1)
    if not parts:
        return False
    w0 = parts[0].lower()
    if w0 not in {"http-request", "http-response", "cron", "generic", "network-changed", "dns"}:
        return False
    rest = parts[1].lstrip() if len(parts) > 1 else ""
    return not rest.startswith("=")


def check_text_encoding(path: Path, rel: str, rep: Reporter) -> str | None:
    try:
        raw = path.read_bytes()
    except OSError as exc:
        rep.error(rel, f"cannot read file: {exc}")
        return None
    if raw.startswith(b"\xef\xbb\xbf"):
        rep.error(rel, "file contains UTF-8 BOM (must be UTF-8 without BOM)")
    if b"\r\n" in raw or b"\r" in raw:
        rep.error(rel, "file contains CR/CRLF line endings (must use LF only)")
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        rep.error(rel, f"not valid UTF-8: {exc}")
        return None


def looks_like_html_page(raw: bytes) -> bool:
    head = raw[:512]
    if head.startswith(b"\xef\xbb\xbf"):
        head = head[3:]
    text = head.decode("utf-8", errors="ignore").lstrip().lower()
    return any(text.startswith(prefix) for prefix in HTML_PREFIXES)


def looks_like_valid_icon(raw: bytes, path_str: str) -> bool:
    if len(raw) < 4:
        return False
    ext = Path(path_str).suffix.lower()
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return ext in ("", ".png")
    if raw.startswith(b"\xff\xd8\xff"):
        return ext in ("", ".jpg", ".jpeg")
    if raw.startswith((b"GIF87a", b"GIF89a")):
        return ext in ("", ".gif")
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return ext in ("", ".webp")
    if raw.startswith(b"\x00\x00\x01\x00"):
        return ext in ("", ".ico")
    if ext == ".svg":
        head = raw[:512].decode("utf-8", errors="ignore").lstrip().lower()
        return head.startswith("<svg") or (head.startswith("<?xml") and "<svg" in head)
    return False


_REGEX_PREV_KEYWORDS = {
    "return",
    "case",
    "throw",
    "in",
    "of",
    "typeof",
    "void",
    "delete",
    "new",
    "else",
    "do",
    "yield",
    "await",
}
_REGEX_PREV_CHARS = set("(=,:!&|?{};~^+-*%<>[\n")


def strip_js_comments(source: str) -> str:
    """Lexical JS comment stripper that preserves strings, template literals, and regexes.

    Prevents security-check bypasses where `/*` or `//` inside string/regex literals
    would otherwise cause naive regex stripping to swallow subsequent executable code.
    """
    out: list[str] = []
    n = len(source)
    i = 0
    last_non_ws = ""
    last_ident = ""
    # Stack of brace depths for `${...}` interpolations inside template literals.
    template_brace_stack: list[int] = []
    brace_depth = 0

    while i < n:
        ch = source[i]

        # Closing `}` of a template interpolation `${...}` resumes the template literal
        if ch == "}" and template_brace_stack and brace_depth == template_brace_stack[-1]:
            template_brace_stack.pop()
            out.append("}")
            i += 1
            # Continue scanning template literal body until closing `` ` `` or next `${`
            while i < n:
                tch = source[i]
                if tch == "\\":
                    out.append(source[i : i + 2])
                    i += 2
                    continue
                if tch == "`":
                    out.append("`")
                    i += 1
                    last_non_ws = "`"
                    last_ident = ""
                    break
                if tch == "$" and i + 1 < n and source[i + 1] == "{":
                    out.append("${")
                    i += 2
                    brace_depth += 1
                    template_brace_stack.append(brace_depth)
                    last_non_ws = "{"
                    last_ident = ""
                    break
                out.append(tch)
                i += 1
            continue

        # Single / double quoted string literals
        if ch in ("'", '"'):
            quote = ch
            out.append(ch)
            i += 1
            while i < n:
                sch = source[i]
                if sch == "\\":
                    out.append(source[i : i + 2])
                    i += 2
                    continue
                out.append(sch)
                i += 1
                if sch == quote or sch == "\n":
                    break
            last_non_ws = quote
            last_ident = ""
            continue

        # Template literal start
        if ch == "`":
            out.append("`")
            i += 1
            while i < n:
                tch = source[i]
                if tch == "\\":
                    out.append(source[i : i + 2])
                    i += 2
                    continue
                if tch == "`":
                    out.append("`")
                    i += 1
                    last_non_ws = "`"
                    last_ident = ""
                    break
                if tch == "$" and i + 1 < n and source[i + 1] == "{":
                    out.append("${")
                    i += 2
                    brace_depth += 1
                    template_brace_stack.append(brace_depth)
                    last_non_ws = "{"
                    last_ident = ""
                    break
                out.append(tch)
                i += 1
            continue

        # Comments or regex literal starting with `/`
        if ch == "/":
            nxt = source[i + 1] if i + 1 < n else ""
            if nxt == "/":
                out.append(" ")
                i += 2
                while i < n and source[i] != "\n":
                    i += 1
                continue
            if nxt == "*":
                out.append(" ")
                i += 2
                while i < n:
                    if source[i] == "*" and i + 1 < n and source[i + 1] == "/":
                        i += 2
                        break
                    if source[i] == "\n":
                        out.append("\n")
                    i += 1
                continue
            # Heuristic for regex literal vs division operator
            if not last_non_ws or last_non_ws in _REGEX_PREV_CHARS or last_ident in _REGEX_PREV_KEYWORDS:
                out.append("/")
                i += 1
                in_char_class = False
                while i < n:
                    rch = source[i]
                    if rch == "\\":
                        out.append(source[i : i + 2])
                        i += 2
                        continue
                    out.append(rch)
                    i += 1
                    if rch == "\n":
                        break
                    if in_char_class:
                        if rch == "]":
                            in_char_class = False
                    elif rch == "[":
                        in_char_class = True
                    elif rch == "/":
                        while i < n and source[i].isalpha():
                            out.append(source[i])
                            i += 1
                        break
                last_non_ws = "/"
                last_ident = ""
                continue

        if ch == "{":
            brace_depth += 1
        elif ch == "}":
            brace_depth = max(0, brace_depth - 1)

        if ch.isalpha() or ch in ("_", "$"):
            j = i + 1
            while j < n and (source[j].isalnum() or source[j] in ("_", "$")):
                j += 1
            ident = source[i:j]
            out.append(ident)
            last_ident = ident
            last_non_ws = ident[-1]
            i = j
            continue

        out.append(ch)
        if not ch.isspace():
            last_non_ws = ch
            last_ident = ""
        elif ch == "\n" and last_non_ws not in (")", "]", "}", "'", '"', "`"):
            last_non_ws = "\n"
        i += 1

    return "".join(out)


def strip_newer_loon_inline_comment(line: str) -> str:
    """Strip inline comments in newer Loon conditional syntax (matching ModuleLoonRewriteSyntax)."""
    n = len(line)
    i = 0
    while i < n:
        ch = line[i]
        if ch in (" ", "\t"):
            i += 1
            continue
        if i > 0 and line[i - 1] in (" ", "\t"):
            if ch in ("#", ";") or (ch == "/" and i + 1 < n and line[i + 1] == "/"):
                return line[:i].strip()
        j = i + 1
        if ch == '"':
            while j < n and line[j] != '"':
                j += 2 if line[j] == "\\" else 1
        elif ch == "`":
            while j < n and (line[j] != "`" or (j + 1 < n and line[j + 1] == "`")):
                j += 2 if line[j] == "`" else 1
        elif ch == "/":
            in_class = False
            while j < n:
                if line[j] == "\\":
                    j += 2
                    continue
                if in_class:
                    if line[j] == "]":
                        in_class = False
                elif line[j] == "[":
                    in_class = True
                elif line[j] == "/":
                    break
                j += 1
        elif ch == "$" and j < n and line[j] == "{":
            quote: str | None = None
            k = j + 1
            found = -1
            while k < n:
                x = line[k]
                if quote:
                    if x == quote:
                        quote = None
                elif x in ("'", '"'):
                    quote = x
                elif x == "}":
                    found = k
                    break
                k += 1
            if found == -1:
                return line.strip()
            j = found
        else:
            i += 1
            continue
        if j >= n:
            return line.strip()
        i = j + 1
    return line.strip()


def strip_inline_comment(line: str) -> str:
    if is_newer_loon_syntax(line):
        return strip_newer_loon_inline_comment(line)
    in_quote: str | None = None
    in_class = False
    i = 0
    n = len(line)
    while i < n:
        ch = line[i]
        prev = line[i - 1] if i > 0 else ""
        if ch == "\\":
            i += 2
            continue
        if in_quote:
            if ch == in_quote:
                in_quote = None
        elif in_class:
            if ch == "]":
                in_class = False
        elif ch in ('"', "'") and prev in ("", " ", "\t", "=", ","):
            in_quote = ch
        elif ch == "[":
            in_class = True
        elif prev in (" ", "\t"):
            if ch in ("#", ";") or (ch == "/" and i + 1 < n and line[i + 1] == "/"):
                return line[:i].strip()
        i += 1
    return line.strip()


def split_comma_respecting_quotes(text: str) -> list[str]:
    parts: list[str] = []
    buf: list[str] = []
    quote: str | None = None
    for ch in text:
        if quote:
            buf.append(ch)
            if ch == quote:
                quote = None
        elif ch in ('"', "'"):
            quote = ch
            buf.append(ch)
        elif ch == ",":
            parts.append("".join(buf))
            buf = []
        else:
            buf.append(ch)
    parts.append("".join(buf))
    return parts


def check_self_hosted_url(
    url: str,
    raw_base: str,
    scope: str,
    field: str,
    registered_asset_paths: set[str],
    rep: Reporter,
    expected_prefix: str = "assets/",
    referenced_assets: set[str] | None = None,
) -> str | None:
    cleaned = url.strip().strip('"').strip("'")
    if not cleaned:
        rep.error(scope, f"{field}: empty URL")
        return None
    if not (cleaned.startswith("https://") or cleaned.startswith("http://")):
        rep.error(scope, f"{field}: non-HTTP(S) or relative path not allowed ({cleaned})")
        return None
    prefix = raw_base.rstrip("/") + "/"
    if not cleaned.startswith(prefix):
        rep.error(
            scope,
            f"{field}: third-party URL detected ({cleaned}); must be self-hosted under {prefix}{expected_prefix}",
        )
        return None
    rel = cleaned[len(prefix) :].split("?", 1)[0].split("#", 1)[0]
    if not rel.startswith(expected_prefix):
        rep.error(scope, f"{field}: self-hosted asset path should live under {expected_prefix} (got {rel})")
    target = ROOT / rel
    if not target.is_file():
        rep.error(scope, f"{field}: self-hosted target file does not exist ({rel})")
    elif rel not in registered_asset_paths:
        rep.error(scope, f"{field}: file exists ({rel}) but is not registered in this module's assets[] in registry.json")
    elif referenced_assets is not None:
        referenced_assets.add(rel)
    return rel


def extract_kv_param(text: str, key: str) -> list[str]:
    pattern = re.compile(
        rf"(?:^|[,\s]){re.escape(key)}\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^,\s]+))",
        re.IGNORECASE,
    )
    values: list[str] = []
    for m in pattern.finditer(text):
        val = m.group(1) if m.group(1) is not None else (m.group(2) if m.group(2) is not None else m.group(3))
        if val is not None:
            values.append(val)
    return values


def validate_module_file(
    mod: dict[str, Any],
    raw_base: str,
    rep: Reporter,
) -> dict[str, set[str]]:
    family = mod["family"]
    mod_id = mod["id"]
    rel_path = mod["path"]
    full_path = ROOT / rel_path
    audit = mod.get("audit") or {}
    allow_warnings = set(audit.get("allow_warnings") or [])
    registered_assets = {a["path"] for a in (mod.get("assets") or []) if isinstance(a, dict) and "path" in a}
    referenced_assets: set[str] = set()
    script_phases: dict[str, set[str]] = {}

    if not full_path.is_file():
        rep.error(rel_path, "registered module file does not exist on disk")
        return script_phases

    expected_dir = f"modules/{family}/"
    expected_ext = ".plugin" if family == "loon" else ".sgmodule"
    expected_path = f"{expected_dir}{mod_id}{expected_ext}"
    if rel_path != expected_path:
        rep.error(rel_path, f"path must match {expected_path}")

    text = check_text_encoding(full_path, rel_path, rep)
    if text is None:
        return script_phases

    lines = text.split("\n")
    has_name_header = False
    section: str | None = None
    mitm_hosts_found: list[str] = []
    seen_mitm_hosts: set[str] = set()
    seen_argument_names: set[str] = set()
    classic_network_changed_count = 0
    saw_any_section = False

    for lineno, raw_line in enumerate(lines, start=1):
        scope = f"{rel_path}:{lineno}"
        stripped = raw_line.strip()
        if not stripped:
            continue

        # Metadata headers (#!key=value)
        if stripped.startswith("#!") and "=" in stripped:
            k, v = stripped[2:].split("=", 1)
            key = k.strip().lower()
            val = v.strip()
            if key == "name" and val:
                has_name_header = True
            elif key == "type" and val.lower() == "parser":
                rep.error(scope, "#!type=parser is not supported by Clash")
            elif key == "icon" and val:
                check_self_hosted_url(
                    val, raw_base, scope, "#!icon", registered_assets, rep, "assets/icons/", referenced_assets
                )
            continue

        if is_comment_or_empty(stripped):
            continue

        line = strip_inline_comment(stripped)
        if not line:
            continue

        # Section header
        if line.startswith("[") and line.endswith("]"):
            saw_any_section = True
            sec_raw = line[1:-1].strip()
            section = normalize_section(sec_raw)
            if section in FORBIDDEN_SECTIONS:
                rep.error(scope, f"section [{sec_raw}] is ignored or unsupported by Clash")
            elif family == "surge" and section in LOON_ONLY_SECTIONS:
                rep.error(scope, f"Surge module contains Loon section [{sec_raw}], which triggers Loon mode in Clash")
            elif family == "loon" and section in SURGE_ONLY_SECTIONS:
                rep.warn(
                    scope,
                    "cross-family-section",
                    f"Loon module uses Surge section [{sec_raw}] (works in Clash but shows a notice in Skipped)",
                    allow_warnings,
                )
            continue

        if section is None:
            rep.error(scope, "non-comment line before any [Section]")
            continue

        # Family leak detection for Loon newer syntax in Surge
        if family == "surge" and is_newer_loon_syntax(stripped):
            rep.error(scope, "Surge module contains newer Loon conditional syntax (triggers Loon mode in Clash)")

        # Section-specific checks
        if section == "argument":
            if "=" in line:
                arg_name, arg_rhs = line.split("=", 1)
                arg_name = arg_name.strip()
                if arg_name in seen_argument_names:
                    rep.error(scope, f"duplicate [Argument] name '{arg_name}' (likely merge collision)")
                elif arg_name:
                    seen_argument_names.add(arg_name)
                parts = split_comma_respecting_quotes(arg_rhs)
                seen_option = False
                for part in parts[1:]:
                    trimmed = part.strip()
                    if not trimmed:
                        continue
                    if "=" in trimmed and trimmed.split("=", 1)[0].strip().lower() in ("type", "tag", "desc"):
                        seen_option = True
                    elif seen_option:
                        rep.error(
                            scope,
                            f"[Argument] '{arg_name}' has unquoted comma in tag=/desc= option (fragment: '{trimmed}'); "
                            "wrap the option value in double quotes so Clash does not truncate it",
                        )

        elif section == "mitm":
            if "=" not in line:
                rep.error(scope, "invalid [MITM] line (missing '=')")
                continue
            k, v = line.split("=", 1)
            key = k.strip().lower()
            val = v.strip()
            if key in FORBIDDEN_MITM_KEYS:
                rep.error(scope, f"[MITM] {key} is forbidden (modules cannot replace CA certificates)")
            elif key == "hostname":
                upper_val = val.upper()
                has_directive = upper_val.startswith("%APPEND%") or upper_val.startswith("%INSERT%")
                if family == "surge" and not has_directive:
                    rep.error(scope, "Surge [MITM] hostname MUST start with %APPEND% or %INSERT% to avoid wiping other modules")
                host_body = val[8:].strip() if has_directive else val
                for item in host_body.split(","):
                    host = item.strip()
                    if not host:
                        continue
                    mitm_hosts_found.append(host)
                    norm_host = host.lower()
                    if norm_host in seen_mitm_hosts:
                        rep.warn(
                            scope,
                            "duplicate-mitm-host",
                            f"duplicate [MITM] hostname entry '{host}' (deduplicate merged hosts)",
                            allow_warnings,
                        )
                    else:
                        seen_mitm_hosts.add(norm_host)
                    bare = host.lstrip("-").split(":", 1)[0].lower()
                    if not host.startswith("-") and bare in OVERBROAD_MITM_HOSTS:
                        rep.error(scope, f"overly broad MITM hostname not allowed: {host}")

        elif section == "rule":
            fields = [f.strip() for f in line.split(",")]
            rule_type = fields[0].upper() if fields else ""
            if rule_type in FORBIDDEN_RULE_TYPES:
                rep.error(scope, f"rule type {rule_type} is unsupported or forbidden in Clash modules")
            elif rule_type == "SUBNET" and len(fields) >= 2:
                payload = fields[1].upper()
                if payload.startswith(("SSID:", "BSSID:", "MCCMNC:")):
                    rep.error(scope, f"SUBNET rule '{fields[1]}' is not supported by Clash")
            elif rule_type in ("RULE-SET", "DOMAIN-SET") and len(fields) >= 2:
                target = fields[1].strip('"').strip("'")
                if target.upper() not in ("LAN", "SYSTEM"):
                    if target.startswith(("http://", "https://")):
                        check_self_hosted_url(
                            target, raw_base, scope, rule_type, registered_assets, rep, "assets/rules/", referenced_assets
                        )
                    elif "/" in target or "\\" in target or target.lower().endswith((".list", ".txt", ".conf", ".yaml")):
                        rep.error(scope, f"{rule_type} relative/local path not supported by Clash: {target}")
            elif family == "loon" and fields and fields[0].lower().startswith(("http://", "https://")):
                check_self_hosted_url(
                    fields[0], raw_base, scope, "Loon URL rule-set", registered_assets, rep, "assets/rules/", referenced_assets
                )

        elif section in ("rewrite", "urlrewrite", "bodyrewrite", "maplocal"):
            for url in extract_kv_param(line, "jq-path"):
                check_self_hosted_url(
                    url, raw_base, scope, "jq-path", registered_assets, rep, "assets/jq/", referenced_assets
                )
            for url in extract_kv_param(line, "data-path"):
                check_self_hosted_url(
                    url, raw_base, scope, "data-path", registered_assets, rep, "assets/mock/", referenced_assets
                )
            if section == "maplocal":
                dtypes = [d.lower() for d in extract_kv_param(line, "data-type")]
                if not dtypes or "file" in dtypes:
                    for url in extract_kv_param(line, "data"):
                        check_self_hosted_url(
                            url, raw_base, scope, "Map Local file data", registered_assets, rep, "assets/mock/", referenced_assets
                        )
            for m in re.finditer(r"""\b(?:request|response)\.json\.jq_file\s*\(\s*["'`]([^"'`]+)["'`]\s*\)""", line):
                check_self_hosted_url(
                    m.group(1), raw_base, scope, "jq_file", registered_assets, rep, "assets/jq/", referenced_assets
                )
            for m in re.finditer(
                r"""\b(?:request|response)\.body\.mock_file\s*\(\s*["'`][^"'`]+["'`]\s*,\s*["'`]([^"'`]+)["'`]""",
                line,
            ):
                check_self_hosted_url(
                    m.group(1), raw_base, scope, "mock_file", registered_assets, rep, "assets/mock/", referenced_assets
                )

        elif section == "script":
            if is_newer_loon_syntax(line):
                phase_word = line.split(None, 1)[0].lower()
                m_script = re.search(r"""\bthen\s+script\s*\(\s*["'`]([^"'`]+)["'`]""", line, re.IGNORECASE)
                if m_script:
                    rel_script = check_self_hosted_url(
                        m_script.group(1),
                        raw_base,
                        scope,
                        "Loon script()",
                        registered_assets,
                        rep,
                        "assets/scripts/",
                        referenced_assets,
                    )
                    if rel_script:
                        script_phases.setdefault(rel_script, set()).add(phase_word)
                elif re.search(r"\bthen\s+script\s*\(", line, re.IGNORECASE):
                    rep.error(scope, "Loon script() call missing a quoted URL")
                for url in extract_kv_param(line, "img_url") + extract_kv_param(line, "img-url"):
                    check_self_hosted_url(
                        url, raw_base, scope, "img_url", registered_assets, rep, "assets/icons/", referenced_assets
                    )
            else:
                if family == "surge" and is_classic_loon_script(line):
                    rep.error(scope, "Surge module contains classic Loon script line (triggers Loon mode in Clash)")
                detected_phase: str | None = None
                if is_classic_loon_script(line):
                    head_word = line.split(None, 1)[0].lower()
                    detected_phase = (
                        "request" if head_word == "http-request" else ("response" if head_word == "http-response" else head_word)
                    )
                    if head_word == "dns":
                        rep.error(scope, "DNS scripts are not supported by Clash")
                    if head_word == "network-changed":
                        classic_network_changed_count += 1
                        if classic_network_changed_count > 1:
                            rep.warn(
                                scope,
                                "loon-multi-network-changed",
                                "only the first classic Loon network-changed script runs in Clash",
                                allow_warnings,
                            )
                for stype in extract_kv_param(line, "type"):
                    st_low = stype.lower()
                    if detected_phase is None:
                        detected_phase = (
                            "request" if st_low == "http-request" else ("response" if st_low == "http-response" else st_low)
                        )
                    if st_low in ("dns", "rule"):
                        rep.error(scope, f"script type={stype} is not supported by Clash")
                if extract_kv_param(line, "jq-path"):
                    rep.error(scope, "jq-path in [Script] is not supported by Clash (use [Body Rewrite] or [Rewrite])")
                for url in extract_kv_param(line, "script-path"):
                    rel_script = check_self_hosted_url(
                        url, raw_base, scope, "script-path", registered_assets, rep, "assets/scripts/", referenced_assets
                    )
                    if rel_script and detected_phase:
                        script_phases.setdefault(rel_script, set()).add(detected_phase)
                for url in extract_kv_param(line, "img-url"):
                    check_self_hosted_url(
                        url, raw_base, scope, "img-url", registered_assets, rep, "assets/icons/", referenced_assets
                    )

        elif section == "host":
            if "=" in line:
                k, v = line.split("=", 1)
                kl = k.strip().lower()
                vl = v.strip().lower()
                if kl.startswith("ssid:"):
                    rep.error(scope, "[Host] ssid: mapping is not supported by Clash")
                if vl.startswith("script:"):
                    rep.error(scope, "[Host] script: mapping is not supported by Clash")
                for pfx in ("domain-set:", "rule-set:"):
                    if kl.startswith(pfx):
                        url = k.strip()[len(pfx) :].strip()
                        check_self_hosted_url(
                            url, raw_base, scope, f"[Host] {pfx}", registered_assets, rep, "assets/rules/", referenced_assets
                        )

    if not has_name_header:
        rep.error(rel_path, "missing required #!name= header")
    if not saw_any_section:
        rep.error(rel_path, "module has no [Section] (Clash will refuse to import it)")

    # Cross-check MITM hosts bidirectionally with audit.mitm_hosts & detect include/exclude conflicts
    declared_mitm = {h.strip().lower() for h in (audit.get("mitm_hosts") or [])}
    actual_mitm = {h.strip().lower() for h in mitm_hosts_found if not h.strip().startswith("-")}
    excluded_mitm = {h.strip()[1:].lower() for h in mitm_hosts_found if h.strip().startswith("-")}
    undeclared_mitm = sorted(actual_mitm - declared_mitm)
    if undeclared_mitm:
        rep.error(
            rel_path,
            f"MITM hostnames missing from registry.json audit.mitm_hosts: {', '.join(undeclared_mitm)}",
        )
    stale_mitm = sorted(declared_mitm - actual_mitm)
    if stale_mitm:
        rep.error(
            rel_path,
            f"stale MITM hostnames in registry.json audit.mitm_hosts not present in [MITM]: {', '.join(stale_mitm)}",
        )
    conflicting_mitm = sorted(actual_mitm & excluded_mitm)
    if conflicting_mitm:
        rep.error(
            rel_path,
            f"conflicting MITM include and exclude entries for: {', '.join(conflicting_mitm)}",
        )

    unreferenced_assets = sorted(registered_assets - referenced_assets)
    if unreferenced_assets:
        rep.error(
            rel_path,
            f"registered asset(s) in registry.json are not referenced by module: {', '.join(unreferenced_assets)}",
        )
    return script_phases


def validate_js_security(
    asset_rel: str,
    mod: dict[str, Any],
    raw_base: str,
    rep: Reporter,
    script_phases: set[str] | None = None,
) -> None:
    full_path = ROOT / asset_rel
    text = check_text_encoding(full_path, asset_rel, rep)
    if text is None:
        return

    audit = mod.get("audit") or {}
    allow_warnings = set(audit.get("allow_warnings") or [])
    allow_net_hosts = {h.lower() for h in (audit.get("allow_network_hosts") or [])}

    code = strip_js_comments(text)

    # 1. Hard-blocked dangerous primitives
    if re.search(r"\$persistentStore\s*\.\s*remove\s*\(", code):
        rep.error(asset_rel, "forbidden $persistentStore.remove() call (wipes all modules' storage in Clash)")

    if re.search(r"(?<![.\w$])eval\s*\(", code):
        rep.error(asset_rel, "forbidden eval() dynamic code execution")

    if re.search(r"\bnew\s+Function\s*\(|(?<![.\w$])Function\s*\(", code):
        rep.error(asset_rel, "forbidden Function() dynamic code construction")

    if re.search(r"\b(?:setTimeout|setInterval)\s*\(\s*['\"`]", code):
        rep.error(asset_rel, "forbidden string-argument setTimeout/setInterval eval")

    # 2. Obfuscation heuristics
    if re.search(r"eval\s*\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k", text):
        rep.error(asset_rel, "detected Packer obfuscated JavaScript")
    hex_ids = re.findall(r"\b_0x[0-9a-fA-F]{4,}\b", code)
    if len(hex_ids) >= 8:
        rep.error(asset_rel, f"detected likely obfuscated JavaScript ({len(hex_ids)} _0x* identifiers)")
    hex_escapes = re.findall(r"\\x[0-9a-fA-F]{2}", code)
    if len(hex_escapes) >= 40:
        rep.warn(
            asset_rel,
            "dense-hex-escapes",
            f"high count of \\xNN escapes ({len(hex_escapes)}); verify script is not obfuscated",
            allow_warnings,
        )

    # 3. $httpClient outbound requests must be audited and allowlisted
    if re.search(r"\$httpClient\b", code):
        if not allow_net_hosts and "http-client" not in allow_warnings:
            rep.error(
                asset_rel,
                "script uses $httpClient, but audit.allow_network_hosts is empty in registry.json",
            )
        for m in re.finditer(r"""https?://[^\s"'`<>\\)]+""", code):
            url = m.group(0)
            host = (urlparse(url).hostname or "").lower()
            if not host:
                continue
            if url.startswith(raw_base.rstrip("/") + "/"):
                continue
            if not allow_net_hosts or not any(
                host == allowed or host.endswith("." + allowed) for allowed in allow_net_hosts
            ):
                rep.warn(
                    asset_rel,
                    "unlisted-url-in-js",
                    f"URL host '{host}' in script is not in audit.allow_network_hosts ({url})",
                    allow_warnings,
                )

    # 4. Proxy / policy mutation APIs
    if re.search(r"\$(?:config\.(?:setSelectPolicy|setRunningModel)|surge\.setSelectGroupPolicy)\s*\(", code):
        rep.warn(
            asset_rel,
            "policy-mutation",
            "script mutates proxy policy/running mode; ensure audited and allowlisted",
            allow_warnings,
        )

    # 5. Clipboard writing in notifications
    if re.search(r"\$notification\s*\.\s*post\b", code) and re.search(
        r"""(?:update-pasteboard|clipboard)""", code, re.IGNORECASE
    ):
        rep.warn(
            asset_rel,
            "clipboard-write",
            "script writes to clipboard via $notification.post; ensure audited and allowlisted",
            allow_warnings,
        )

    # 6. Hardcoded third-party script/rule/module URLs inside JS
    for m in JS_REMOTE_ASSET_RE.finditer(code):
        url = m.group(0)
        if not url.startswith(raw_base.rstrip("/") + "/"):
            rep.warn(
                asset_rel,
                "remote-resource-ref",
                f"script references external code/rule URL ({url}); self-host if fetched at runtime",
                allow_warnings,
            )

    # 7. Clash JSC compatibility checks (unsupported Web Streams API & $request.body in response-only scripts)
    unsupported_apis = sorted(set(CLASH_UNSUPPORTED_WEB_API_RE.findall(code)))
    if unsupported_apis:
        rep.warn(
            asset_rel,
            "unsupported-web-api",
            f"script references Web API(s) unavailable in Clash JSC ({', '.join(unsupported_apis)}); "
            "ensure fallback is intentional and allowlist 'unsupported-web-api' if expected",
            allow_warnings,
        )

    if script_phases == {"response"} and REQUEST_BODY_ACCESS_RE.search(code):
        rep.warn(
            asset_rel,
            "response-reads-request-body",
            "response-only script reads $request.body, which Clash never populates in http-response phase",
            allow_warnings,
        )


def validate_registry(rep: Reporter) -> None:
    if not REGISTRY_PATH.is_file():
        rep.error("registry.json", "file not found")
        return

    text = check_text_encoding(REGISTRY_PATH, "registry.json", rep)
    if text is None:
        return

    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        rep.error("registry.json", f"invalid JSON: {exc}")
        return

    if not isinstance(data, dict):
        rep.error("registry.json", "root must be a JSON object")
        return

    if data.get("$schema_version") != 2:
        rep.error("registry.json", f"$schema_version must be 2 (got {data.get('$schema_version')!r})")

    repo = data.get("repo") or {}
    raw_base = repo.get("raw_base", "")
    if not isinstance(raw_base, str) or not raw_base.startswith("https://"):
        rep.error("registry.json", "repo.raw_base must be a valid https:// URL")
        return

    modules = data.get("modules")
    if not isinstance(modules, list):
        rep.error("registry.json", "modules must be a list")
        return

    seen_ids: set[str] = set()
    registered_module_paths: set[str] = set()
    registered_asset_paths: set[str] = set()

    for idx, mod in enumerate(modules):
        scope = f"registry.json:modules[{idx}]"
        if not isinstance(mod, dict):
            rep.error(scope, "module entry must be an object")
            continue

        mod_id = mod.get("id", "")
        if not isinstance(mod_id, str) or not ID_RE.match(mod_id):
            rep.error(scope, f"invalid module id '{mod_id}' (must be lowercase kebab-case)")
            continue
        if mod_id in seen_ids:
            rep.error(scope, f"duplicate module id '{mod_id}'")
            continue
        seen_ids.add(mod_id)

        family = mod.get("family")
        if family not in VALID_FAMILIES:
            rep.error(scope, f"invalid family '{family}' (must be one of {sorted(VALID_FAMILIES)})")
            continue

        origin = mod.get("origin")
        if origin not in VALID_ORIGINS:
            rep.error(scope, f"invalid origin '{origin}' (must be one of {sorted(VALID_ORIGINS)})")
            continue

        rel_path = mod.get("path", "")
        if not isinstance(rel_path, str) or not rel_path:
            rep.error(scope, "missing module path")
            continue
        registered_module_paths.add(rel_path)

        # Upstreams validation (Schema v2: upstreams[])
        if "upstream" in mod:
            rep.error(scope, "legacy field 'upstream' found; use 'upstreams' list (schema v2)")
        upstreams = mod.get("upstreams")
        upstream_labels: set[str] = set()
        if not isinstance(upstreams, list):
            rep.error(scope, "upstreams must be a list")
            upstreams = []
        else:
            if origin == "original" and len(upstreams) != 0:
                rep.error(scope, "origin='original' must have an empty upstreams list []")
            elif origin == "upstream" and len(upstreams) != 1:
                rep.error(scope, f"origin='upstream' must have exactly 1 entry in upstreams[] (got {len(upstreams)})")
            elif origin == "composed" and len(upstreams) < 1:
                rep.error(scope, "origin='composed' must have at least 1 entry in upstreams[]")

            for u_idx, u in enumerate(upstreams):
                u_scope = f"{scope}.upstreams[{u_idx}]"
                if not isinstance(u, dict):
                    rep.error(u_scope, "upstream entry must be an object")
                    continue
                label = u.get("label", "")
                if not isinstance(label, str) or not ID_RE.match(label):
                    rep.error(u_scope, f"invalid upstream label '{label}' (must be lowercase kebab-case)")
                elif label in upstream_labels:
                    rep.error(u_scope, f"duplicate upstream label '{label}' in module '{mod_id}'")
                else:
                    upstream_labels.add(label)

                u_kind = u.get("kind", "module")
                if u_kind not in VALID_UPSTREAM_KINDS:
                    rep.error(u_scope, f"invalid upstream kind '{u_kind}'")

                u_url = u.get("url", "")
                if not isinstance(u_url, str) or not u_url.startswith(("http://", "https://")):
                    rep.error(u_scope, "upstream.url must be an http(s) URL")
                u_sha = u.get("upstream_sha256", "")
                if not isinstance(u_sha, str) or not SHA256_RE.match(u_sha):
                    rep.error(u_scope, "upstream.upstream_sha256 must be a 64-char lowercase hex SHA256")
                u_date = u.get("fetched_at", "")
                if not isinstance(u_date, str) or not DATE_RE.match(u_date):
                    rep.error(u_scope, "upstream.fetched_at must be YYYY-MM-DD")

        # Audit metadata validation
        audit = mod.get("audit")
        if not isinstance(audit, dict):
            rep.error(scope, "missing audit object")
        else:
            if audit.get("status") not in VALID_AUDIT_STATUSES:
                rep.error(scope, f"audit.status must be one of {sorted(VALID_AUDIT_STATUSES)}")
            if not isinstance(audit.get("audited_at"), str) or not DATE_RE.match(audit["audited_at"]):
                rep.error(scope, "audit.audited_at must be YYYY-MM-DD")
            if not isinstance(audit.get("mitm_hosts"), list):
                rep.error(scope, "audit.mitm_hosts must be a list")

        # Assets validation
        assets = mod.get("assets")
        if not isinstance(assets, list):
            rep.error(scope, "assets must be a list")
            assets = []

        # Module file content validation (run first so script phase info is available for JS checks)
        script_phases = validate_module_file(mod, raw_base, rep)

        for a_idx, asset in enumerate(assets):
            a_scope = f"{scope}.assets[{a_idx}]"
            if not isinstance(asset, dict):
                rep.error(a_scope, "asset must be an object")
                continue
            kind = asset.get("kind")
            if kind not in VALID_ASSET_KINDS:
                rep.error(a_scope, f"invalid asset kind '{kind}'")
                continue
            a_path = asset.get("path", "")
            if not isinstance(a_path, str) or not a_path.startswith("assets/"):
                rep.error(a_scope, f"asset path must start with 'assets/' (got '{a_path}')")
                continue
            registered_asset_paths.add(a_path)

            from_upstream = asset.get("from_upstream")
            if from_upstream is not None:
                if not isinstance(from_upstream, str) or from_upstream not in upstream_labels:
                    rep.error(
                        a_scope,
                        f"asset from_upstream '{from_upstream}' does not match any label in module's upstreams[]",
                    )

            full_asset = ROOT / a_path
            if not full_asset.is_file():
                rep.error(a_scope, f"asset file does not exist on disk: {a_path}")
                continue

            raw_bytes = full_asset.read_bytes()
            if not raw_bytes:
                rep.error(a_scope, f"asset file is empty: {a_path}")
            elif kind != "mock" and looks_like_html_page(raw_bytes):
                rep.error(a_scope, f"asset file looks like an HTML web page (possible 404/hotlink block): {a_path}")
            elif kind == "icon" and not looks_like_valid_icon(raw_bytes, a_path):
                rep.error(a_scope, f"icon asset failed magic-bytes / image header verification: {a_path}")

            u_url = asset.get("upstream_url")
            u_sha = asset.get("upstream_sha256")
            u_date = asset.get("fetched_at")
            if u_url is not None:
                if not isinstance(u_url, str) or not u_url.startswith(("http://", "https://")):
                    rep.error(a_scope, "asset upstream_url must be http(s) URL or null")
                if not isinstance(u_sha, str) or not SHA256_RE.match(u_sha):
                    rep.error(a_scope, "asset with upstream_url must have valid 64-char upstream_sha256")
                if not isinstance(u_date, str) or not DATE_RE.match(u_date):
                    rep.error(a_scope, "asset with upstream_url must have fetched_at in YYYY-MM-DD format")
            if kind in TEXT_ASSET_KINDS:
                if kind == "script":
                    validate_js_security(a_path, mod, raw_base, rep, script_phases=script_phases.get(a_path))
                else:
                    check_text_encoding(full_asset, a_path, rep)

    # Check for unregistered module files on disk
    for dir_rel, ext in (("modules/loon", ".plugin"), ("modules/surge", ".sgmodule")):
        d = ROOT / dir_rel
        if not d.is_dir():
            continue
        for p in sorted(d.rglob("*")):
            if not p.is_file() or p.name == ".gitkeep":
                continue
            rel = p.relative_to(ROOT).as_posix()
            if not rel.endswith(ext):
                rep.error(rel, f"unexpected file extension in {dir_rel}/ (expected {ext})")
            if rel not in registered_module_paths:
                rep.error(rel, "module file on disk is not registered in registry.json")

    # Check README.md module table synchronization
    readme_path = ROOT / "README.md"
    if readme_path.is_file():
        readme_text = check_text_encoding(readme_path, "README.md", rep)
        if readme_text is not None:
            for mod in modules:
                if not isinstance(mod, dict):
                    continue
                mid = mod.get("id")
                mpath = mod.get("path")
                if isinstance(mid, str) and isinstance(mpath, str) and mid and mpath:
                    raw_mod_url = f"{raw_base.rstrip('/')}/{mpath}"
                    if f"| `{mid}` |" not in readme_text or raw_mod_url not in readme_text:
                        rep.error("README.md", f"module '{mid}' ({raw_mod_url}) missing or out of sync in README table")

    # Check for orphan asset files on disk
    assets_root = ROOT / "assets"
    if assets_root.is_dir():
        for p in sorted(assets_root.rglob("*")):
            if not p.is_file() or p.name == ".gitkeep":
                continue
            rel = p.relative_to(ROOT).as_posix()
            if rel not in registered_asset_paths:
                rep.error(rel, "orphan asset file on disk (not referenced by any module in registry.json)")


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate anzu-rewrites modules, assets, and registry.")
    parser.add_argument("--strict", action="store_true", help="Treat warnings as errors")
    args = parser.parse_args()

    rep = Reporter()
    validate_registry(rep)

    for w in rep.warnings:
        print(w)
    for e in rep.errors:
        print(e)

    if rep.errors or (args.strict and rep.warnings):
        print(f"\nValidation FAILED: {len(rep.errors)} error(s), {len(rep.warnings)} warning(s).")
        return 1

    print(f"Validation PASSED: 0 errors, {len(rep.warnings)} warning(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
