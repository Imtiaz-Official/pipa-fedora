#!/usr/bin/env bash
#
# build-installer-boot.sh — Build RAM-only pipa-installer-boot.img (~18-22 MB)
#
# Modes:
#   1) Native ARM64 (CI inside fedora:45 container):
#        ./installer/build-installer-boot.sh --rpm-dir local-rpms --out out/pipa-installer-boot.img
#   2) Cross-build on x86_64 host (e.g. local WSL2) using an already-extracted kernel
#      and an ARM64 rootfs/sysroot directory (mounted root.img or extracted ARM64 tree):
#        ./installer/build-installer-boot.sh --kernel /path/to/kernel-with-dtb \
#            --sysroot /path/to/arm64-rootfs --out out/pipa-installer-boot.img
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RPM_DIR=""
KERNEL_BIN=""
SYSROOT=""
OUT_IMG=""
CC_BIN=""

while [ $# -gt 0 ]; do
    case "$1" in
        --rpm-dir) RPM_DIR="$2"; shift 2 ;;
        --kernel)  KERNEL_BIN="$2"; shift 2 ;;
        --sysroot) SYSROOT="$2"; shift 2 ;;
        --out)     OUT_IMG="$2"; shift 2 ;;
        --cc)      CC_BIN="$2"; shift 2 ;;
        *) echo "Unknown arg: $1" >&2; exit 1 ;;
    esac
done

if [ -z "$OUT_IMG" ]; then
    OUT_IMG="${SCRIPT_DIR}/pipa-installer-boot.img"
fi

HOST_ARCH="$(uname -m)"
if [ -z "$CC_BIN" ]; then
    if [ "$HOST_ARCH" = "aarch64" ]; then
        CC_BIN="gcc"
    else
        CC_BIN="aarch64-linux-gnu-gcc"
    fi
fi

WORK="$(mktemp -d /tmp/pipa-inst-build.XXXXXX)"
trap 'rm -rf "$WORK"' EXIT
ROOT="${WORK}/initramfs"
mkdir -p "${ROOT}"/{bin,sbin,usr/bin,usr/sbin,lib,lib64,dev,proc,sys,tmp,run,mnt/linux,etc}

# 1. Resolve kernel + appended DTB
KERNEL_FINAL="${WORK}/kernel-dtb"
if [ -n "$KERNEL_BIN" ]; then
    cp "$KERNEL_BIN" "$KERNEL_FINAL"
elif [ -n "$RPM_DIR" ]; then
    K_RPMS=("${RPM_DIR}"/kernel-pipa-core-*.rpm "${RPM_DIR}"/kernel-pipa-modules-*.rpm)
    mkdir -p "${WORK}/krpm"
    extracted=0
    for krpm in "${K_RPMS[@]}"; do
        [ -f "$krpm" ] || continue
        (cd "${WORK}/krpm" && rpm2cpio "$krpm" | cpio -idmu --quiet)
        extracted=$((extracted + 1))
    done
    if [ "$extracted" -eq 0 ]; then
        echo "ERROR: kernel-pipa-*.rpm not found in ${RPM_DIR}" >&2
        exit 1
    fi
    VMLINUZ="$(find "${WORK}/krpm" \( -name "vmlinuz" -o -name "vmlinuz-*" \) -type f | head -n 1)"
    DTB="$(find "${WORK}/krpm" \( -name "sm8250-xiaomi-pipa.dtb" -o -name "devicetree" \) -type f | head -n 1)"
    if [ -z "$VMLINUZ" ] || [ -z "$DTB" ]; then
        echo "ERROR: vmlinuz or sm8250-xiaomi-pipa.dtb/devicetree not found inside kernel-pipa RPMs in ${RPM_DIR}" >&2
        exit 1
    fi
    cat "$VMLINUZ" "$DTB" > "$KERNEL_FINAL"
else
    echo "ERROR: Provide either --rpm-dir or --kernel" >&2
    exit 1
fi

echo "[*] Kernel+DTB size: $(stat -c%s "$KERNEL_FINAL") bytes"

# 2. Compile static pipa_io helper for aarch64
echo "[*] Compiling static pipa_io with ${CC_BIN}..."
"$CC_BIN" -O2 -Wall -Wextra -static \
    -o "${ROOT}/bin/pipa_io" \
    "${SCRIPT_DIR}/initramfs/pipa_io.c"
if command -v aarch64-linux-gnu-strip >/dev/null 2>&1; then
    aarch64-linux-gnu-strip "${ROOT}/bin/pipa_io" || true
elif [ "$HOST_ARCH" = "aarch64" ] && command -v strip >/dev/null 2>&1; then
    strip "${ROOT}/bin/pipa_io" || true
fi

# Helper: copy an ELF binary (from SYSROOT or host /) plus all its needed shared libraries
copy_bin_with_libs() {
    local rel_path="$1"
    local dst_path="$2"
    local src="${SYSROOT}${rel_path}"
    if [ ! -e "$src" ]; then
        return 1
    fi
    # Follow symlinks cleanly
    local real_src
    real_src="$(readlink -f "$src")"
    mkdir -p "${ROOT}$(dirname "$dst_path")"
    cp -f "$real_src" "${ROOT}${dst_path}"
    chmod 0755 "${ROOT}${dst_path}"

    # Copy DT_NEEDED & PT_INTERP recursively using readelf (works for both native and cross-arch!)
    local queue=("$real_src")
    local seen_file="${WORK}/copied_libs.txt"
    touch "$seen_file"

    while [ "${#queue[@]}" -gt 0 ]; do
        local cur="${queue[0]}"
        queue=("${queue[@]:1}")

        # Interpreter (e.g. /lib/ld-linux-aarch64.so.1)
        local interp
        interp="$(readelf -l "$cur" 2>/dev/null | sed -n 's/.*Requesting program interpreter: \(.*\)\]/\1/p' | head -n 1 || true)"
        if [ -n "$interp" ] && ! grep -qxF "INTERP:${interp}" "$seen_file"; then
            local interp_base
            interp_base="$(basename "$interp")"
            local interp_src=""
            for icand in "${SYSROOT}${interp}" \
                         "${SYSROOT}/usr/lib64/${interp_base}" \
                         "${SYSROOT}/lib64/${interp_base}" \
                         "${SYSROOT}/usr/lib/aarch64-linux-gnu/${interp_base}" \
                         "${SYSROOT}/lib/aarch64-linux-gnu/${interp_base}" \
                         "${SYSROOT}/usr/lib/${interp_base}" \
                         "${SYSROOT}/lib/${interp_base}"; do
                if [ -f "$icand" ]; then
                    interp_src="$icand"
                    break
                fi
            done
            if [ -n "$interp_src" ]; then
                echo "INTERP:${interp}" >> "$seen_file"
                mkdir -p "${ROOT}$(dirname "$interp")"
                cp -f "$interp_src" "${ROOT}${interp}"
                chmod 0755 "${ROOT}${interp}"
            else
                echo "WARNING: ELF interpreter not found in sysroot: $interp" >&2
            fi
        fi

        # DT_NEEDED libraries
        local libs
        libs="$(readelf -d "$cur" 2>/dev/null | sed -n 's/.*(NEEDED).*Shared library: \[\(.*\)\]/\1/p' || true)"
        for lib in $libs; do
            if grep -qxF "$lib" "$seen_file"; then
                continue
            fi
            local found=""
            for ldir in /usr/lib64 /lib64 /usr/lib/aarch64-linux-gnu /lib/aarch64-linux-gnu /usr/lib /lib; do
                if [ -e "${SYSROOT}${ldir}/${lib}" ]; then
                    found="${ldir}/${lib}"
                    break
                fi
            done
            if [ -n "$found" ]; then
                echo "$lib" >> "$seen_file"
                local real_lib
                real_lib="$(readlink -f "${SYSROOT}${found}")"
                mkdir -p "${ROOT}$(dirname "$found")"
                cp -f "$real_lib" "${ROOT}${found}"
                chmod 0755 "${ROOT}${found}"
                # Also mirror into /lib64 and /usr/lib64 so dynamic loader finds it regardless of RPATH
                mkdir -p "${ROOT}/lib64" "${ROOT}/usr/lib64"
                if [ "$found" != "/lib64/${lib}" ]; then
                    ln -sf "$found" "${ROOT}/lib64/${lib}" 2>/dev/null || true
                fi
                if [ "$found" != "/usr/lib64/${lib}" ]; then
                    ln -sf "$found" "${ROOT}/usr/lib64/${lib}" 2>/dev/null || true
                fi
                queue+=("$real_lib")
            else
                echo "WARNING: shared lib not found in sysroot: $lib (needed by $cur)" >&2
            fi
        done
    done
    return 0
}

find_and_copy() {
    local name="$1"
    local dst="$2"
    shift 2
    for cand in "$@"; do
        if copy_bin_with_libs "$cand" "$dst"; then
            echo "  [+] ${name} <- ${SYSROOT}${cand}"
            return 0
        fi
    done
    echo "ERROR: required ARM64 tool '${name}' not found in sysroot '${SYSROOT:-/}'" >&2
    return 1
}

echo "[*] Populating ARM64 tools into initramfs (sysroot='${SYSROOT:-/}')..."

# BusyBox (provides sh, mount, umount, awk, grep, stat, sha256sum, base64, gzip, usleep, tr, etc.)
find_and_copy "busybox" "/bin/busybox" \
    /usr/sbin/busybox /sbin/busybox /usr/bin/busybox /bin/busybox

# Create standard BusyBox applets symlinks
for app in sh ash mount umount mkdir rm cp mv cat ls ln chmod sync sleep usleep \
           awk grep sed tr stat sha256sum base64 gzip gunzip head tail cut wc \
           echo printf dd blockdev reboot poweroff dmesg ps kill readlink; do
    ln -sf busybox "${ROOT}/bin/${app}"
done

# Partitioning & filesystem tools
find_and_copy "sgdisk" "/sbin/sgdisk" /usr/sbin/sgdisk /sbin/sgdisk /usr/bin/sgdisk
find_and_copy "e2fsck" "/sbin/e2fsck" /usr/sbin/e2fsck /sbin/e2fsck /usr/bin/e2fsck
find_and_copy "mkfs.vfat" "/sbin/mkfs.vfat" /usr/sbin/mkfs.vfat /sbin/mkfs.vfat /usr/sbin/mkfs.fat /sbin/mkfs.fat

# Optional helpers (nice to have, BusyBox covers fallback if absent)
copy_bin_with_libs /usr/sbin/partprobe /sbin/partprobe 2>/dev/null || true
copy_bin_with_libs /usr/sbin/blockdev /sbin/blockdev 2>/dev/null || true

# Install /init agent script (ensure LF line endings)
tr -d '\r' < "${SCRIPT_DIR}/initramfs/pipa-installer-agent.sh" > "${ROOT}/init"
chmod 0755 "${ROOT}/init"

# Pack initramfs with zstd (supported by kernel-pipa CONFIG_RD_ZSTD=y) or gzip fallback
INITRD="${WORK}/initrd.img"
echo "[*] Packing initramfs..."
(
    cd "${ROOT}"
    find . -print0 | cpio --null -ov --format=newc --quiet | zstd -19 -T0 > "${INITRD}"
)
echo "[*] Initramfs size: $(stat -c%s "${INITRD}") bytes"

# Assemble Android boot image using exact Xiaomi Pad 6 (pipa) mkbootimg geometry
mkdir -p "$(dirname "$OUT_IMG")"
mkbootimg \
    --kernel "${KERNEL_FINAL}" \
    --ramdisk "${INITRD}" \
    --cmdline "console=tty0 fbcon=rotate:1 loglevel=3" \
    --base 0x00000000 \
    --kernel_offset 0x00008000 \
    --ramdisk_offset 0x01000000 \
    --tags_offset 0x00000100 \
    --pagesize 4096 \
    --header_version 0 \
    -o "${OUT_IMG}"

echo "[OK] Built ${OUT_IMG} ($(stat -c%s "${OUT_IMG}") bytes)"
