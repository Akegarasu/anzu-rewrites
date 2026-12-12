#!/usr/bin/env python3
"""Upstream update checker for anzu-rewrites (zero external dependencies).

Supports single-upstream ("upstream") and multi-upstream ("composed") modules
by comparing raw SHA256 hashes of all entries in upstreams[] and assets[]
against registry.json.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
REGISTRY_PATH = ROOT / "registry.json"

USER_AGENTS = {
    "loon": "Loon/988 CFNetwork/3860.500.112 Darwin/25.0.0",
    "surge": "Surge iOS/3908",
    "default": "Mozilla/5.0 (compatible; anzu-rewrites-updater/1.0)",
}

HTML_PREFIXES = (
    "<!doctype html",
    "<html",
    "<head",
    "<body",
    "<title",
    "<meta",
    "<script",
)


def looks_like_html_page(raw: bytes) -> bool:
    head = raw[:512]
    if head.startswith(b"\xef\xbb\xbf"):
        head = head[3:]
    text = head.decode("utf-8", errors="ignore").lstrip().lower()
    return any(text.startswith(prefix) for prefix in HTML_PREFIXES)


def format_save_path(save_path: Path) -> str:
    try:
        return save_path.relative_to(ROOT).as_posix()
    except ValueError:
        return save_path.as_posix()


def fetch_url(
    url: str,
    family: str,
    timeout: int,
    cache: dict[tuple[str, str], tuple[bytes | None, str | None]] | None = None,
) -> tuple[bytes | None, str | None]:
    cache_key = (family, url)
    if cache is not None and cache_key in cache:
        return cache[cache_key]
    ua = USER_AGENTS.get(family, USER_AGENTS["default"])
    req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            result: tuple[bytes | None, str | None] = (resp.read(), None)
    except urllib.error.HTTPError as exc:
        result = (None, f"HTTP {exc.code} {exc.reason}")
    except urllib.error.URLError as exc:
        result = (None, f"URL error: {exc.reason}")
    except Exception as exc:
        result = (None, str(exc))
    if cache is not None:
        cache[cache_key] = result
    return result


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def url_suffix(url: str, default: str = ".txt") -> str:
    path = urlparse(url).path
    suffix = Path(path).suffix
    return suffix if suffix and len(suffix) <= 12 else default


def check_target(
    label: str,
    url: str,
    recorded_sha: str,
    family: str,
    timeout: int,
    save_path: Path | None,
    role: str | None = None,
    from_upstream: str | None = None,
    allow_html: bool = False,
    cache: dict[tuple[str, str], tuple[bytes | None, str | None]] | None = None,
) -> dict[str, Any]:
    data, err = fetch_url(url, family, timeout, cache=cache)
    base: dict[str, Any] = {
        "label": label,
        "url": url,
        "recorded_sha256": recorded_sha,
    }
    if role:
        base["role"] = role
    if from_upstream:
        base["from_upstream"] = from_upstream

    if err is not None or data is None:
        base.update({"status": "ERROR", "remote_sha256": None, "error": err})
        return base

    if not allow_html and looks_like_html_page(data):
        base.update({"status": "ERROR", "remote_sha256": None, "error": "response looks like an HTML error/block page"})
        return base

    remote_sha = sha256_hex(data)
    changed = remote_sha != recorded_sha
    saved_to: str | None = None
    if changed and save_path is not None:
        save_path.parent.mkdir(parents=True, exist_ok=True)
        save_path.write_bytes(data)
        saved_to = format_save_path(save_path)

    base.update(
        {
            "status": "CHANGED" if changed else "UNCHANGED",
            "remote_sha256": remote_sha,
            "bytes": len(data),
            "saved_to": saved_to,
        }
    )
    return base


def main() -> int:
    parser = argparse.ArgumentParser(description="Check upstream changes for modules and assets in registry.json.")
    parser.add_argument("--id", dest="module_id", help="Check only the specified module id")
    parser.add_argument("--timeout", type=int, default=20, help="HTTP request timeout in seconds (default: 20)")
    parser.add_argument("--save-dir", help="Optional directory (relative to repo root) to save changed upstream files for diffing")
    parser.add_argument("--json", action="store_true", dest="as_json", help="Emit JSON output")
    parser.add_argument("--fail-on-changes", action="store_true", help="Exit with code 2 if any upstream change is detected")
    args = parser.parse_args()

    if not REGISTRY_PATH.is_file():
        print("registry.json not found.", file=sys.stderr)
        return 1

    registry = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    modules = registry.get("modules") or []
    if args.module_id:
        modules = [m for m in modules if m.get("id") == args.module_id]
        if not modules:
            print(f"Module id '{args.module_id}' not found in registry.json.", file=sys.stderr)
            return 1

    save_base = (ROOT / args.save_dir).resolve() if args.save_dir else None
    fetch_cache: dict[tuple[str, str], tuple[bytes | None, str | None]] = {}
    results: list[dict[str, Any]] = []
    any_changed = False
    any_error = False

    for mod in modules:
        mod_id = mod["id"]
        family = mod.get("family", "default")
        origin = mod.get("origin", "original")
        mod_report: dict[str, Any] = {
            "id": mod_id,
            "name": mod.get("name"),
            "family": family,
            "origin": origin,
            "items": [],
        }

        for u in mod.get("upstreams") or []:
            u_label = u.get("label", "main")
            u_kind = u.get("kind", "module")
            u_url = u["url"]
            save_path = (save_base / mod_id / "upstreams" / f"{u_label}{url_suffix(u_url)}") if save_base else None
            item = check_target(
                label=f"upstream:{u_kind}:{u_label}",
                url=u_url,
                recorded_sha=u.get("upstream_sha256") or "",
                family=family,
                timeout=args.timeout,
                save_path=save_path,
                role=u.get("role"),
                allow_html=(u_kind == "mock"),
                cache=fetch_cache,
            )
            mod_report["items"].append(item)
            any_changed |= item["status"] == "CHANGED"
            any_error |= item["status"] == "ERROR"

        for asset in mod.get("assets") or []:
            u_url = asset.get("upstream_url")
            if not u_url:
                continue
            save_path = (save_base / mod_id / asset["path"]) if save_base else None
            item = check_target(
                label=f"asset:{asset['kind']}:{asset['path']}",
                url=u_url,
                recorded_sha=asset.get("upstream_sha256") or "",
                family=family,
                timeout=args.timeout,
                save_path=save_path,
                from_upstream=asset.get("from_upstream"),
                allow_html=(asset.get("kind") == "mock"),
                cache=fetch_cache,
            )
            mod_report["items"].append(item)
            any_changed |= item["status"] == "CHANGED"
            any_error |= item["status"] == "ERROR"

        results.append(mod_report)

    if args.as_json:
        print(json.dumps({"modules": results}, ensure_ascii=False, indent=2))
    else:
        if not results:
            print("No modules registered in registry.json yet.")
        for mod_report in results:
            print(f"== {mod_report['id']} ({mod_report['family']}, {mod_report['origin']}) ==")
            if not mod_report["items"]:
                print("  (no upstream URLs tracked)")
            for item in mod_report["items"]:
                status = item["status"]
                note = f" [{item['role']}]" if item.get("role") else (
                    f" [from:{item['from_upstream']}]" if item.get("from_upstream") else ""
                )
                if status == "UNCHANGED":
                    print(f"  [UNCHANGED] {item['label']}{note} ({item['remote_sha256'][:12]})")
                elif status == "CHANGED":
                    extra = f" -> saved to {item['saved_to']}" if item.get("saved_to") else ""
                    print(
                        f"  [CHANGED]   {item['label']}{note} "
                        f"({item['recorded_sha256'][:12]} -> {item['remote_sha256'][:12]}){extra}"
                    )
                else:
                    print(f"  [ERROR]     {item['label']}{note}: {item['error']}")

    if any_error:
        return 1
    if args.fail_on_changes and any_changed:
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
