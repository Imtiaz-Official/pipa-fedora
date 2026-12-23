#!/usr/bin/env python3
"""
Pipa Dual-Boot Installer (Xiaomi Pad 6 — Android + Fedora 45 GNOME)
Zero-TWRP, Pure Python 3 Standard Library (Modern Dark-Mode GUI + Full CLI).

Features:
  - Modern dark-mode Tkinter wizard with sidebar stepper, visual storage split bar,
    and collapsible live console log (plus --cli fallback for headless terminals).
  - Supports BOTH:
      (1) Using already-downloaded local release files / folder / .zip
      (2) Auto-downloading the latest release from Imtiaz-Official/pipa-fedora-builder-45
  - Auto-locates or downloads official Google Android Platform Tools (adb & fastboot).
  - Strict device guard: aborts unless fastboot product == "pipa".
  - Zero-TWRP RAM-only installer image (pipa-installer-boot.img) over USB serial:
      * Mandatory SHA-256 verified PC backups (gpt_sda.bin, boot_a.img, dtbo_a.img)
      * Byte/sector-exact 1 MiB-aligned sgdisk repartitioning (auto-skipped if linux exists)
      * First-boot account, hostname, timezone, auto-login, and Wi-Fi provisioning
  - Safe testing modes: --probe-only, --backup-only, --dry-run, --restore-android.
"""

from __future__ import annotations

import argparse
import base64
import ctypes
import dataclasses
import datetime
import glob
import hashlib
import json
import os
import platform
import queue
import re
import shlex
import shutil
import struct
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
import zlib
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

APP_TITLE = "Pipa Dual-Boot Wizard"
APP_SUBTITLE = "Xiaomi Pad 6 (pipa) · Android + Fedora 45 GNOME"
APP_VERSION = "1.0.0"
GITHUB_REPO = "Imtiaz-Official/pipa-fedora-builder-45"
GITHUB_API_LATEST = f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest"

PLATFORM_TOOLS_URLS = {
    "Windows": "https://dl.google.com/android/repository/platform-tools-latest-windows.zip",
    "Linux": "https://dl.google.com/android/repository/platform-tools-latest-linux.zip",
    "Darwin": "https://dl.google.com/android/repository/platform-tools-latest-darwin.zip",
}

MIN_ANDROID_GIB = 24
MIN_FEDORA_GIB = 24
ESP_MIB = 128
TAIL_MARGIN_MIB = 4
ALIGN_BYTES = 1048576  # 1 MiB

COMMON_TIMEZONES = [
    "UTC",
    "Asia/Dhaka",
    "Asia/Kolkata",
    "Asia/Shanghai",
    "Asia/Tokyo",
    "Asia/Singapore",
    "Asia/Dubai",
    "Europe/London",
    "Europe/Berlin",
    "Europe/Paris",
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "Australia/Sydney",
]


# ============================================================================
# Data Models & Pure Logic (Fully Unit-Testable)
# ============================================================================

@dataclasses.dataclass
class PartitionEntry:
    number: int
    name: str
    start_512: int
    size_512: int
    dev: str

    @property
    def start_bytes(self) -> int:
        return self.start_512 * 512

    @property
    def size_bytes(self) -> int:
        return self.size_512 * 512

    @property
    def size_gib(self) -> float:
        return self.size_bytes / (1024 ** 3)


@dataclasses.dataclass
class ProbeInfo:
    version: int
    disk: str
    disk_bytes: int
    sector_bytes: int
    total_sectors: int
    sgdisk_verify: str
    boot_a_dev: str
    dtbo_a_dev: str
    boot_b_dev: str
    dtbo_b_dev: str
    userdata_dev: str
    linux_dev: str
    esp_dev: str
    partitions: List[PartitionEntry]

    @property
    def disk_gib(self) -> float:
        return self.disk_bytes / (1024 ** 3)

    @property
    def has_linux(self) -> bool:
        return bool(self.linux_dev) or any(p.name == "linux" for p in self.partitions)

    @property
    def userdata_part(self) -> Optional[PartitionEntry]:
        for p in self.partitions:
            if p.name == "userdata":
                return p
        return None


@dataclasses.dataclass
class RepartitionPlan:
    sector_bytes: int
    disk_bytes: int
    userdata_num: int
    userdata_start_lba: int
    userdata_end_lba: int
    esp_num: Optional[int]
    esp_start_lba: Optional[int]
    esp_end_lba: Optional[int]
    linux_num: int
    linux_start_lba: int
    linux_end_lba: int
    android_gib: float
    esp_mib: int
    fedora_gib: float
    include_esp: bool
    requested_fedora_gib: int


@dataclasses.dataclass
class FirstBootConfig:
    username: str = "user"
    password: str = "147147"
    root_password: str = "fedora"
    hostname: str = "pipa-fedora"
    timezone: str = "UTC"
    autologin: bool = False
    wifi_ssid: str = ""
    wifi_pass: str = ""


@dataclasses.dataclass
class LocalReleaseAssets:
    base_dir: Optional[Path] = None
    fedora_archive: Optional[Path] = None
    boot_img: Optional[Path] = None
    root_img: Optional[Path] = None
    installer_boot_img: Optional[Path] = None
    dualboot_apk: Optional[Path] = None


def parse_probe_lines(lines: List[str]) -> ProbeInfo:
    kv: Dict[str, str] = {}
    parts: List[PartitionEntry] = []
    for raw in lines:
        line = raw.strip()
        if not line or line in ("BEGIN", "END"):
            continue
        if line.startswith("PART="):
            body = line[5:]
            fields = body.split(":")
            if len(fields) >= 5:
                parts.append(
                    PartitionEntry(
                        number=int(fields[0]),
                        name=fields[1],
                        start_512=int(fields[2]),
                        size_512=int(fields[3]),
                        dev=fields[4],
                    )
                )
        elif "=" in line:
            k, v = line.split("=", 1)
            kv[k.strip()] = v.strip()

    parts.sort(key=lambda p: p.number)
    return ProbeInfo(
        version=int(kv.get("VERSION", "1")),
        disk=kv.get("DISK", "/dev/sda"),
        disk_bytes=int(kv.get("DISK_BYTES", "0")),
        sector_bytes=int(kv.get("SECTOR_BYTES", "4096")),
        total_sectors=int(kv.get("TOTAL_SECTORS", "0")),
        sgdisk_verify=kv.get("SGDISK_VERIFY", "UNKNOWN"),
        boot_a_dev=kv.get("BOOT_A_DEV", ""),
        dtbo_a_dev=kv.get("DTBO_A_DEV", ""),
        boot_b_dev=kv.get("BOOT_B_DEV", ""),
        dtbo_b_dev=kv.get("DTBO_B_DEV", ""),
        userdata_dev=kv.get("USERDATA_DEV", ""),
        linux_dev=kv.get("LINUX_DEV", ""),
        esp_dev=kv.get("ESP_DEV", ""),
        partitions=parts,
    )


def compute_repartition_plan(
    probe: ProbeInfo,
    fedora_gib: int,
    include_esp: bool = True,
) -> RepartitionPlan:
    """
    Mirrors the exact LBA arithmetic used by pipa-installer-agent.sh on the tablet:
      - Preserves userdata's exact start LBA (never truncates downward into rescue)
      - Aligns all new partition boundaries to 1 MiB (256 sectors on 4096B UFS)
      - Leaves 4 MiB tail safety margin for backup GPT
      - Requires userdata to be the last partition on /dev/sda
      - Requires >= 24 GiB for both Android userdata and Fedora linux
    """
    if fedora_gib < MIN_FEDORA_GIB:
        raise ValueError(f"Fedora size must be at least {MIN_FEDORA_GIB} GiB (got {fedora_gib}).")

    if probe.has_linux:
        raise ValueError("A 'linux' partition already exists on /dev/sda; skip repartitioning.")

    ud = probe.userdata_part
    if ud is None:
        raise ValueError("Could not find 'userdata' partition on /dev/sda.")

    max_num = max(p.number for p in probe.partitions)
    max_start = max(p.start_512 for p in probe.partitions)
    if ud.number != max_num or ud.start_512 != max_start:
        raise ValueError(
            f"'userdata' (#{ud.number}) is not the last partition on /dev/sda; aborting for safety."
        )

    sector_bytes = probe.sector_bytes
    if sector_bytes <= 0 or sector_bytes % 512 != 0:
        raise ValueError(f"Unsupported logical sector size: {sector_bytes}")

    mult = sector_bytes // 512
    if ud.start_512 % mult != 0:
        raise ValueError(
            f"userdata start sector ({ud.start_512} * 512B) is not aligned to {sector_bytes}B sectors."
        )

    ud_start_lba = ud.start_512 // mult
    total_lba = probe.disk_bytes // sector_bytes
    align_lba = ALIGN_BYTES // sector_bytes
    tail_lba = TAIL_MARGIN_MIB * align_lba
    last_usable_lba = ((total_lba - tail_lba) // align_lba) * align_lba - 1

    fedora_lba = fedora_gib * 1024 * align_lba
    esp_lba = (ESP_MIB * align_lba) if include_esp else 0
    min_android_lba = MIN_ANDROID_GIB * 1024 * align_lba

    linux_start_lba = ((last_usable_lba + 1 - fedora_lba) // align_lba) * align_lba
    if include_esp:
        esp_start_lba = linux_start_lba - esp_lba
        esp_end_lba = linux_start_lba - 1
        ud_end_lba = esp_start_lba - 1
        esp_num = ud.number + 1
        linux_num = ud.number + 2
    else:
        esp_start_lba = None
        esp_end_lba = None
        ud_end_lba = linux_start_lba - 1
        esp_num = None
        linux_num = ud.number + 1

    ud_sectors = ud_end_lba - ud_start_lba + 1
    if ud_sectors < min_android_lba:
        max_fed = max_fedora_gib_for_probe(probe, include_esp)
        raise ValueError(
            f"Requested {fedora_gib} GiB for Fedora leaves less than {MIN_ANDROID_GIB} GiB for Android "
            f"(maximum safe Fedora size: {max_fed} GiB)."
        )

    # Verify zero overlap with partition immediately preceding userdata (e.g. sda33 rescue)
    for p in probe.partitions:
        if p.number < ud.number:
            prev_end_bytes = (p.start_512 + p.size_512) * 512
            if ud_start_lba * sector_bytes < prev_end_bytes:
                raise ValueError(f"Overlap detected with partition #{p.number} ({p.name})!")

    android_gib = (ud_sectors * sector_bytes) / (1024 ** 3)
    actual_fedora_gib = ((last_usable_lba - linux_start_lba + 1) * sector_bytes) / (1024 ** 3)

    return RepartitionPlan(
        sector_bytes=sector_bytes,
        disk_bytes=probe.disk_bytes,
        userdata_num=ud.number,
        userdata_start_lba=ud_start_lba,
        userdata_end_lba=ud_end_lba,
        esp_num=esp_num,
        esp_start_lba=esp_start_lba,
        esp_end_lba=esp_end_lba,
        linux_num=linux_num,
        linux_start_lba=linux_start_lba,
        linux_end_lba=last_usable_lba,
        android_gib=android_gib,
        esp_mib=ESP_MIB if include_esp else 0,
        fedora_gib=actual_fedora_gib,
        include_esp=include_esp,
        requested_fedora_gib=fedora_gib,
    )


def max_fedora_gib_for_probe(probe: ProbeInfo, include_esp: bool = True) -> int:
    ud = probe.userdata_part
    if ud is None or probe.sector_bytes <= 0:
        return MIN_FEDORA_GIB
    mult = probe.sector_bytes // 512
    ud_start_lba = ud.start_512 // mult
    total_lba = probe.disk_bytes // probe.sector_bytes
    align_lba = ALIGN_BYTES // probe.sector_bytes
    tail_lba = TAIL_MARGIN_MIB * align_lba
    last_usable_lba = ((total_lba - tail_lba) // align_lba) * align_lba - 1
    usable_lba = last_usable_lba - ud_start_lba + 1
    esp_lba = (ESP_MIB * align_lba) if include_esp else 0
    min_android_lba = MIN_ANDROID_GIB * 1024 * align_lba
    avail_fedora_lba = usable_lba - esp_lba - min_android_lba
    return max(MIN_FEDORA_GIB, avail_fedora_lba // (1024 * align_lba))


def shell_single_quote(val: str) -> str:
    """POSIX-safe single-quoting for bash 'source /etc/pipa-firstboot.env'."""
    return "'" + val.replace("'", "'\"'\"'") + "'"


def build_firstboot_env(cfg: FirstBootConfig) -> str:
    """Validate and render /etc/pipa-firstboot.env consumed by pipa-firstboot.service."""
    if not re.match(r"^[a-z_][a-z0-9_-]{0,31}$", cfg.username):
        raise ValueError(
            "Invalid Linux username: use lowercase letters, digits, '_' or '-', starting with a letter."
        )
    if not cfg.password:
        raise ValueError("User password cannot be empty.")
    if not re.match(r"^[a-zA-Z0-9][a-zA-Z0-9.-]{0,62}$", cfg.hostname):
        raise ValueError("Invalid hostname: use letters, digits, '-' or '.'.")

    lines = [
        "# Generated by Pipa Dual-Boot PC Installer",
        f"PIPA_USERNAME={shell_single_quote(cfg.username)}",
        f"PIPA_PASSWORD={shell_single_quote(cfg.password)}",
        f"PIPA_ROOT_PASSWORD={shell_single_quote(cfg.root_password or 'fedora')}",
        f"PIPA_HOSTNAME={shell_single_quote(cfg.hostname)}",
        f"PIPA_TIMEZONE={shell_single_quote(cfg.timezone or 'UTC')}",
        f"PIPA_AUTOLOGIN={'1' if cfg.autologin else '0'}",
    ]
    if cfg.wifi_ssid.strip():
        lines.append(f"PIPA_WIFI_SSID={shell_single_quote(cfg.wifi_ssid.strip())}")
        if cfg.wifi_pass:
            lines.append(f"PIPA_WIFI_PASS={shell_single_quote(cfg.wifi_pass)}")
    return "\n".join(lines) + "\n"


def assert_product_is_pipa(product_str: str) -> None:
    prod = (product_str or "").strip().lower()
    if prod != "pipa":
        raise RuntimeError(
            f"SAFETY ABORT: Connected device reports product='{product_str}', expected 'pipa' "
            "(Xiaomi Pad 6). Refusing to touch a different device!"
        )


def discover_local_assets(
    selected_path: Optional[Path],
    script_dir: Optional[Path] = None,
) -> LocalReleaseAssets:
    """
    Scan a user-selected file or folder (and optionally the script directory as fallback
    for pipa-installer-boot.img) to locate Fedora archive / unpacked images / installer boot / APK.
    """
    assets = LocalReleaseAssets()
    search_dirs: List[Path] = []

    if selected_path is not None:
        p = Path(selected_path)
        if p.is_file():
            name_low = p.name.lower()
            if name_low.endswith(".zip") or name_low.endswith(".tar.zst"):
                if "installer" not in name_low:
                    assets.fedora_archive = p
            elif name_low == "pipa-installer-boot.img":
                assets.installer_boot_img = p
            elif name_low.endswith(".apk"):
                assets.dualboot_apk = p
            elif name_low == "root.img":
                assets.root_img = p
            elif name_low in ("boot.img", "boot-gnome.img"):
                assets.boot_img = p
            assets.base_dir = p.parent
            search_dirs.append(p.parent)
        elif p.is_dir():
            assets.base_dir = p
            search_dirs.append(p)

    if script_dir is not None and Path(script_dir) not in search_dirs:
        search_dirs.append(Path(script_dir))

    for idx, d in enumerate(search_dirs):
        if not d.is_dir():
            continue
        is_primary = idx == 0 and selected_path is not None

        if assets.fedora_archive is None and (is_primary or selected_path is None):
            cands = sorted(
                list(d.glob("pipa-fedora-45-gnome-*.zip"))
                + list(d.glob("pipa-fedora-45-gnome-*.tar.zst")),
                key=lambda x: x.stat().st_mtime,
                reverse=True,
            )
            if cands:
                assets.fedora_archive = cands[0]

        if assets.boot_img is None and (is_primary or selected_path is None):
            for bn in ("boot.img", "boot-gnome.img"):
                cand = d / bn
                if cand.is_file():
                    assets.boot_img = cand
                    break

        if assets.root_img is None and (is_primary or selected_path is None):
            cand = d / "root.img"
            if cand.is_file():
                assets.root_img = cand

        if assets.installer_boot_img is None:
            cand = d / "pipa-installer-boot.img"
            if cand.is_file():
                assets.installer_boot_img = cand

        if assets.dualboot_apk is None:
            for apk_name in ("PipaDualBootSwitcher.apk", "app-debug.apk"):
                cand = d / apk_name
                if cand.is_file():
                    assets.dualboot_apk = cand
                    break

    return assets


def unpack_chunk_header(hdr: bytes) -> Tuple[int, int]:
    """Decode a 10-byte pipa_io chunk header: b'CK' + u32_be(len) + u32_be(crc)."""
    if len(hdr) != 10 or hdr[:2] != b"CK":
        raise ValueError(f"Invalid chunk header: {hdr!r}")
    length, crc = struct.unpack(">II", hdr[2:])
    return length, crc


# ============================================================================
# Cross-Platform USB Serial Transport (Win32 ctypes / POSIX termios)
# ============================================================================

class SerialTransport:
    def __init__(self, port: str):
        self.port = port
        self._is_win = platform.system() == "Windows"
        self._handle = None
        self._fd: Optional[int] = None

    def open(self) -> None:
        if self._is_win:
            self._open_win32()
        else:
            self._open_posix()

    def close(self) -> None:
        if self._is_win and self._handle is not None:
            ctypes.windll.kernel32.CloseHandle(self._handle)
            self._handle = None
        elif self._fd is not None:
            try:
                os.close(self._fd)
            except OSError:
                pass
            self._fd = None

    def _open_win32(self) -> None:
        k32 = ctypes.windll.kernel32
        GENERIC_READ = 0x80000000
        GENERIC_WRITE = 0x40000000
        OPEN_EXISTING = 3
        INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value

        k32.CreateFileW.restype = ctypes.c_void_p
        dev = f"\\\\.\\{self.port}" if not self.port.startswith("\\\\.\\") else self.port
        h = k32.CreateFileW(dev, GENERIC_READ | GENERIC_WRITE, 0, None, OPEN_EXISTING, 0, None)
        if not h or h == INVALID_HANDLE_VALUE:
            err = ctypes.GetLastError()
            raise OSError(f"Failed to open {self.port} (Win32 error {err})")

        class DCB(ctypes.Structure):
            _fields_ = [
                ("DCBlength", ctypes.c_uint32),
                ("BaudRate", ctypes.c_uint32),
                ("fBitFields", ctypes.c_uint32),
                ("wReserved", ctypes.c_uint16),
                ("XonLim", ctypes.c_uint16),
                ("XoffLim", ctypes.c_uint16),
                ("ByteSize", ctypes.c_uint8),
                ("Parity", ctypes.c_uint8),
                ("StopBits", ctypes.c_uint8),
                ("XonChar", ctypes.c_char),
                ("XoffChar", ctypes.c_char),
                ("ErrorChar", ctypes.c_char),
                ("EofChar", ctypes.c_char),
                ("EvtChar", ctypes.c_char),
                ("wReserved1", ctypes.c_uint16),
            ]

        class COMMTIMEOUTS(ctypes.Structure):
            _fields_ = [
                ("ReadIntervalTimeout", ctypes.c_uint32),
                ("ReadTotalTimeoutMultiplier", ctypes.c_uint32),
                ("ReadTotalTimeoutConstant", ctypes.c_uint32),
                ("WriteTotalTimeoutMultiplier", ctypes.c_uint32),
                ("WriteTotalTimeoutConstant", ctypes.c_uint32),
            ]

        dcb = DCB()
        dcb.DCBlength = ctypes.sizeof(DCB)
        k32.GetCommState(ctypes.c_void_p(h), ctypes.byref(dcb))
        dcb.BaudRate = 115200
        dcb.ByteSize = 8
        dcb.Parity = 0
        dcb.StopBits = 0
        # fBinary=1, fDtrControl=1 (enable), fRtsControl=1 (enable)
        dcb.fBitFields = 0x0001 | (1 << 4) | (1 << 12)
        k32.SetCommState(ctypes.c_void_p(h), ctypes.byref(dcb))

        to = COMMTIMEOUTS(50, 0, 250, 0, 5000)
        k32.SetCommTimeouts(ctypes.c_void_p(h), ctypes.byref(to))
        k32.SetupComm(ctypes.c_void_p(h), 65536, 65536)
        k32.PurgeComm(ctypes.c_void_p(h), 0x000F)
        self._handle = h

    def _open_posix(self) -> None:
        import termios

        fd = os.open(self.port, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
        attrs = termios.tcgetattr(fd)
        attrs[0] = 0
        attrs[1] = 0
        attrs[2] = termios.CS8 | termios.CREAD | termios.CLOCAL
        attrs[3] = 0
        attrs[6][termios.VMIN] = 0
        attrs[6][termios.VTIME] = 2
        termios.tcsetattr(fd, termios.TCSANOW, attrs)
        termios.tcflush(fd, termios.TCIOFLUSH)
        self._fd = fd

    def write_all(self, data: bytes) -> None:
        if self._is_win:
            k32 = ctypes.windll.kernel32
            mv = memoryview(data)
            off = 0
            while off < len(data):
                chunk = bytes(mv[off:])
                written = ctypes.c_uint32(0)
                ok = k32.WriteFile(
                    ctypes.c_void_p(self._handle),
                    chunk,
                    len(chunk),
                    ctypes.byref(written),
                    None,
                )
                if not ok:
                    raise OSError(f"WriteFile failed on {self.port} (err={ctypes.GetLastError()})")
                off += written.value
        else:
            assert self._fd is not None
            off = 0
            while off < len(data):
                n = os.write(self._fd, data[off:])
                if n <= 0:
                    raise OSError(f"write failed on {self.port}")
                off += n

    def read_some(self, max_bytes: int, timeout: float = 1.0) -> bytes:
        deadline = time.monotonic() + timeout
        if self._is_win:
            k32 = ctypes.windll.kernel32
            buf = ctypes.create_string_buffer(max_bytes)
            while time.monotonic() < deadline:
                errs = ctypes.c_uint32(0)
                k32.ClearCommError(ctypes.c_void_p(self._handle), ctypes.byref(errs), None)
                got = ctypes.c_uint32(0)
                ok = k32.ReadFile(
                    ctypes.c_void_p(self._handle),
                    buf,
                    max_bytes,
                    ctypes.byref(got),
                    None,
                )
                if not ok:
                    raise OSError(f"ReadFile failed on {self.port} (err={ctypes.GetLastError()})")
                if got.value > 0:
                    return buf.raw[: got.value]
            return b""
        else:
            import select

            assert self._fd is not None
            while True:
                rem = deadline - time.monotonic()
                if rem <= 0:
                    return b""
                r, _, _ = select.select([self._fd], [], [], min(0.25, rem))
                if r:
                    data = os.read(self._fd, max_bytes)
                    if data:
                        return data

    def read_exact(self, n: int, timeout: float = 15.0) -> bytes:
        deadline = time.monotonic() + timeout
        out = bytearray()
        while len(out) < n:
            rem = deadline - time.monotonic()
            if rem <= 0:
                raise TimeoutError(f"Timed out reading {n} bytes from {self.port} (got {len(out)})")
            chunk = self.read_some(n - len(out), timeout=min(1.0, rem))
            if chunk:
                out.extend(chunk)
        return bytes(out)

    def read_line(self, timeout: float = 15.0) -> str:
        deadline = time.monotonic() + timeout
        buf = bytearray()
        while True:
            rem = deadline - time.monotonic()
            if rem <= 0:
                raise TimeoutError(f"Timed out waiting for line from {self.port}")
            ch = self.read_some(1, timeout=min(0.5, rem))
            if not ch:
                continue
            if ch == b"\r":
                continue
            if ch == b"\n":
                return buf.decode("utf-8", errors="replace")
            buf.extend(ch)

    def drain(self) -> None:
        while self.read_some(4096, timeout=0.05):
            pass


def discover_serial_ports() -> List[str]:
    """Return candidate USB serial ports, prioritizing Linux g_serial (VID_0525&PID_A4A7)."""
    sysname = platform.system()
    if sysname == "Windows":
        preferred: List[str] = []
        others: List[str] = []
        try:
            cmd = [
                "powershell",
                "-NoProfile",
                "-Command",
                (
                    "Get-CimInstance Win32_PnPEntity | "
                    "Where-Object { $_.Name -match '\\(COM\\d+\\)' } | "
                    "ForEach-Object { \"$($_.PNPDeviceID)|$($_.Name)\" }"
                ),
            ]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=8)
            for line in res.stdout.splitlines():
                m = re.search(r"\((COM\d+)\)", line)
                if not m:
                    continue
                port = m.group(1)
                if "VID_0525" in line.upper() and ("PID_A4A7" in line.upper() or "PID_A4A6" in line.upper()):
                    if port not in preferred:
                        preferred.append(port)
                else:
                    if port not in others and port not in preferred:
                        others.append(port)
        except Exception:
            pass
        return preferred + others
    elif sysname == "Darwin":
        return sorted(glob.glob("/dev/cu.usbmodem*"))
    else:
        return sorted(glob.glob("/dev/ttyACM*") + glob.glob("/dev/ttyUSB*"))


class PipaAgentClient:
    """High-level client for pipa-installer-boot.img over USB serial."""

    def __init__(self, port: str, log: Callable[[str, str], None]):
        self.port = port
        self.log = log
        self.ser = SerialTransport(port)

    def __enter__(self) -> "PipaAgentClient":
        self.ser.open()
        return self

    def __exit__(self, *exc) -> None:
        self.ser.close()

    def ping(self, retries: int = 5) -> str:
        for _ in range(retries):
            self.ser.drain()
            self.ser.write_all(b"PING\n")
            try:
                line = self.ser.read_line(timeout=2.5)
                if line.startswith("OK PONG"):
                    return line
            except TimeoutError:
                time.sleep(0.3)
        raise TimeoutError(f"No PIPA-INSTALLER response on {self.port}")

    def probe(self) -> ProbeInfo:
        self.ser.drain()
        self.ser.write_all(b"PROBE\n")
        lines: List[str] = []
        started = False
        deadline = time.monotonic() + 20.0
        while time.monotonic() < deadline:
            line = self.ser.read_line(timeout=5.0)
            if line == "BEGIN":
                started = True
                continue
            if line == "END":
                break
            if started:
                lines.append(line)
        if not started:
            raise RuntimeError("PROBE did not receive BEGIN/END block from installer agent.")
        return parse_probe_lines(lines)

    def backup(
        self,
        target: str,
        dest_file: Path,
        progress_cb: Optional[Callable[[int, int], None]] = None,
    ) -> Tuple[int, str]:
        self.ser.drain()
        self.ser.write_all(f"BACKUP {target}\n".encode("ascii"))
        hdr_line = self.ser.read_line(timeout=30.0)
        if hdr_line.startswith("ERR"):
            raise RuntimeError(f"Tablet refused BACKUP {target}: {hdr_line}")
        parts = hdr_line.split()
        if len(parts) < 5 or parts[0] != "STREAM_BEGIN":
            raise RuntimeError(f"Unexpected BACKUP header: {hdr_line!r}")

        expected_bytes = int(parts[2])
        expected_sha = parts[3].lower()
        codec = parts[4]
        if codec != "gzip":
            raise RuntimeError(f"Unsupported backup stream codec: {codec}")

        dest_file.parent.mkdir(parents=True, exist_ok=True)
        tmp_file = dest_file.with_suffix(dest_file.suffix + ".part")
        decomp = zlib.decompressobj(16 + zlib.MAX_WBITS)
        sha = hashlib.sha256()
        raw_written = 0
        comp_received = 0

        with open(tmp_file, "wb") as f:
            self.ser.write_all(b"N")
            while True:
                retries = 0
                while True:
                    try:
                        hdr = self.ser.read_exact(10, timeout=20.0)
                        length, expected_crc = unpack_chunk_header(hdr)
                        payload = self.ser.read_exact(length, timeout=20.0) if length > 0 else b""
                        actual_crc = (zlib.crc32(payload) & 0xFFFFFFFF) if length > 0 else 0
                        if actual_crc != expected_crc:
                            raise ValueError(
                                f"CRC mismatch (expected {expected_crc:#x}, got {actual_crc:#x})"
                            )
                        break
                    except (ValueError, TimeoutError) as e:
                        retries += 1
                        if retries > 5:
                            self.ser.write_all(b"A")
                            raise RuntimeError(f"Backup transfer failed for {target}: {e}")
                        self.log("WARN", f"Retrying chunk for {target} ({e})...")
                        self.ser.drain()
                        self.ser.write_all(b"R")

                if length == 0:
                    break

                comp_received += length
                raw_chunk = decomp.decompress(payload)
                if raw_chunk:
                    f.write(raw_chunk)
                    sha.update(raw_chunk)
                    raw_written += len(raw_chunk)
                    if progress_cb:
                        progress_cb(raw_written, expected_bytes)

                self.ser.write_all(b"N")

            tail = decomp.flush()
            if tail:
                f.write(tail)
                sha.update(tail)
                raw_written += len(tail)
                if progress_cb:
                    progress_cb(raw_written, expected_bytes)

        actual_sha = sha.hexdigest().lower()
        if raw_written != expected_bytes or actual_sha != expected_sha:
            tmp_file.unlink(missing_ok=True)
            raise RuntimeError(
                f"SHA-256 verification failed for {target}! "
                f"bytes={raw_written}/{expected_bytes}, sha={actual_sha[:12]}!={expected_sha[:12]}"
            )

        tmp_file.replace(dest_file)
        return raw_written, actual_sha

    def repartition(self, fedora_gib: int, include_esp: bool, confirm_token: str) -> str:
        if confirm_token != "PIPA_WIPE_USERDATA":
            raise ValueError("Refusing to send REPART without PIPA_WIPE_USERDATA token.")
        esp_flag = 1 if include_esp else 0
        self.ser.drain()
        self.ser.write_all(f"REPART {fedora_gib} {esp_flag} {confirm_token}\n".encode("ascii"))
        reply = self.ser.read_line(timeout=60.0)
        if not reply.startswith("OK "):
            raise RuntimeError(f"Repartition failed on tablet: {reply}")
        return reply

    def provision(self, env_content: str) -> str:
        b64 = base64.b64encode(env_content.encode("utf-8")).decode("ascii")
        self.ser.drain()
        self.ser.write_all(f"PROVISION {b64}\n".encode("ascii"))
        reply = self.ser.read_line(timeout=30.0)
        if not reply.startswith("OK "):
            raise RuntimeError(f"First-boot provisioning failed: {reply}")
        return reply

    def reboot(self, mode: str = "bootloader") -> str:
        self.ser.drain()
        self.ser.write_all(f"REBOOT {mode}\n".encode("ascii"))
        try:
            return self.ser.read_line(timeout=5.0)
        except TimeoutError:
            return f"OK REBOOTING {mode}"


# ============================================================================
# ADB / Fastboot & Release Download Manager
# ============================================================================

class ToolRunner:
    def __init__(self, work_dir: Path, log: Callable[[str, str], None]):
        self.work_dir = work_dir
        self.log = log
        self.adb: Optional[str] = None
        self.fastboot: Optional[str] = None
        self.refresh_tools()

    def refresh_tools(self) -> Tuple[Optional[str], Optional[str]]:
        exe = ".exe" if platform.system() == "Windows" else ""
        local_pt = self.work_dir / "tools" / "platform-tools"
        local_adb = local_pt / f"adb{exe}"
        local_fb = local_pt / f"fastboot{exe}"

        self.adb = str(local_adb) if local_adb.is_file() else shutil.which("adb")
        self.fastboot = str(local_fb) if local_fb.is_file() else shutil.which("fastboot")
        return self.adb, self.fastboot

    def ensure_platform_tools(
        self, progress_cb: Optional[Callable[[int, int], None]] = None
    ) -> Tuple[str, str]:
        self.refresh_tools()
        if self.adb and self.fastboot:
            return self.adb, self.fastboot

        sysname = platform.system()
        url = PLATFORM_TOOLS_URLS.get(sysname)
        if not url:
            raise RuntimeError(f"Unsupported OS for auto Platform-Tools download: {sysname}")

        tools_dir = self.work_dir / "tools"
        tools_dir.mkdir(parents=True, exist_ok=True)
        zip_path = tools_dir / "platform-tools.zip"
        self.log("INFO", f"Downloading Google Android Platform Tools ({sysname})...")
        download_file(url, zip_path, progress_cb=progress_cb)
        self.log("INFO", "Extracting Platform Tools...")
        with zipfile.ZipFile(zip_path, "r") as zf:
            zf.extractall(tools_dir)
        zip_path.unlink(missing_ok=True)

        if sysname != "Windows":
            for bin_name in ("adb", "fastboot"):
                p = tools_dir / "platform-tools" / bin_name
                if p.exists():
                    p.chmod(0o755)

        self.refresh_tools()
        if not (self.adb and self.fastboot):
            raise RuntimeError("Failed to locate adb/fastboot after extracting Platform Tools.")
        self.log("OK", f"Platform Tools ready: {self.fastboot}")
        return self.adb, self.fastboot

    def _run(self, args: List[str], timeout: int = 300) -> subprocess.CompletedProcess:
        creationflags = 0x08000000 if platform.system() == "Windows" else 0  # CREATE_NO_WINDOW
        return subprocess.run(
            args,
            capture_output=True,
            text=True,
            timeout=timeout,
            creationflags=creationflags,
        )

    def adb_devices(self) -> List[str]:
        if not self.adb:
            return []
        try:
            res = self._run([self.adb, "devices"], timeout=10)
            devs = []
            for line in res.stdout.splitlines()[1:]:
                parts = line.strip().split()
                if len(parts) >= 2 and parts[1] == "device":
                    devs.append(parts[0])
            return devs
        except Exception:
            return []

    def fastboot_devices(self) -> List[str]:
        if not self.fastboot:
            return []
        try:
            res = self._run([self.fastboot, "devices"], timeout=10)
            devs = []
            for line in res.stdout.splitlines():
                parts = line.strip().split()
                if len(parts) >= 2 and "fastboot" in parts[1].lower():
                    devs.append(parts[0])
            return devs
        except Exception:
            return []

    def fastboot_getvar(self, var: str) -> str:
        assert self.fastboot
        res = self._run([self.fastboot, "getvar", var], timeout=15)
        combined = res.stdout + "\n" + res.stderr
        for line in combined.splitlines():
            m = re.match(rf"^\s*{re.escape(var)}\s*:\s*(.*)$", line, re.IGNORECASE)
            if m:
                return m.group(1).strip()
        return ""

    def verify_pipa_fastboot(self) -> str:
        prod = self.fastboot_getvar("product")
        assert_product_is_pipa(prod)
        slot = self.fastboot_getvar("current-slot")
        self.log("OK", f"Verified Xiaomi Pad 6 (product={prod}, current-slot={slot or '?'})")
        return slot

    def reboot_adb_to_bootloader(self) -> None:
        assert self.adb
        self.log("INFO", "Rebooting tablet from Android into Fastboot...")
        self._run([self.adb, "reboot", "bootloader"], timeout=15)

    def wait_for_fastboot(self, timeout: int = 45) -> str:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            devs = self.fastboot_devices()
            if devs:
                return devs[0]
            time.sleep(1.0)
        raise TimeoutError(
            "Tablet not detected in Fastboot mode. Hold Volume Down + Power until FASTBOOT appears."
        )

    def fastboot_boot_ram(self, boot_img: Path) -> None:
        assert self.fastboot
        self.verify_pipa_fastboot()
        self.log("INFO", f"Booting RAM-only image: {boot_img.name} (does not modify flash)...")
        res = self._run([self.fastboot, "boot", str(boot_img)], timeout=60)
        if res.returncode != 0:
            raise RuntimeError(f"fastboot boot failed: {res.stderr.strip() or res.stdout.strip()}")
        self.log("OK", "Installer image booted into RAM. Waiting for USB serial...")

    def wait_for_agent(self, preferred_port: Optional[str] = None, timeout: int = 45) -> str:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            ports = [preferred_port] if preferred_port else discover_serial_ports()
            for port in ports:
                if not port:
                    continue
                try:
                    with PipaAgentClient(port, self.log) as client:
                        pong = client.ping(retries=2)
                        self.log("OK", f"Connected to installer agent on {port}: {pong}")
                        return port
                except Exception:
                    pass
            time.sleep(1.0)
        raise TimeoutError(
            "Installer USB serial port did not appear. Check USB cable (data cable, not charge-only)."
        )

    def fastboot_flash(self, partition: str, img: Path) -> None:
        assert self.fastboot
        self.log("INFO", f"Flashing {partition} <- {img.name} ({img.stat().st_size / (1024**2):.1f} MiB)...")
        res = self._run([self.fastboot, "flash", partition, str(img)], timeout=900)
        if res.returncode != 0:
            raise RuntimeError(f"fastboot flash {partition} failed: {res.stderr.strip() or res.stdout.strip()}")
        self.log("OK", f"Flashed {partition} successfully.")

    def fastboot_erase(self, partition: str) -> None:
        assert self.fastboot
        self.log("INFO", f"Erasing {partition}...")
        res = self._run([self.fastboot, "erase", partition], timeout=60)
        if res.returncode != 0:
            raise RuntimeError(f"fastboot erase {partition} failed: {res.stderr.strip() or res.stdout.strip()}")
        self.log("OK", f"Erased {partition}.")

    def fastboot_set_active(self, slot: str) -> None:
        assert self.fastboot
        self.log("INFO", f"Setting active boot slot to '{slot}'...")
        res = self._run([self.fastboot, "set_active", slot], timeout=30)
        if res.returncode != 0:
            raise RuntimeError(f"fastboot set_active {slot} failed: {res.stderr.strip() or res.stdout.strip()}")
        self.log("OK", f"Active slot set to '{slot}'.")

    def fastboot_reboot(self) -> None:
        assert self.fastboot
        self.log("INFO", "Rebooting tablet...")
        self._run([self.fastboot, "reboot"], timeout=30)

    def adb_install_apk(self, apk_path: Path) -> None:
        assert self.adb
        self.log("INFO", f"Installing {apk_path.name} onto Android...")
        res = self._run([self.adb, "install", "-r", str(apk_path)], timeout=120)
        if res.returncode != 0:
            raise RuntimeError(f"adb install failed: {res.stderr.strip() or res.stdout.strip()}")
        self.log("OK", f"Installed {apk_path.name} successfully.")


def fetch_latest_release_info() -> dict:
    req = urllib.request.Request(
        GITHUB_API_LATEST,
        headers={"User-Agent": f"PipaDualBoot/{APP_VERSION}", "Accept": "application/vnd.github+json"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(
    url: str,
    dest: Path,
    progress_cb: Optional[Callable[[int, int], None]] = None,
) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + ".part")
    existing = part.stat().st_size if part.exists() else 0

    headers = {"User-Agent": f"PipaDualBoot/{APP_VERSION}"}
    if existing > 0:
        headers["Range"] = f"bytes={existing}-"

    req = urllib.request.Request(url, headers=headers)
    try:
        resp = urllib.request.urlopen(req, timeout=60)
    except urllib.error.HTTPError as e:
        if e.code == 416:
            part.unlink(missing_ok=True)
            existing = 0
            req = urllib.request.Request(url, headers={"User-Agent": f"PipaDualBoot/{APP_VERSION}"})
            resp = urllib.request.urlopen(req, timeout=60)
        else:
            raise

    with resp:
        is_partial = resp.status == 206
        cl = resp.headers.get("Content-Length")
        total = (existing + int(cl)) if (cl and is_partial) else (int(cl) if cl else 0)
        mode = "ab" if is_partial else "wb"
        downloaded = existing if is_partial else 0

        with open(part, mode) as f:
            while True:
                buf = resp.read(262144)
                if not buf:
                    break
                f.write(buf)
                downloaded += len(buf)
                if progress_cb:
                    progress_cb(downloaded, total)

    part.replace(dest)
    return dest


def extract_fedora_images(
    assets: LocalReleaseAssets,
    extract_dir: Path,
    log: Callable[[str, str], None],
) -> Tuple[Path, Path]:
    if assets.boot_img and assets.root_img and assets.boot_img.is_file() and assets.root_img.is_file():
        return assets.boot_img, assets.root_img

    if not assets.fedora_archive or not assets.fedora_archive.is_file():
        raise FileNotFoundError("No Fedora release archive (.zip / .tar.zst) or boot.img+root.img selected.")

    extract_dir.mkdir(parents=True, exist_ok=True)
    arch = assets.fedora_archive
    boot_out = extract_dir / "boot.img"
    root_out = extract_dir / "root.img"

    if boot_out.is_file() and root_out.is_file() and root_out.stat().st_size > 100 * 1024 * 1024:
        log("OK", f"Reusing already-extracted images in {extract_dir}")
        return boot_out, root_out

    log("INFO", f"Extracting {arch.name} into {extract_dir}...")
    if arch.name.lower().endswith(".zip"):
        with zipfile.ZipFile(arch, "r") as zf:
            for info in zf.infolist():
                base = Path(info.filename).name
                if base in ("boot.img", "root.img"):
                    target = extract_dir / base
                    with zf.open(info) as src, open(target, "wb") as dst:
                        shutil.copyfileobj(src, dst, length=1024 * 1024)
                    log("OK", f"Extracted {base} ({target.stat().st_size / (1024**2):.1f} MiB)")
    elif arch.name.lower().endswith(".tar.zst"):
        if not shutil.which("tar"):
            raise RuntimeError("Extracting .tar.zst requires 'tar' and 'zstd' installed in PATH.")
        subprocess.run(["tar", "--zstd", "-xf", str(arch), "-C", str(extract_dir)], check=True)
    else:
        raise RuntimeError(f"Unsupported archive format: {arch.name}")

    if not (boot_out.is_file() and root_out.is_file()):
        raise FileNotFoundError(f"Could not find boot.img and root.img inside {arch.name}.")
    return boot_out, root_out


# ============================================================================
# High-Level Orchestrator Operations (Shared by GUI & CLI)
# ============================================================================

class DualBootOrchestrator:
    def __init__(
        self,
        work_dir: Path,
        log: Callable[[str, str], None],
        progress: Optional[Callable[[float, str], None]] = None,
    ):
        self.work_dir = work_dir
        self.log = log
        self.progress = progress or (lambda pct, msg: None)
        self.tools = ToolRunner(work_dir, log)
        self.probe_info: Optional[ProbeInfo] = None
        self.agent_port: Optional[str] = None
        self.backup_dir: Optional[Path] = None

    def connect_or_boot_agent(
        self,
        installer_boot_img: Optional[Path],
        preferred_port: Optional[str] = None,
    ) -> Tuple[str, ProbeInfo]:
        # 1. First check if the installer agent is ALREADY running on USB serial
        self.progress(10, "Checking for active Pipa Installer USB link...")
        ports = [preferred_port] if preferred_port else discover_serial_ports()
        for p in ports:
            if not p:
                continue
            try:
                with PipaAgentClient(p, self.log) as cli:
                    pong = cli.ping(retries=1)
                    self.log("OK", f"Installer agent already active on {p}: {pong}")
                    info = cli.probe()
                    self.agent_port = p
                    self.probe_info = info
                    self.progress(100, "Connected and probed tablet.")
                    return p, info
            except Exception:
                pass

        # 2. Otherwise ensure Platform Tools and boot pipa-installer-boot.img via fastboot boot
        self.tools.ensure_platform_tools()
        if not self.tools.fastboot_devices():
            if self.tools.adb_devices():
                self.progress(25, "Rebooting Android tablet into Fastboot...")
                self.tools.reboot_adb_to_bootloader()
            else:
                self.progress(25, "Waiting for tablet in Fastboot (Vol Down + Power)...")
            self.tools.wait_for_fastboot(timeout=45)

        if not installer_boot_img or not installer_boot_img.is_file():
            raise FileNotFoundError(
                "pipa-installer-boot.img not found. Select a local folder containing it or use Auto-Download."
            )

        self.progress(50, "Booting RAM-only pipa-installer-boot.img...")
        self.tools.fastboot_boot_ram(installer_boot_img)
        self.progress(75, "Waiting for USB serial handshake...")
        port = self.tools.wait_for_agent(preferred_port=preferred_port, timeout=45)
        with PipaAgentClient(port, self.log) as cli:
            info = cli.probe()
        self.agent_port = port
        self.probe_info = info
        self.progress(100, f"Probed {info.disk_gib:.1f} GiB UFS ({len(info.partitions)} partitions).")
        return port, info

    def run_mandatory_backup(self, out_dir: Optional[Path] = None) -> Path:
        if not self.agent_port:
            raise RuntimeError("Connect to installer agent first.")
        ts = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
        bdir = out_dir or (self.work_dir / "pipa-backups" / ts)
        bdir.mkdir(parents=True, exist_ok=True)
        manifest: Dict[str, Dict[str, object]] = {}

        targets = [
            ("gpt_sda", "gpt_sda.bin", 0, 10),
            ("dtbo_a", "dtbo_a.img", 10, 30),
            ("boot_a", "boot_a.img", 30, 100),
        ]
        with PipaAgentClient(self.agent_port, self.log) as cli:
            for target, fname, p_start, p_end in targets:
                self.log("INFO", f"Backing up {target} -> {fname}...")

                def _cb(done: int, total: int, s=p_start, e=p_end, fn=fname) -> None:
                    frac = (done / total) if total > 0 else 1.0
                    pct = s + frac * (e - s)
                    self.progress(pct, f"Backing up {fn} ({done / (1024**2):.1f}/{total / (1024**2):.1f} MiB)")

                nbytes, sha = cli.backup(target, bdir / fname, progress_cb=_cb)
                manifest[fname] = {"bytes": nbytes, "sha256": sha}
                self.log("OK", f"Verified {fname}: {nbytes:,} bytes | SHA-256 {sha[:16]}...")

        (bdir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        self.backup_dir = bdir
        self.progress(100, f"All backups verified in {bdir}")
        return bdir

    def restore_android_slot_a(self) -> None:
        self.tools.ensure_platform_tools()
        # If currently in installer agent, ask it to reboot to bootloader first
        if self.agent_port:
            try:
                with PipaAgentClient(self.agent_port, self.log) as cli:
                    cli.reboot("bootloader")
                self.agent_port = None
            except Exception:
                pass
        if not self.tools.fastboot_devices() and self.tools.adb_devices():
            self.tools.reboot_adb_to_bootloader()
        self.tools.wait_for_fastboot(timeout=45)
        self.tools.verify_pipa_fastboot()
        self.tools.fastboot_set_active("a")
        self.tools.fastboot_reboot()
        self.log("OK", "Tablet switched to Slot A (Android / HyperOS) and rebooting!")

    def flash_and_provision(
        self,
        assets: LocalReleaseAssets,
        cfg: FirstBootConfig,
        dry_run: bool = False,
    ) -> None:
        env_text = build_firstboot_env(cfg)

        if dry_run:
            self.log("INFO", "[DRY-RUN] Validated /etc/pipa-firstboot.env:")
            for line in env_text.splitlines():
                safe = re.sub(r"(PASS\w*=).*", r"\1'***'", line)
                self.log("INFO", f"  {safe}")
            self.log("INFO", "[DRY-RUN] Would execute:")
            self.log("INFO", "  1. fastboot getvar product == pipa")
            self.log("INFO", "  2. fastboot flash boot_b boot.img")
            self.log("INFO", "  3. fastboot flash linux root.img")
            self.log("INFO", "  4. fastboot erase dtbo_b")
            self.log("INFO", "  5. fastboot boot pipa-installer-boot.img -> PROVISION /etc/pipa-firstboot.env")
            self.log("INFO", "  6. fastboot set_active b && fastboot reboot")
            self.progress(100, "Dry-run plan complete (zero writes made).")
            return

        self.tools.ensure_platform_tools()
        self.progress(5, "Preparing boot.img & root.img...")
        extract_dir = self.work_dir / "extracted"
        boot_img, root_img = extract_fedora_images(assets, extract_dir, self.log)

        # Ensure tablet is in Fastboot
        if self.agent_port:
            try:
                with PipaAgentClient(self.agent_port, self.log) as cli:
                    cli.reboot("bootloader")
                self.agent_port = None
            except Exception:
                pass
        if not self.tools.fastboot_devices() and self.tools.adb_devices():
            self.tools.reboot_adb_to_bootloader()
        self.progress(15, "Waiting for Fastboot...")
        self.tools.wait_for_fastboot(timeout=45)
        self.tools.verify_pipa_fastboot()

        self.progress(25, "Flashing boot_b...")
        self.tools.fastboot_flash("boot_b", boot_img)

        self.progress(45, "Flashing linux (root.img — may take 2-4 min)...")
        self.tools.fastboot_flash("linux", root_img)

        self.progress(72, "Erasing dtbo_b...")
        self.tools.fastboot_erase("dtbo_b")

        if assets.installer_boot_img and assets.installer_boot_img.is_file():
            self.progress(80, "Booting installer RAM image to write Fedora account & Wi-Fi...")
            self.tools.fastboot_boot_ram(assets.installer_boot_img)
            port = self.tools.wait_for_agent(timeout=45)
            with PipaAgentClient(port, self.log) as cli:
                res = cli.provision(env_text)
                self.log("OK", f"Provisioned /etc/pipa-firstboot.env ({res})")
                cli.reboot("bootloader")
            self.progress(92, "Returning to Fastboot to activate Slot B...")
            self.tools.wait_for_fastboot(timeout=45)
        else:
            self.log("WARN", "pipa-installer-boot.img absent; skipping first-boot pre-provisioning (default login: user / 147147).")

        self.progress(96, "Activating Slot B & booting Fedora 45 GNOME...")
        self.tools.fastboot_set_active("b")
        self.tools.fastboot_reboot()
        self.progress(100, "Done! Tablet is booting into Fedora 45 GNOME.")
        self.log("OK", "All done! Welcome to Fedora 45 GNOME on Xiaomi Pad 6.")


# ============================================================================
# Modern Dark-Mode Desktop GUI (Tkinter / TTK)
# ============================================================================

def launch_gui(initial_local_path: Optional[Path] = None, initial_installer_boot: Optional[Path] = None) -> int:
    try:
        import tkinter as tk
        from tkinter import filedialog, messagebox, ttk
    except Exception as e:
        print(f"[WARN] Tkinter GUI unavailable ({e}); falling back to CLI mode.", file=sys.stderr)
        return 1

    # Dark modern palette
    BG = "#0B1020"
    SIDEBAR_BG = "#0F172A"
    CARD_BG = "#131C31"
    INPUT_BG = "#1E293B"
    BORDER = "#27354F"
    ACCENT = "#38BDF8"
    ACCENT_HOVER = "#0EA5E9"
    INDIGO = "#6366F1"
    SUCCESS = "#10B981"
    WARN = "#F59E0B"
    DANGER = "#EF4444"
    TEXT = "#F1F5F9"
    MUTED = "#94A3B8"
    LOG_BG = "#060A14"

    FONT_UI = ("Segoe UI" if platform.system() == "Windows" else "Helvetica", 10)
    FONT_BOLD = (FONT_UI[0], 10, "bold")
    FONT_H1 = (FONT_UI[0], 16, "bold")
    FONT_H2 = (FONT_UI[0], 12, "bold")
    FONT_SMALL = (FONT_UI[0], 9)
    FONT_MONO = ("Consolas" if platform.system() == "Windows" else "Monospace", 9)

    root = tk.Tk()
    root.title(f"{APP_TITLE} v{APP_VERSION}")
    root.geometry("1040x740")
    root.minsize(920, 660)
    root.configure(bg=BG)

    # Enable crisp DPI scaling on Windows
    if platform.system() == "Windows":
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            pass

    style = ttk.Style(root)
    style.theme_use("clam")
    style.configure(".", background=CARD_BG, foreground=TEXT, font=FONT_UI)
    style.configure("TFrame", background=BG)
    style.configure("Card.TFrame", background=CARD_BG)
    style.configure("Sidebar.TFrame", background=SIDEBAR_BG)
    style.configure("TLabel", background=CARD_BG, foreground=TEXT, font=FONT_UI)
    style.configure("Muted.TLabel", background=CARD_BG, foreground=MUTED, font=FONT_SMALL)
    style.configure("H1.TLabel", background=BG, foreground=TEXT, font=FONT_H1)
    style.configure("H2.TLabel", background=CARD_BG, foreground=TEXT, font=FONT_H2)
    style.configure("TCheckbutton", background=CARD_BG, foreground=TEXT, font=FONT_UI)
    style.map("TCheckbutton", background=[("active", CARD_BG)])
    style.configure("TRadiobutton", background=CARD_BG, foreground=TEXT, font=FONT_BOLD)
    style.map("TRadiobutton", background=[("active", CARD_BG)])
    style.configure(
        "Accent.TButton",
        background=ACCENT,
        foreground="#06121F",
        font=FONT_BOLD,
        padding=(14, 8),
        borderwidth=0,
    )
    style.map("Accent.TButton", background=[("active", ACCENT_HOVER), ("disabled", "#334155")])
    style.configure(
        "Secondary.TButton",
        background=INPUT_BG,
        foreground=TEXT,
        font=FONT_UI,
        padding=(12, 7),
        borderwidth=0,
    )
    style.map("Secondary.TButton", background=[("active", "#334155")])
    style.configure(
        "Danger.TButton",
        background=DANGER,
        foreground="#FFFFFF",
        font=FONT_BOLD,
        padding=(14, 8),
        borderwidth=0,
    )
    style.map("Danger.TButton", background=[("active", "#DC2626"), ("disabled", "#475569")])
    style.configure(
        "Horizontal.TProgressbar",
        troughcolor=INPUT_BG,
        background=ACCENT,
        bordercolor=BORDER,
        lightcolor=ACCENT,
        darkcolor=ACCENT,
        thickness=10,
    )
    style.configure(
        "TCombobox",
        fieldbackground=INPUT_BG,
        background=INPUT_BG,
        foreground=TEXT,
        arrowcolor=ACCENT,
    )

    class WizardApp:
        def __init__(self) -> None:
            self.script_dir = Path(__file__).resolve().parent
            self.work_dir = Path.cwd()
            self.ui_queue: queue.Queue = queue.Queue()
            self.busy = False
            self.current_step = 0
            self.step_done = [False, False, False, False, False]

            self.orch = DualBootOrchestrator(
                work_dir=self.work_dir,
                log=self.enqueue_log,
                progress=self.enqueue_progress,
            )

            # Release asset state
            self.release_mode = tk.StringVar(value="local")  # "local" or "github"
            default_local = str(initial_local_path) if initial_local_path else ""
            self.local_path_var = tk.StringVar(value=default_local)
            self.assets = discover_local_assets(initial_local_path, script_dir=self.script_dir)
            if initial_installer_boot and initial_installer_boot.is_file():
                self.assets.installer_boot_img = initial_installer_boot
            self.latest_release_json: Optional[dict] = None

            # Backup & storage state
            self.skip_backup_var = tk.BooleanVar(value=False)
            self.skip_repart_var = tk.BooleanVar(value=False)
            self.include_esp_var = tk.BooleanVar(value=True)
            self.fedora_gib_var = tk.IntVar(value=64)
            self.confirm_repart_var = tk.StringVar(value="")

            # Account state
            self.user_var = tk.StringVar(value="user")
            self.pass_var = tk.StringVar(value="147147")
            self.root_pass_var = tk.StringVar(value="fedora")
            self.host_var = tk.StringVar(value="pipa-fedora")
            self.tz_var = tk.StringVar(value="UTC")
            self.autologin_var = tk.BooleanVar(value=False)
            self.wifi_ssid_var = tk.StringVar(value="")
            self.wifi_pass_var = tk.StringVar(value="")
            self.show_pass_var = tk.BooleanVar(value=False)

            self._build_layout()
            self._auto_check_initial_files()
            self._poll_queue()
            self.refresh_device_status()

        # --- Thread-safe UI helpers ---
        def enqueue_log(self, level: str, msg: str) -> None:
            self.ui_queue.put(("log", level, msg))

        def enqueue_progress(self, pct: float, msg: str) -> None:
            self.ui_queue.put(("progress", pct, msg))

        def enqueue_call(self, fn: Callable[[], None]) -> None:
            self.ui_queue.put(("call", fn))

        def _poll_queue(self) -> None:
            try:
                while True:
                    item = self.ui_queue.get_nowait()
                    kind = item[0]
                    if kind == "log":
                        self._append_log(item[1], item[2])
                    elif kind == "progress":
                        self.progress_bar["value"] = max(0.0, min(100.0, item[1]))
                        self.status_label.configure(text=item[2])
                    elif kind == "call":
                        item[1]()
            except queue.Empty:
                pass
            root.after(80, self._poll_queue)

        def run_bg(self, label: str, fn: Callable[[], None], on_done: Optional[Callable[[], None]] = None) -> None:
            if self.busy:
                messagebox.showinfo(APP_TITLE, "Another task is currently running. Please wait.")
                return
            self.busy = True
            self.enqueue_progress(2, label)

            def _worker() -> None:
                try:
                    fn()
                    if on_done:
                        self.enqueue_call(on_done)
                except Exception as e:
                    self.enqueue_log("ERR", str(e))
                    self.enqueue_progress(0, f"Error: {e}")
                    self.enqueue_call(lambda err=str(e): messagebox.showerror(APP_TITLE, err))
                finally:
                    def _clear() -> None:
                        self.busy = False
                    self.enqueue_call(_clear)

            threading.Thread(target=_worker, daemon=True).start()

        # --- Main Layout ---
        def _build_layout(self) -> None:
            main = tk.Frame(root, bg=BG)
            main.pack(fill="both", expand=True)

            # Sidebar
            sidebar = tk.Frame(main, bg=SIDEBAR_BG, width=240)
            sidebar.pack(side="left", fill="y")
            sidebar.pack_propagate(False)

            hdr = tk.Frame(sidebar, bg=SIDEBAR_BG, padx=18, pady=20)
            hdr.pack(fill="x")
            tk.Label(hdr, text="PIPA DUALBOOT", bg=SIDEBAR_BG, fg=ACCENT, font=(FONT_UI[0], 13, "bold")).pack(anchor="w")
            tk.Label(hdr, text="Xiaomi Pad 6 · Fedora 45", bg=SIDEBAR_BG, fg=MUTED, font=FONT_SMALL).pack(anchor="w", pady=(2, 0))

            tk.Frame(sidebar, bg=BORDER, height=1).pack(fill="x", padx=16)

            self.step_buttons: List[tk.Button] = []
            steps_meta = [
                ("1", "Device & Release"),
                ("2", "Safety Backup"),
                ("3", "Storage Split"),
                ("4", "Fedora Account"),
                ("5", "Flash & Boot"),
            ]
            nav_frame = tk.Frame(sidebar, bg=SIDEBAR_BG, padx=12, pady=14)
            nav_frame.pack(fill="x")
            for idx, (num, title) in enumerate(steps_meta):
                btn = tk.Button(
                    nav_frame,
                    text=f"  {num}   {title}",
                    anchor="w",
                    bg=SIDEBAR_BG,
                    fg=TEXT,
                    activebackground=INPUT_BG,
                    activeforeground=ACCENT,
                    relief="flat",
                    bd=0,
                    padx=10,
                    pady=10,
                    font=FONT_BOLD,
                    cursor="hand2",
                    command=lambda i=idx: self.show_step(i),
                )
                btn.pack(fill="x", pady=3)
                self.step_buttons.append(btn)

            # Sidebar bottom device status & quick recovery
            spacer = tk.Frame(sidebar, bg=SIDEBAR_BG)
            spacer.pack(fill="both", expand=True)

            dev_box = tk.Frame(sidebar, bg=CARD_BG, padx=14, pady=12, highlightbackground=BORDER, highlightthickness=1)
            dev_box.pack(fill="x", padx=14, pady=(0, 14))
            tk.Label(dev_box, text="TABLET STATUS", bg=CARD_BG, fg=MUTED, font=(FONT_UI[0], 8, "bold")).pack(anchor="w")
            self.dev_badge = tk.Label(dev_box, text="○ Checking...", bg=CARD_BG, fg=WARN, font=FONT_BOLD, wraplength=180, justify="left")
            self.dev_badge.pack(anchor="w", pady=(4, 8))

            tk.Button(
                dev_box, text="Refresh Device", bg=INPUT_BG, fg=TEXT, relief="flat", padx=8, pady=5,
                font=FONT_SMALL, cursor="hand2", command=self.refresh_device_status
            ).pack(fill="x", pady=(0, 6))
            tk.Button(
                dev_box, text="Restore Android (Slot A)", bg="#1E293B", fg=WARN, relief="flat", padx=8, pady=5,
                font=FONT_SMALL, cursor="hand2", command=self.on_restore_android
            ).pack(fill="x")

            # Right content area
            right = tk.Frame(main, bg=BG)
            right.pack(side="left", fill="both", expand=True)

            # Page stack container
            self.pages_container = tk.Frame(right, bg=BG, padx=24, pady=18)
            self.pages_container.pack(fill="both", expand=True)

            self.pages = [
                self._build_step1_device_release(),
                self._build_step2_backup(),
                self._build_step3_storage(),
                self._build_step4_account(),
                self._build_step5_flash(),
            ]

            # Progress bar + Navigation bar
            bottom = tk.Frame(right, bg=SIDEBAR_BG, padx=20, pady=10, highlightbackground=BORDER, highlightthickness=1)
            bottom.pack(fill="x", side="bottom")

            prog_row = tk.Frame(bottom, bg=SIDEBAR_BG)
            prog_row.pack(fill="x", pady=(0, 8))
            self.status_label = tk.Label(prog_row, text="Ready.", bg=SIDEBAR_BG, fg=MUTED, font=FONT_SMALL, anchor="w")
            self.status_label.pack(side="left", fill="x", expand=True)
            self.progress_bar = ttk.Progressbar(bottom, mode="determinate", style="Horizontal.TProgressbar")
            self.progress_bar.pack(fill="x", pady=(0, 8))

            nav_row = tk.Frame(bottom, bg=SIDEBAR_BG)
            nav_row.pack(fill="x")
            self.log_visible = tk.BooleanVar(value=True)
            ttk.Checkbutton(
                nav_row, text="Show Live Console", variable=self.log_visible, command=self._toggle_log
            ).pack(side="left")
            self.btn_back = ttk.Button(nav_row, text="← Back", style="Secondary.TButton", command=self.prev_step)
            self.btn_back.pack(side="right", padx=(8, 0))
            self.btn_next = ttk.Button(nav_row, text="Next →", style="Accent.TButton", command=self.next_step)
            self.btn_next.pack(side="right")

            # Collapsible log console
            self.log_frame = tk.Frame(right, bg=LOG_BG, height=130)
            self.log_frame.pack(fill="x", side="bottom", padx=20, pady=(0, 6))
            self.log_frame.pack_propagate(False)
            self.log_text = tk.Text(
                self.log_frame, bg=LOG_BG, fg=TEXT, font=FONT_MONO, relief="flat",
                wrap="word", state="disabled", padx=10, pady=6
            )
            self.log_text.pack(fill="both", expand=True)
            self.log_text.tag_configure("INFO", foreground="#CBD5E1")
            self.log_text.tag_configure("OK", foreground=SUCCESS)
            self.log_text.tag_configure("WARN", foreground=WARN)
            self.log_text.tag_configure("ERR", foreground=DANGER)

            self.show_step(0)

        def _toggle_log(self) -> None:
            if self.log_visible.get():
                self.log_frame.pack(fill="x", side="bottom", padx=20, pady=(0, 6))
            else:
                self.log_frame.pack_forget()

        def _append_log(self, level: str, msg: str) -> None:
            ts = datetime.datetime.now().strftime("%H:%M:%S")
            self.log_text.configure(state="normal")
            self.log_text.insert("end", f"[{ts}] [{level}] {msg}\n", level if level in ("INFO", "OK", "WARN", "ERR") else "INFO")
            self.log_text.see("end")
            self.log_text.configure(state="disabled")

        def _make_card(self, parent: tk.Widget, title: str, subtitle: str = "") -> tk.Frame:
            card = tk.Frame(parent, bg=CARD_BG, padx=18, pady=14, highlightbackground=BORDER, highlightthickness=1)
            card.pack(fill="x", pady=(0, 12))
            tk.Label(card, text=title, bg=CARD_BG, fg=TEXT, font=FONT_H2).pack(anchor="w")
            if subtitle:
                tk.Label(card, text=subtitle, bg=CARD_BG, fg=MUTED, font=FONT_SMALL, wraplength=680, justify="left").pack(anchor="w", pady=(2, 8))
            return card

        # --- Step 1: Device & Release Source ---
        def _build_step1_device_release(self) -> tk.Frame:
            page = tk.Frame(self.pages_container, bg=BG)
            tk.Label(page, text="Step 1 · Release Files & Device Check", bg=BG, fg=TEXT, font=FONT_H1).pack(anchor="w", pady=(0, 10))

            # Release source card
            card = self._make_card(
                page,
                "Fedora 45 GNOME Release Source",
                "Already downloaded the release from GitHub? Pick your local folder or .zip file below — or let the wizard download the latest release automatically.",
            )

            mode_row = tk.Frame(card, bg=CARD_BG)
            mode_row.pack(fill="x", pady=(4, 8))
            ttk.Radiobutton(
                mode_row, text="Use Already-Downloaded Local Release (Zip / Folder)",
                variable=self.release_mode, value="local", command=self._update_release_mode_ui
            ).pack(side="left", padx=(0, 18))
            ttk.Radiobutton(
                mode_row, text="Auto-Download Latest Release from GitHub",
                variable=self.release_mode, value="github", command=self._update_release_mode_ui
            ).pack(side="left")

            # Local path picker sub-frame
            self.local_frame = tk.Frame(card, bg=CARD_BG)
            self.local_frame.pack(fill="x", pady=(4, 6))
            path_entry = tk.Entry(
                self.local_frame, textvariable=self.local_path_var, bg=INPUT_BG, fg=TEXT,
                insertbackground=ACCENT, relief="flat", font=FONT_UI
            )
            path_entry.pack(side="left", fill="x", expand=True, ipady=6, padx=(0, 8))
            ttk.Button(self.local_frame, text="Browse Zip...", style="Secondary.TButton", command=self.on_browse_zip).pack(side="left", padx=(0, 6))
            ttk.Button(self.local_frame, text="Browse Folder...", style="Secondary.TButton", command=self.on_browse_folder).pack(side="left")

            # GitHub download sub-frame
            self.github_frame = tk.Frame(card, bg=CARD_BG)
            self.gh_info_lbl = tk.Label(
                self.github_frame, text=f"Repository: {GITHUB_REPO} (latest release)",
                bg=CARD_BG, fg=MUTED, font=FONT_SMALL
            )
            self.gh_info_lbl.pack(side="left", fill="x", expand=True)
            ttk.Button(self.github_frame, text="Download Latest Release", style="Accent.TButton", command=self.on_download_release).pack(side="right")

            # Detected assets checklist
            self.assets_summary_lbl = tk.Label(card, text="", bg=CARD_BG, fg=TEXT, font=FONT_MONO, justify="left", anchor="w")
            self.assets_summary_lbl.pack(fill="x", pady=(8, 0))

            # Platform tools card
            tcard = self._make_card(
                page,
                "Android Platform Tools (adb & fastboot)",
                "Needed to safely verify product=pipa, boot the RAM-only installer image, and flash Slot B.",
            )
            trow = tk.Frame(tcard, bg=CARD_BG)
            trow.pack(fill="x", pady=(4, 0))
            self.tools_lbl = tk.Label(trow, text="Checking adb & fastboot...", bg=CARD_BG, fg=MUTED, font=FONT_SMALL)
            self.tools_lbl.pack(side="left", fill="x", expand=True)
            ttk.Button(trow, text="Auto-Install Platform Tools", style="Secondary.TButton", command=self.on_install_tools).pack(side="right")

            self._update_release_mode_ui()
            return page

        def _update_release_mode_ui(self) -> None:
            if self.release_mode.get() == "local":
                self.github_frame.pack_forget()
                self.local_frame.pack(fill="x", pady=(4, 6), before=self.assets_summary_lbl)
            else:
                self.local_frame.pack_forget()
                self.github_frame.pack(fill="x", pady=(4, 6), before=self.assets_summary_lbl)
            self._refresh_assets_summary()

        def _auto_check_initial_files(self) -> None:
            if not self.local_path_var.get():
                # Look next to script or in user's Downloads folder for convenience
                for cand_dir in (self.script_dir, self.work_dir / "downloads", Path.home() / "Downloads"):
                    found = discover_local_assets(cand_dir, script_dir=self.script_dir)
                    if found.fedora_archive or (found.boot_img and found.root_img):
                        self.assets = found
                        self.local_path_var.set(str(found.fedora_archive or cand_dir))
                        break
            self._refresh_assets_summary()
            adb, fb = self.orch.tools.refresh_tools()
            if adb and fb:
                self.tools_lbl.configure(text=f"✓ Found adb & fastboot ({fb})", fg=SUCCESS)
            else:
                self.tools_lbl.configure(text="⚠ Not in PATH yet — click 'Auto-Install Platform Tools' (official Google zip).", fg=WARN)

        def _refresh_assets_summary(self) -> None:
            p_str = self.local_path_var.get().strip()
            sel = Path(p_str) if p_str else None
            if sel and sel.exists():
                self.assets = discover_local_assets(sel, script_dir=self.script_dir)
            else:
                # Still keep script_dir installer boot if present
                self.assets = discover_local_assets(None, script_dir=self.script_dir)

            def _fmt(label: str, p: Optional[Path]) -> str:
                if p and p.is_file():
                    mb = p.stat().st_size / (1024 ** 2)
                    return f"  [✓] {label:<24} {p.name} ({mb:.1f} MiB)"
                return f"  [ ] {label:<24} Not selected yet"

            lines = [
                _fmt("Fedora 45 Archive:", self.assets.fedora_archive),
                _fmt("Unpacked boot/root:", self.assets.root_img if (self.assets.boot_img and self.assets.root_img) else None),
                _fmt("Zero-TWRP Installer:", self.assets.installer_boot_img),
                _fmt("DualBoot Android APK:", self.assets.dualboot_apk),
            ]
            self.assets_summary_lbl.configure(text="\n".join(lines))
            has_fedora = bool(self.assets.fedora_archive or (self.assets.boot_img and self.assets.root_img))
            self.step_done[0] = has_fedora
            self._refresh_sidebar()

        def on_browse_zip(self) -> None:
            f = filedialog.askopenfilename(
                title="Select Downloaded Fedora 45 GNOME Release Archive",
                filetypes=[("Fedora Release Archives", "*.zip *.tar.zst"), ("All Files", "*.*")],
            )
            if f:
                self.release_mode.set("local")
                self.local_path_var.set(f)
                self._update_release_mode_ui()
                self.enqueue_log("OK", f"Selected local release file: {f}")

        def on_browse_folder(self) -> None:
            d = filedialog.askdirectory(title="Select Folder Containing Downloaded Release Files")
            if d:
                self.release_mode.set("local")
                self.local_path_var.set(d)
                self._update_release_mode_ui()
                self.enqueue_log("OK", f"Selected local release folder: {d}")

        def on_install_tools(self) -> None:
            def _task() -> None:
                adb, fb = self.orch.tools.ensure_platform_tools(
                    progress_cb=lambda d, t: self.enqueue_progress((d / t * 100) if t else 50, "Downloading Platform Tools...")
                )
                self.enqueue_call(lambda: self.tools_lbl.configure(text=f"✓ Ready: {fb}", fg=SUCCESS))
                self.enqueue_progress(100, "Android Platform Tools installed.")

            self.run_bg("Installing Google Android Platform Tools...", _task, on_done=self.refresh_device_status)

        def on_download_release(self) -> None:
            def _task() -> None:
                self.enqueue_log("INFO", f"Querying latest release on {GITHUB_REPO}...")
                rel = fetch_latest_release_info()
                tag = rel.get("tag_name", "latest")
                self.enqueue_log("OK", f"Latest release: {tag}")
                dl_dir = self.work_dir / "downloads" / tag
                dl_dir.mkdir(parents=True, exist_ok=True)

                wanted = []
                for asset in rel.get("assets", []):
                    name = asset["name"]
                    if (
                        (name.startswith("pipa-fedora-45-gnome-") and (name.endswith(".zip") or name.endswith(".tar.zst")))
                        or name == "pipa-installer-boot.img"
                        or name == "PipaDualBootSwitcher.apk"
                    ):
                        wanted.append((name, asset["browser_download_url"], asset.get("size", 0)))

                if not wanted:
                    raise RuntimeError(f"No matching Fedora release assets found in release '{tag}'.")

                for idx, (name, url, sz) in enumerate(wanted):
                    dest = dl_dir / name
                    if dest.is_file() and sz and dest.stat().st_size == sz:
                        self.enqueue_log("OK", f"Already downloaded: {name}")
                        continue
                    self.enqueue_log("INFO", f"Downloading {name} ({sz / (1024**2):.1f} MiB)...")

                    def _cb(done: int, total: int, n=name) -> None:
                        pct = (done / total * 100) if total else 0
                        self.enqueue_progress(pct, f"Downloading {n}: {done / (1024**2):.1f} / {total / (1024**2):.1f} MiB")

                    download_file(url, dest, progress_cb=_cb)
                    self.enqueue_log("OK", f"Downloaded {name}")

                def _apply() -> None:
                    self.local_path_var.set(str(dl_dir))
                    self.release_mode.set("local")
                    self._update_release_mode_ui()
                    self.gh_info_lbl.configure(text=f"Downloaded {tag} -> {dl_dir}", fg=SUCCESS)

                self.enqueue_call(_apply)
                self.enqueue_progress(100, f"Release {tag} ready!")

            self.run_bg("Fetching latest GitHub Release...", _task)

        # --- Step 2: Safety Backup & Hardware Probe ---
        def _build_step2_backup(self) -> tk.Frame:
            page = tk.Frame(self.pages_container, bg=BG)
            tk.Label(page, text="Step 2 · Probe Tablet & Mandatory Safety Backup", bg=BG, fg=TEXT, font=FONT_H1).pack(anchor="w", pady=(0, 10))

            c1 = self._make_card(
                page,
                "1. Boot Zero-TWRP Installer & Inspect UFS Disk (Read-Only)",
                "Boots pipa-installer-boot.img into RAM only (never touches flash), verifies product=pipa, and reads your exact UFS partition layout.",
            )
            row1 = tk.Frame(c1, bg=CARD_BG)
            row1.pack(fill="x", pady=(4, 6))
            ttk.Button(row1, text="Connect & Probe Tablet", style="Accent.TButton", command=self.on_probe_tablet).pack(side="left")
            self.probe_summary_lbl = tk.Label(c1, text="Not probed yet.", bg=CARD_BG, fg=MUTED, font=FONT_MONO, justify="left")
            self.probe_summary_lbl.pack(anchor="w", pady=(8, 0))

            c2 = self._make_card(
                page,
                "2. Mandatory PC Backup (GPT Table + Android boot_a + dtbo_a)",
                "Saves SHA-256 verified copies to ./pipa-backups/<timestamp>/ on your PC before any change can occur.",
            )
            row2 = tk.Frame(c2, bg=CARD_BG)
            row2.pack(fill="x", pady=(4, 6))
            ttk.Button(row2, text="Run Verified Backup to PC", style="Accent.TButton", command=self.on_run_backup).pack(side="left", padx=(0, 10))
            ttk.Checkbutton(
                row2, text="Skip backup (I already saved a verified backup)", variable=self.skip_backup_var,
                command=self._update_backup_state
            ).pack(side="left")
            self.backup_status_lbl = tk.Label(c2, text="No backup created in this session yet.", bg=CARD_BG, fg=WARN, font=FONT_SMALL)
            self.backup_status_lbl.pack(anchor="w", pady=(6, 0))
            return page

        def _update_backup_state(self) -> None:
            self.step_done[1] = bool(self.orch.backup_dir or self.skip_backup_var.get())
            self._refresh_sidebar()

        def on_probe_tablet(self) -> None:
            def _task() -> None:
                port, info = self.orch.connect_or_boot_agent(self.assets.installer_boot_img)
                ud = info.userdata_part
                ud_txt = f"#{ud.number} ({ud.size_gib:.1f} GiB)" if ud else "NOT FOUND"
                lx_txt = f"FOUND ({info.linux_dev})" if info.has_linux else "Not created yet (first-time dual-boot)"
                summary = (
                    f"USB Serial : {port}  |  GPT Verify: {info.sgdisk_verify}\n"
                    f"UFS Disk   : {info.disk} ({info.disk_gib:.2f} GiB, {info.sector_bytes}B sectors, {len(info.partitions)} partitions)\n"
                    f"userdata   : {ud_txt}\n"
                    f"linux      : {lx_txt}"
                )

                def _ui() -> None:
                    self.probe_summary_lbl.configure(text=summary, fg=SUCCESS)
                    self.dev_badge.configure(text=f"● Installer Agent ({port})", fg=SUCCESS)
                    self._refresh_storage_step_from_probe()

                self.enqueue_call(_ui)

            self.run_bg("Connecting to Zero-TWRP installer agent...", _task)

        def on_run_backup(self) -> None:
            def _task() -> None:
                if not self.orch.agent_port:
                    self.orch.connect_or_boot_agent(self.assets.installer_boot_img)
                bdir = self.orch.run_mandatory_backup()

                def _ui() -> None:
                    self.backup_status_lbl.configure(text=f"✓ SHA-256 verified backup saved to: {bdir}", fg=SUCCESS)
                    self._update_backup_state()

                self.enqueue_call(_ui)

            self.run_bg("Backing up gpt_sda, dtbo_a, and boot_a...", _task)

        # --- Step 3: Visual Storage Split ---
        def _build_step3_storage(self) -> tk.Frame:
            page = tk.Frame(self.pages_container, bg=BG)
            tk.Label(page, text="Step 3 · Storage Allocation (Android vs Fedora)", bg=BG, fg=TEXT, font=FONT_H1).pack(anchor="w", pady=(0, 10))

            self.existing_linux_banner = tk.Frame(page, bg="#064E3B", padx=16, pady=12, highlightbackground=SUCCESS, highlightthickness=1)
            tk.Label(
                self.existing_linux_banner,
                text="✓ Existing 'linux' partition detected! You can skip repartitioning and keep 100% of your Android data.",
                bg="#064E3B", fg="#ECFDF5", font=FONT_BOLD, wraplength=680, justify="left"
            ).pack(anchor="w")

            card = self._make_card(
                page,
                "Choose Android / Fedora Storage Split",
                "Uses exact 4096-byte UFS LBA arithmetic (1 MiB aligned, never overlaps partition 33 rescue).",
            )

            ttk.Checkbutton(
                card, text="Skip Repartitioning (keep existing Android data & existing 'linux' partition)",
                variable=self.skip_repart_var, command=self._refresh_storage_bar
            ).pack(anchor="w", pady=(2, 8))

            # Visual storage bar canvas
            self.bar_canvas = tk.Canvas(card, height=44, bg=INPUT_BG, highlightthickness=1, highlightbackground=BORDER)
            self.bar_canvas.pack(fill="x", pady=(4, 8))
            self.bar_canvas.bind("<Configure>", lambda _e: self._refresh_storage_bar())

            slider_row = tk.Frame(card, bg=CARD_BG)
            slider_row.pack(fill="x", pady=(2, 6))
            tk.Label(slider_row, text="Fedora Linux Size (GiB):", bg=CARD_BG, fg=TEXT, font=FONT_BOLD).pack(side="left")
            self.fed_slider = tk.Scale(
                slider_row, from_=MIN_FEDORA_GIB, to=180, orient="horizontal",
                variable=self.fedora_gib_var, bg=CARD_BG, fg=ACCENT, troughcolor=INPUT_BG,
                highlightthickness=0, command=lambda _v: self._refresh_storage_bar()
            )
            self.fed_slider.pack(side="left", fill="x", expand=True, padx=12)

            preset_row = tk.Frame(card, bg=CARD_BG)
            preset_row.pack(fill="x", pady=(2, 8))
            for val in (48, 64, 96, 128):
                ttk.Button(
                    preset_row, text=f"{val} GiB", style="Secondary.TButton",
                    command=lambda v=val: self._set_fedora_preset(v)
                ).pack(side="left", padx=(0, 6))
            ttk.Checkbutton(
                preset_row, text="Include 128 MiB FAT32 ESP (recommended for U-Boot)",
                variable=self.include_esp_var, command=self._refresh_storage_bar
            ).pack(side="right")

            self.plan_details_lbl = tk.Label(card, text="Probe tablet in Step 2 to calculate exact sectors.", bg=CARD_BG, fg=MUTED, font=FONT_MONO, justify="left")
            self.plan_details_lbl.pack(anchor="w", pady=(4, 0))

            # Confirmation box for destructive first-time repartition
            wcard = tk.Frame(page, bg="#2A1215", padx=16, pady=12, highlightbackground=DANGER, highlightthickness=1)
            wcard.pack(fill="x")
            tk.Label(
                wcard,
                text="⚠ FIRST-TIME REPARTITION WIPES ANDROID USERDATA ONCE — Back up personal files first!",
                bg="#2A1215", fg="#FCA5A5", font=FONT_BOLD
            ).pack(anchor="w")
            crow = tk.Frame(wcard, bg="#2A1215")
            crow.pack(fill="x", pady=(8, 0))
            tk.Label(crow, text="Type REPARTITION to confirm:", bg="#2A1215", fg=TEXT, font=FONT_SMALL).pack(side="left")
            tk.Entry(
                crow, textvariable=self.confirm_repart_var, bg=INPUT_BG, fg=TEXT,
                insertbackground=DANGER, relief="flat", width=18, font=FONT_BOLD
            ).pack(side="left", padx=10, ipady=4)
            ttk.Button(crow, text="Execute Repartition Now", style="Danger.TButton", command=self.on_execute_repartition).pack(side="left")
            return page

        def _set_fedora_preset(self, gib: int) -> None:
            hi = int(self.fed_slider.cget("to"))
            self.fedora_gib_var.set(min(gib, hi))
            self._refresh_storage_bar()

        def _refresh_storage_step_from_probe(self) -> None:
            info = self.orch.probe_info
            if not info:
                return
            if info.has_linux:
                self.existing_linux_banner.pack(fill="x", pady=(0, 10), before=self.pages[2].winfo_children()[1])
                self.skip_repart_var.set(True)
                self.step_done[2] = True
            else:
                self.existing_linux_banner.pack_forget()
                max_f = max_fedora_gib_for_probe(info, self.include_esp_var.get())
                self.fed_slider.configure(to=max_f)
                if self.fedora_gib_var.get() > max_f:
                    self.fedora_gib_var.set(max(MIN_FEDORA_GIB, max_f // 2))
            self._refresh_storage_bar()

        def _refresh_storage_bar(self) -> None:
            c = self.bar_canvas
            c.delete("all")
            w = max(300, c.winfo_width())
            h = 44

            info = self.orch.probe_info
            if self.skip_repart_var.get():
                c.create_rectangle(0, 0, w, h, fill="#065F46", outline="")
                c.create_text(w // 2, h // 2, text="Repartition Skipped — Existing Partitions Kept Intact", fill=TEXT, font=FONT_BOLD)
                self.plan_details_lbl.configure(text="Safe mode: Android userdata will NOT be modified.", fg=SUCCESS)
                self.step_done[2] = True
                self._refresh_sidebar()
                return

            if not info:
                # Preview on virtual 236 GiB disk until probed
                total_g = 216.0
                fed_g = float(self.fedora_gib_var.get())
                and_g = max(24.0, total_g - fed_g)
                self._draw_bar_segments(c, w, h, and_g, 0.125 if self.include_esp_var.get() else 0.0, fed_g)
                self.plan_details_lbl.configure(text="Preview (probe tablet in Step 2 for exact LBA sectors).", fg=MUTED)
                return

            if info.has_linux:
                self.plan_details_lbl.configure(text="linux partition already exists. Check 'Skip Repartitioning' above.", fg=SUCCESS)
                return

            try:
                plan = compute_repartition_plan(info, self.fedora_gib_var.get(), self.include_esp_var.get())
                self._draw_bar_segments(c, w, h, plan.android_gib, plan.esp_mib / 1024.0, plan.fedora_gib)
                esp_line = f"  esp      #{plan.esp_num}: LBA {plan.esp_start_lba}..{plan.esp_end_lba} ({plan.esp_mib} MiB FAT32)\n" if plan.include_esp else ""
                self.plan_details_lbl.configure(
                    text=(
                        f"  userdata #{plan.userdata_num}: LBA {plan.userdata_start_lba}..{plan.userdata_end_lba} ({plan.android_gib:.2f} GiB Android)\n"
                        f"{esp_line}"
                        f"  linux    #{plan.linux_num}: LBA {plan.linux_start_lba}..{plan.linux_end_lba} ({plan.fedora_gib:.2f} GiB Fedora)"
                    ),
                    fg=TEXT,
                )
            except Exception as e:
                self.plan_details_lbl.configure(text=f"⚠ {e}", fg=WARN)

        def _draw_bar_segments(self, c: tk.Canvas, w: int, h: int, and_g: float, esp_g: float, fed_g: float) -> None:
            tot = max(1.0, and_g + esp_g + fed_g)
            w_and = int(w * (and_g / tot))
            w_esp = max(6, int(w * (esp_g / tot))) if esp_g > 0 else 0
            c.create_rectangle(0, 0, w_and, h, fill=INDIGO, outline="")
            c.create_text(w_and // 2, h // 2, text=f"Android · {and_g:.1f} GiB", fill=TEXT, font=FONT_BOLD)
            x = w_and
            if w_esp:
                c.create_rectangle(x, 0, x + w_esp, h, fill=WARN, outline="")
                x += w_esp
            c.create_rectangle(x, 0, w, h, fill=ACCENT, outline="")
            c.create_text(x + (w - x) // 2, h // 2, text=f"Fedora · {fed_g:.1f} GiB", fill="#06121F", font=FONT_BOLD)

        def on_execute_repartition(self) -> None:
            if self.skip_repart_var.get():
                messagebox.showinfo(APP_TITLE, "Skip Repartitioning is checked. Proceed to Step 4.")
                return
            if not self.orch.backup_dir and not self.skip_backup_var.get():
                messagebox.showwarning(APP_TITLE, "Please complete the Mandatory Backup in Step 2 first!")
                return
            if self.confirm_repart_var.get().strip() != "REPARTITION":
                messagebox.showwarning(APP_TITLE, "Type REPARTITION in uppercase to confirm wiping userdata.")
                return
            if not self.orch.probe_info or not self.orch.agent_port:
                messagebox.showwarning(APP_TITLE, "Probe the tablet in Step 2 first.")
                return

            plan = compute_repartition_plan(self.orch.probe_info, self.fedora_gib_var.get(), self.include_esp_var.get())

            def _task() -> None:
                assert self.orch.agent_port
                with PipaAgentClient(self.orch.agent_port, self.enqueue_log) as cli:
                    res = cli.repartition(plan.requested_fedora_gib, plan.include_esp, "PIPA_WIPE_USERDATA")
                    self.enqueue_log("OK", f"Tablet repartition succeeded: {res}")
                    self.orch.probe_info = cli.probe()
                self.enqueue_progress(100, "Repartition complete! Reboot Android once to format smaller userdata, then proceed.")
                self.enqueue_call(lambda: (
                    setattr(self, "step_done", [self.step_done[0], self.step_done[1], True, self.step_done[3], self.step_done[4]]),
                    self._refresh_sidebar(),
                    messagebox.showinfo(
                        APP_TITLE,
                        "Repartition complete!\n\nNext: Click 'Restore Android (Slot A)' once so Android formats the smaller userdata partition cleanly, then return to Fastboot (or stay connected) and continue to Step 4 & 5."
                    ),
                ))

            self.run_bg("Repartitioning /dev/sda with sgdisk...", _task)

        # --- Step 4: Fedora Account & Wi-Fi ---
        def _build_step4_account(self) -> tk.Frame:
            page = tk.Frame(self.pages_container, bg=BG)
            tk.Label(page, text="Step 4 · Fedora 45 Account & Wi-Fi Setup", bg=BG, fg=TEXT, font=FONT_H1).pack(anchor="w", pady=(0, 10))

            card = self._make_card(
                page,
                "First-Boot Provisioning (/etc/pipa-firstboot.env)",
                "Automatically applied on your very first Fedora boot (user rename, password, hostname, timezone, GNOME auto-login, Wi-Fi, and automatic ext4 resize2fs), then securely deleted.",
            )

            grid = tk.Frame(card, bg=CARD_BG)
            grid.pack(fill="x", pady=(6, 0))
            grid.columnconfigure(1, weight=1)
            grid.columnconfigure(3, weight=1)

            def _field(r: int, c: int, label: str, var: tk.StringVar, secret: bool = False) -> tk.Entry:
                tk.Label(grid, text=label, bg=CARD_BG, fg=MUTED, font=FONT_SMALL).grid(row=r, column=c, sticky="w", padx=(0, 8), pady=6)
                ent = tk.Entry(
                    grid, textvariable=var, bg=INPUT_BG, fg=TEXT, insertbackground=ACCENT,
                    relief="flat", font=FONT_UI, show="•" if secret else ""
                )
                ent.grid(row=r, column=c + 1, sticky="ew", padx=(0, 16), pady=6, ipady=5)
                return ent

            _field(0, 0, "Username", self.user_var)
            _field(0, 2, "Hostname", self.host_var)
            self.e_pass = _field(1, 0, "User Password", self.pass_var, secret=True)
            self.e_rpass = _field(1, 2, "Root Password", self.root_pass_var, secret=True)

            tk.Label(grid, text="Timezone", bg=CARD_BG, fg=MUTED, font=FONT_SMALL).grid(row=2, column=0, sticky="w", padx=(0, 8), pady=6)
            tz_cb = ttk.Combobox(grid, textvariable=self.tz_var, values=COMMON_TIMEZONES)
            tz_cb.grid(row=2, column=1, sticky="ew", padx=(0, 16), pady=6)

            ttk.Checkbutton(grid, text="Enable GNOME Auto-Login", variable=self.autologin_var).grid(row=2, column=2, columnspan=2, sticky="w", pady=6)

            _field(3, 0, "Wi-Fi SSID (optional)", self.wifi_ssid_var)
            self.e_wpass = _field(3, 2, "Wi-Fi Password", self.wifi_pass_var, secret=True)

            ttk.Checkbutton(
                card, text="Show passwords", variable=self.show_pass_var, command=self._toggle_passwords
            ).pack(anchor="w", pady=(8, 0))
            return page

        def _toggle_passwords(self) -> None:
            ch = "" if self.show_pass_var.get() else "•"
            for e in (self.e_pass, self.e_rpass, self.e_wpass):
                e.configure(show=ch)

        # --- Step 5: Flash & Boot ---
        def _build_step5_flash(self) -> tk.Frame:
            page = tk.Frame(self.pages_container, bg=BG)
            tk.Label(page, text="Step 5 · Flash Fedora 45 GNOME & Boot", bg=BG, fg=TEXT, font=FONT_H1).pack(anchor="w", pady=(0, 10))

            card = self._make_card(
                page,
                "Automated Flash & First-Boot Provisioning",
                "Extracts boot.img + root.img, flashes Slot B (boot_b, linux, erases dtbo_b), injects your Fedora account & Wi-Fi, activates Slot B, and boots Fedora 45 GNOME.",
            )
            self.flash_summary_lbl = tk.Label(card, text="", bg=CARD_BG, fg=TEXT, font=FONT_MONO, justify="left")
            self.flash_summary_lbl.pack(anchor="w", pady=(4, 12))

            btn_row = tk.Frame(card, bg=CARD_BG)
            btn_row.pack(fill="x")
            ttk.Button(btn_row, text="Dry-Run Preview (Safe)", style="Secondary.TButton", command=lambda: self.on_flash(dry_run=True)).pack(side="left", padx=(0, 10))
            ttk.Button(btn_row, text="Flash & Boot Fedora 45 GNOME", style="Accent.TButton", command=lambda: self.on_flash(dry_run=False)).pack(side="left")

            apk_card = self._make_card(
                page,
                "Optional: Install Pipa DualBoot Switcher APK on Android",
                "When your tablet is booted in Android with USB Debugging enabled, click below to install PipaDualBootSwitcher.apk for 1-tap switching between Android & Fedora.",
            )
            ttk.Button(apk_card, text="Install PipaDualBootSwitcher.apk via ADB", style="Secondary.TButton", command=self.on_install_apk).pack(anchor="w", pady=(4, 0))
            return page

        def _refresh_flash_summary(self) -> None:
            src = self.assets.fedora_archive or self.assets.root_img or "NOT SELECTED"
            inst = self.assets.installer_boot_img.name if self.assets.installer_boot_img else "Not found (skip first-boot config)"
            txt = (
                f"  Fedora Image : {src}\n"
                f"  Installer    : {inst}\n"
                f"  Account      : {self.user_var.get()}@{self.host_var.get()} (TZ: {self.tz_var.get()}, AutoLogin: {'Yes' if self.autologin_var.get() else 'No'})\n"
                f"  Wi-Fi        : {self.wifi_ssid_var.get() or '(configure on tablet)'}\n"
                f"  Target Slot  : Slot B (boot_b + linux + erase dtbo_b) — Android Slot A stays intact"
            )
            self.flash_summary_lbl.configure(text=txt)

        def on_flash(self, dry_run: bool) -> None:
            cfg = FirstBootConfig(
                username=self.user_var.get().strip(),
                password=self.pass_var.get(),
                root_password=self.root_pass_var.get(),
                hostname=self.host_var.get().strip(),
                timezone=self.tz_var.get().strip() or "UTC",
                autologin=self.autologin_var.get(),
                wifi_ssid=self.wifi_ssid_var.get().strip(),
                wifi_pass=self.wifi_pass_var.get(),
            )
            try:
                build_firstboot_env(cfg)
            except Exception as e:
                messagebox.showerror(APP_TITLE, str(e))
                return

            if not dry_run:
                if not (self.assets.fedora_archive or (self.assets.boot_img and self.assets.root_img)):
                    messagebox.showerror(APP_TITLE, "Select or download the Fedora 45 release in Step 1 first.")
                    return
                if not messagebox.askyesno(
                    APP_TITLE,
                    "Flash Fedora 45 GNOME to Slot B (boot_b + linux + erase dtbo_b) and reboot into Fedora?\n\nYour Android Slot A (boot_a + dtbo_a) will NOT be touched."
                ):
                    return

            def _task() -> None:
                self.orch.flash_and_provision(self.assets, cfg, dry_run=dry_run)
                if not dry_run:
                    self.step_done[4] = True
                    self.enqueue_call(self._refresh_sidebar)

            self.run_bg("Running dry-run preview..." if dry_run else "Flashing Fedora 45 GNOME to Slot B...", _task)

        def on_install_apk(self) -> None:
            if not self.assets.dualboot_apk or not self.assets.dualboot_apk.is_file():
                f = filedialog.askopenfilename(title="Select PipaDualBootSwitcher.apk", filetypes=[("APK", "*.apk")])
                if not f:
                    return
                self.assets.dualboot_apk = Path(f)

            def _task() -> None:
                self.orch.tools.ensure_platform_tools()
                if not self.orch.tools.adb_devices():
                    raise RuntimeError("No Android device detected via ADB. Boot Android with USB Debugging enabled.")
                assert self.assets.dualboot_apk
                self.orch.tools.adb_install_apk(self.assets.dualboot_apk)
                self.enqueue_progress(100, "PipaDualBootSwitcher.apk installed!")

            self.run_bg("Installing PipaDualBootSwitcher.apk...", _task)

        def on_restore_android(self) -> None:
            if not messagebox.askyesno(APP_TITLE, "Switch active slot back to Slot A (Android / HyperOS) and reboot?"):
                return
            self.run_bg("Switching back to Android Slot A...", self.orch.restore_android_slot_a)

        # --- Navigation & Device Polling ---
        def show_step(self, idx: int) -> None:
            self.current_step = max(0, min(len(self.pages) - 1, idx))
            for i, p in enumerate(self.pages):
                if i == self.current_step:
                    p.pack(fill="both", expand=True)
                else:
                    p.pack_forget()
            if self.current_step == 2:
                self._refresh_storage_bar()
            elif self.current_step == 4:
                self._refresh_flash_summary()
            self.btn_back.configure(state="disabled" if self.current_step == 0 else "normal")
            self.btn_next.configure(text="Finish" if self.current_step == len(self.pages) - 1 else "Next →")
            self._refresh_sidebar()

        def _refresh_sidebar(self) -> None:
            titles = ["Device & Release", "Safety Backup", "Storage Split", "Fedora Account", "Flash & Boot"]
            for i, btn in enumerate(self.step_buttons):
                mark = "✓" if self.step_done[i] else str(i + 1)
                btn.configure(
                    text=f"  {mark}   {titles[i]}",
                    bg=INPUT_BG if i == self.current_step else SIDEBAR_BG,
                    fg=ACCENT if i == self.current_step else (SUCCESS if self.step_done[i] else TEXT),
                )

        def prev_step(self) -> None:
            self.show_step(self.current_step - 1)

        def next_step(self) -> None:
            if self.current_step == len(self.pages) - 1:
                root.destroy()
            else:
                self.show_step(self.current_step + 1)

        def refresh_device_status(self) -> None:
            def _scan() -> None:
                self.orch.tools.refresh_tools()
                fb = self.orch.tools.fastboot_devices()
                adb = self.orch.tools.adb_devices()
                ports = discover_serial_ports()
                if fb:
                    txt, col = f"● Fastboot ({fb[0]})", ACCENT
                elif adb:
                    txt, col = f"● Android ADB ({adb[0]})", SUCCESS
                elif ports:
                    txt, col = f"● USB Serial ({ports[0]})", ACCENT
                else:
                    txt, col = "○ No tablet detected", WARN
                self.enqueue_call(lambda: self.dev_badge.configure(text=txt, fg=col))

            threading.Thread(target=_scan, daemon=True).start()

    WizardApp()
    root.mainloop()
    return 0


# ============================================================================
# CLI Entry Point (Headless / Automation / Safe Hardware Testing)
# ============================================================================

def console_log(level: str, msg: str) -> None:
    ts = datetime.datetime.now().strftime("%H:%M:%S")
    print(f"[{ts}] [{level}] {msg}", flush=True)


def run_cli(args: argparse.Namespace) -> int:
    script_dir = Path(__file__).resolve().parent
    work_dir = Path.cwd()
    orch = DualBootOrchestrator(
        work_dir=work_dir,
        log=console_log,
        progress=lambda pct, msg: print(f"  [{pct:5.1f}%] {msg}", flush=True),
    )

    local_path = Path(args.local_path) if args.local_path else None
    assets = discover_local_assets(local_path, script_dir=script_dir)
    if args.installer_boot:
        assets.installer_boot_img = Path(args.installer_boot)

    if args.restore_android:
        orch.restore_android_slot_a()
        return 0

    if args.probe_only or args.backup_only:
        port, info = orch.connect_or_boot_agent(assets.installer_boot_img, preferred_port=args.port)
        print("\n=== PIPA TABLET PROBE REPORT ===")
        print(f"Port         : {port}")
        print(f"Disk         : {info.disk} ({info.disk_gib:.2f} GiB, {info.sector_bytes}B sectors)")
        print(f"GPT Verify   : {info.sgdisk_verify}")
        print(f"boot_a       : {info.boot_a_dev}")
        print(f"dtbo_a       : {info.dtbo_a_dev}")
        print(f"userdata     : {info.userdata_dev}")
        print(f"linux        : {info.linux_dev or '(not created yet)'}")
        print(f"Partitions   : {len(info.partitions)} total on /dev/sda")
        ud = info.userdata_part
        if ud:
            print(f"  -> #{ud.number} {ud.name}: start_512={ud.start_512}, size={ud.size_gib:.2f} GiB")

        if args.dry_run and not info.has_linux:
            plan = compute_repartition_plan(info, args.fedora_gb, include_esp=not args.no_esp)
            print("\n=== DRY-RUN REPARTITION PLAN (NO WRITES MADE) ===")
            print(f"  userdata #{plan.userdata_num}: LBA {plan.userdata_start_lba}..{plan.userdata_end_lba} ({plan.android_gib:.2f} GiB)")
            if plan.include_esp:
                print(f"  esp      #{plan.esp_num}: LBA {plan.esp_start_lba}..{plan.esp_end_lba} ({plan.esp_mib} MiB FAT32)")
            print(f"  linux    #{plan.linux_num}: LBA {plan.linux_start_lba}..{plan.linux_end_lba} ({plan.fedora_gib:.2f} GiB)")

        if args.backup_only:
            out_dir = Path(args.backup_dir) if args.backup_dir else None
            bdir = orch.run_mandatory_backup(out_dir=out_dir)
            print(f"\n[OK] Verified backups saved to: {bdir}")
        return 0

    if args.dry_run:
        cfg = FirstBootConfig(
            username=args.username,
            password=args.password,
            root_password=args.root_password,
            hostname=args.hostname,
            timezone=args.timezone,
            autologin=args.autologin,
            wifi_ssid=args.wifi_ssid,
            wifi_pass=args.wifi_pass,
        )
        orch.flash_and_provision(assets, cfg, dry_run=True)
        return 0

    # Interactive CLI wizard fallback
    print(f"=== {APP_TITLE} v{APP_VERSION} (CLI Mode) ===")
    if not local_path:
        ans = input("Already downloaded the release? Enter folder or .zip path (or press Enter to auto-download): ").strip()
        if ans:
            assets = discover_local_assets(Path(ans.strip('"')), script_dir=script_dir)
    if not (assets.fedora_archive or (assets.boot_img and assets.root_img)):
        rel = fetch_latest_release_info()
        tag = rel.get("tag_name", "latest")
        dl_dir = work_dir / "downloads" / tag
        dl_dir.mkdir(parents=True, exist_ok=True)
        for asset in rel.get("assets", []):
            name = asset["name"]
            if (
                (name.startswith("pipa-fedora-45-gnome-") and (name.endswith(".zip") or name.endswith(".tar.zst")))
                or name in ("pipa-installer-boot.img", "PipaDualBootSwitcher.apk")
            ):
                console_log("INFO", f"Downloading {name}...")
                download_file(asset["browser_download_url"], dl_dir / name)
        assets = discover_local_assets(dl_dir, script_dir=script_dir)

    port, info = orch.connect_or_boot_agent(assets.installer_boot_img, preferred_port=args.port)
    orch.run_mandatory_backup()

    if not info.has_linux and not args.skip_repartition:
        plan = compute_repartition_plan(info, args.fedora_gb, include_esp=not args.no_esp)
        print(f"\nPlan: Android {plan.android_gib:.1f} GiB | ESP {plan.esp_mib} MiB | Fedora {plan.fedora_gib:.1f} GiB")
        tok = input("Type REPARTITION to wipe userdata once and create Fedora partition: ").strip()
        if tok != "REPARTITION":
            print("Aborted safely — nothing was modified.")
            return 1
        with PipaAgentClient(port, console_log) as cli:
            cli.repartition(plan.requested_fedora_gib, plan.include_esp, "PIPA_WIPE_USERDATA")
            cli.reboot("bootloader")
        input("Boot Android once to format smaller userdata, then re-enter Fastboot and press Enter...")

    cfg = FirstBootConfig(
        username=args.username,
        password=args.password,
        root_password=args.root_password,
        hostname=args.hostname,
        timezone=args.timezone,
        autologin=args.autologin,
        wifi_ssid=args.wifi_ssid,
        wifi_pass=args.wifi_pass,
    )
    orch.flash_and_provision(assets, cfg, dry_run=False)
    return 0


def build_arg_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description=f"{APP_TITLE} — {APP_SUBTITLE}")
    p.add_argument("--cli", action="store_true", help="Run in terminal CLI mode instead of desktop GUI")
    p.add_argument("--local-path", "--zip", dest="local_path", help="Path to already-downloaded release .zip or folder")
    p.add_argument("--installer-boot", help="Path to pipa-installer-boot.img")
    p.add_argument("--port", help="Explicit USB serial port (e.g. COM5 or /dev/ttyACM0)")
    p.add_argument("--probe-only", action="store_true", help="Read-only hardware probe (zero flash/disk writes)")
    p.add_argument("--backup-only", action="store_true", help="Read-only SHA-256 verified backup of gpt_sda, dtbo_a, boot_a")
    p.add_argument("--backup-dir", help="Destination folder for --backup-only")
    p.add_argument("--dry-run", action="store_true", help="Preview plan without writing to tablet")
    p.add_argument("--restore-android", action="store_true", help="Switch active slot to A (Android) and reboot")
    p.add_argument("--skip-repartition", action="store_true", help="Skip repartitioning (for updating existing Fedora)")
    p.add_argument("--fedora-gb", type=int, default=64, help="Fedora partition size in GiB (default: 64)")
    p.add_argument("--no-esp", action="store_true", help="Do not create optional 128 MiB FAT32 ESP partition")
    p.add_argument("--username", default="user", help="Fedora login username")
    p.add_argument("--password", default="147147", help="Fedora login password")
    p.add_argument("--root-password", default="fedora", help="Fedora root password")
    p.add_argument("--hostname", default="pipa-fedora", help="Fedora hostname")
    p.add_argument("--timezone", default="UTC", help="Fedora IANA timezone")
    p.add_argument("--autologin", action="store_true", help="Enable GNOME automatic login")
    p.add_argument("--wifi-ssid", default="", help="Optional Wi-Fi SSID for first boot")
    p.add_argument("--wifi-pass", default="", help="Optional Wi-Fi password")
    return p


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)
    if args.cli or args.probe_only or args.backup_only or args.dry_run or args.restore_android:
        return run_cli(args)
    rc = launch_gui(
        initial_local_path=Path(args.local_path) if args.local_path else None,
        initial_installer_boot=Path(args.installer_boot) if args.installer_boot else None,
    )
    if rc != 0:
        return run_cli(args)
    return 0


if __name__ == "__main__":
    sys.exit(main())
