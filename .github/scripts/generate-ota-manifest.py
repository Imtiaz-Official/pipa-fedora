#!/usr/bin/env python3
"""Generate ota-manifest.json for pipa-ota-update from staged release assets."""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path


RPM_RE = re.compile(r"^(.+)-([^-]+)-([^-]+)\.(aarch64|noarch|x86_64)\.rpm$")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def query_rpm_meta(rpm_path: Path) -> dict[str, object] | None:
    try:
        out = subprocess.check_output(
            ["rpm", "-qp", "--qf", "%{NAME}\t%{EPOCH}\t%{VERSION}\t%{RELEASE}\t%{ARCH}", str(rpm_path)],
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        name, epoch, version, release, arch = out.split("\t")
        epoch = "" if epoch in ("(none)", "0", "") else epoch
        evr = f"{epoch}:{version}-{release}" if epoch else f"{version}-{release}"
        return {
            "filename": rpm_path.name,
            "name": name,
            "epoch": epoch or "0",
            "version": version,
            "release": release,
            "evr": evr,
            "arch": arch,
            "sha256": sha256_file(rpm_path),
            "size": rpm_path.stat().st_size,
        }
    except Exception:
        m = RPM_RE.match(rpm_path.name)
        if not m:
            return None
        name, ver, rel, arch = m.groups()
        return {
            "filename": rpm_path.name,
            "name": name,
            "epoch": "0",
            "version": ver,
            "release": rel,
            "evr": f"{ver}-{rel}",
            "arch": arch,
            "sha256": sha256_file(rpm_path),
            "size": rpm_path.stat().st_size,
        }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dist-dir", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--tag", default="")
    ap.add_argument("--fedora-version", default="45")
    ap.add_argument("--builder-sha", default="")
    ap.add_argument("--pkg-sha", default="")
    ap.add_argument("--libcamera-sha", default="")
    ap.add_argument("--kernel-evr", default="")
    ap.add_argument("--libcamera-evr", default="")
    args = ap.parse_args()

    dist = Path(args.dist_dir)
    rpms: list[dict[str, object]] = []
    for p in sorted(dist.glob("*.rpm")):
        meta = query_rpm_meta(p)
        if meta:
            rpms.append(meta)

    overlay_path = dist / "pipa-ota-overlay.tar.gz"
    overlay = None
    if overlay_path.is_file():
        overlay = {
            "filename": overlay_path.name,
            "sha256": sha256_file(overlay_path),
            "size": overlay_path.stat().st_size,
        }

    manifest = {
        "schema": 1,
        "generated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "tag": args.tag,
        "fedora_version": args.fedora_version,
        "builder_sha": args.builder_sha,
        "pkg_sha": args.pkg_sha,
        "libcamera_sha": args.libcamera_sha,
        "kernel_evr": args.kernel_evr,
        "libcamera_evr": args.libcamera_evr,
        "overlay": overlay,
        "rpms": rpms,
    }

    out_path = Path(args.out)
    out_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
