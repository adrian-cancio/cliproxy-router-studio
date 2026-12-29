#!/usr/bin/env python3
"""Zip built libraries the way the CLIProxyAPI plugin store expects them.

    package.py zip --lib <file> --goos <os> --goarch <arch> --out <dir>
    package.py checksums --out <dir>
"""

import argparse
import hashlib
import json
import pathlib
import subprocess
import sys
import tomllib
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ID = "router-studio"
EXTENSION = {"linux": "so", "darwin": "dylib", "windows": "dll"}
ARCHES = ["amd64", "arm64"]
VERSION = tomllib.loads((ROOT / "Cargo.toml").read_text())["package"]["version"]


def third_party() -> str:
    """The license texts of every crate, which binary releases have to carry."""
    meta = json.loads(
        subprocess.check_output(
            ["cargo", "metadata", "--format-version", "1", "--locked"], cwd=ROOT
        )
    )
    parts = ["Crates used to build Router Studio, with their licenses.\n"]
    for package in sorted(meta["packages"], key=lambda p: (p["name"], p["version"])):
        if package["source"] is None:
            continue
        folder = pathlib.Path(package["manifest_path"]).parent
        texts = sorted(
            f
            for f in folder.iterdir()
            if f.name.upper().startswith(("LICENSE", "COPYING", "UNLICENSE", "NOTICE"))
        )
        if not texts:
            sys.exit(f"{package['name']} ships no license file")
        parts.append(f"\n==== {package['name']} {package['version']} ({package['license']}) ====\n")
        parts += [f"\n-- {f.name}\n\n{f.read_text(encoding='utf-8')}" for f in texts]
    return "".join(parts)


def add(archive: zipfile.ZipFile, name: str, data: bytes, mode: int) -> None:
    # A fixed date, so the same inputs give the same archive.
    info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
    info.external_attr = (0o100000 | mode) << 16
    info.compress_type = zipfile.ZIP_DEFLATED
    archive.writestr(info, data)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["zip", "checksums"])
    parser.add_argument("--lib", type=pathlib.Path)
    parser.add_argument("--goos", choices=sorted(EXTENSION))
    parser.add_argument("--goarch", choices=ARCHES)
    parser.add_argument("--out", type=pathlib.Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    if args.command == "checksums":
        # The plugin store rejects a release that misses any of these.
        missing = [
            name
            for goos in sorted(EXTENSION)
            for goarch in ARCHES
            if not (args.out / (name := f"{ID}_{VERSION}_{goos}_{goarch}.zip")).is_file()
        ]
        if missing:
            sys.exit(f"missing from {args.out}: {', '.join(missing)}")
        lines = [
            f"{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.name}\n"
            for f in sorted(args.out.glob(f"{ID}_{VERSION}_*.zip"))
        ]
        (args.out / "checksums.txt").write_text("".join(lines), newline="\n")
        print("".join(lines), end="")
        return

    target = args.out / f"{ID}_{VERSION}_{args.goos}_{args.goarch}.zip"
    with zipfile.ZipFile(target, "w") as archive:
        add(archive, f"{ID}.{EXTENSION[args.goos]}", args.lib.read_bytes(), 0o755)
        add(archive, "LICENSE", (ROOT / "LICENSE").read_bytes(), 0o644)
        add(archive, "THIRD_PARTY_LICENSES.txt", third_party().encode(), 0o644)
    print(target)


if __name__ == "__main__":
    main()
