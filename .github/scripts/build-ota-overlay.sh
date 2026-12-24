#!/usr/bin/env bash
set -euo pipefail

SKEL_DIR="${1:-mkosi.skeleton}"
OUT_TAR="${2:-out/pipa-ota-overlay.tar.gz}"

mkdir -p "$(dirname "$OUT_TAR")"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT

copy_tree() {
  local rel="$1"
  if [ -e "${SKEL_DIR}/${rel}" ]; then
    mkdir -p "${stage}/$(dirname "$rel")"
    cp -a "${SKEL_DIR}/${rel}" "${stage}/${rel}"
  fi
}

# Only copy live-updatable system tweaks — never identity/boot-partition/skel files
# (etc/fstab, etc/cmdline, etc/machine-id, etc/hostname, etc/skel, var/lib/gdm, etc/yum.repos.d).
for rel in \
  "usr/share/gnome-shell/extensions/pipa-controls@pipa.linux" \
  "usr/share/applications/pipa-switch-to-android.desktop" \
  "usr/share/applications/org.pipalinux.Updater.desktop" \
  "usr/share/icons/hicolor/scalable/apps/org.pipalinux.Updater.svg" \
  "etc/kernel/install.d/99-android-boot.install" \
  "etc/udev/rules.d" \
  "etc/sysctl.d" \
  "etc/tmpfiles.d" \
  "etc/systemd/system" \
  "etc/systemd/user" \
  "etc/dconf/db/local.d" \
  "etc/pipewire/pipewire.conf.d" \
  "etc/wireplumber/wireplumber.conf.d" \
  "etc/libinput" \
  "etc/firefox/policies" \
  "etc/polkit-1/rules.d" \
  "etc/pipa"; do
  copy_tree "$rel"
done

if [ -d "${SKEL_DIR}/usr/local/bin" ]; then
  mkdir -p "${stage}/usr/local/bin"
  for f in "${SKEL_DIR}/usr/local/bin/"*; do
    [ -f "$f" ] || continue
    base="$(basename "$f")"
    install -m 0755 "$f" "${stage}/usr/local/bin/${base}"
  done
fi

if [ -f "${stage}/etc/kernel/install.d/99-android-boot.install" ]; then
  chmod 0755 "${stage}/etc/kernel/install.d/99-android-boot.install"
fi

# Strip accidental __pycache__ and normalize directory permissions
find "$stage" -type d -name "__pycache__" -prune -exec rm -rf {} +
find "$stage" -type d -exec chmod 0755 {} +

tar -C "$stage" --owner=0 --group=0 --numeric-owner -czf "$OUT_TAR" .
ls -lh "$OUT_TAR"
