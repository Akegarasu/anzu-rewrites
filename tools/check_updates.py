#!/usr/bin/env python3
"""Upstream update checker for anzu-rewrites (zero external dependencies).

Compares raw SHA256 hashes of live upstream modules and vendored assets
against the upstream_sha256 recorded in registry.json.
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

ROOT = Path(__file__).resolve().parent.parent
REGISTRY_PATH = ROOT / "registry.json"

USER_AGENTS = {
    "loon": "Loon/988 CFNetwork/3860.500.112 Darwin/25.0.0",
    "surge": "Surge iOS/3908",
    "default": "Mozilla/5.0 (compatible; anzu-rewrites-updater/1.0)",
}


def fetch_url(url: str, family: str, timeout: int) -> tuple[bytes | None, str | None]:
    ua = USER_AGENTS.get(family, USER_AGENTS["default"])
    req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read(), None
    except urllib.error.HTTPError as exc:
        return None, f"HTTP {exc.code} {exc.reason}"
    except urllib.error.URLError as exc:
        return None, f"URL error: {exc.reason}"
    except Exception as exc:
        return None, str(exc)


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def check_target(
    label: str,
    url: str,
    recorded_sha: str,
    family: str,
    timeout: int,
    save_path: Path | None,
) -> dict[str, Any]:
    data, err = fetch_url(url, family, timeout)
    if err is not None or data is None:
        return {
            "label": label,
            "url": url,
            "status": "ERROR",
            "recorded_sha256": recorded_sha,
            "remote_sha256": None,
            "error": err,
        }
    remote_sha = sha256_hex(data)
    changed = remote_sha != recorded_sha
    saved_to: str | None = None
    if changed and save_path is not None:
        save_path.parent.mkdir(parents=True, exist_ok=True)
        save_path.write_bytes(data)
        saved_to = save_path.relative_to(ROOT).as_posix()
    return {
        "label": label,
        "url": url,
        "status": "CHANGED" if changed else "UNCHANGED",
        "recorded_sha256": recorded_sha,
        "remote_sha256": remote_sha,
        "bytes": len(data),
        "saved_to": saved_to,
    }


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

        if origin == "upstream" and isinstance(mod.get("upstream"), dict):
            u = mod["upstream"]
            save_path = (save_base / mod["path"]) if save_base else None
            item = check_target(
                label=f"module:{mod['path']}",
                url=u["url"],
                recorded_sha=u["upstream_sha256"],
                family=family,
                timeout=args.timeout,
                save_path=save_path,
            )
            mod_report["items"].append(item)
            any_changed |= item["status"] == "CHANGED"
            any_error |= item["status"] == "ERROR"

        for asset in mod.get("assets") or []:
            u_url = asset.get("upstream_url")
            if not u_url:
                continue
            save_path = (save_base / asset["path"]) if save_base else None
            item = check_target(
                label=f"{asset['kind']}:{asset['path']}",
                url=u_url,
                recorded_sha=asset["upstream_sha256"],
                family=family,
                timeout=args.timeout,
                save_path=save_path,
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
                if status == "UNCHANGED":
                    print(f"  [UNCHANGED] {item['label']} ({item['remote_sha256'][:12]})")
                elif status == "CHANGED":
                    extra = f" -> saved to {item['saved_to']}" if item.get("saved_to") else ""
                    print(
                        f"  [CHANGED]   {item['label']} "
                        f"({item['recorded_sha256'][:12]} -> {item['remote_sha256'][:12]}){extra}"
                    )
                else:
                    print(f"  [ERROR]     {item['label']}: {item['error']}")

    if any_error:
        return 1
    if args.fail_on_changes and any_changed:
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
