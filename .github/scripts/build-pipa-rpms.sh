#!/usr/bin/env bash
set -euo pipefail

PKG_DIR="${1:-/pkg}"
KERNEL_SRC_DIR="${2:-/sources}"
OUT_DIR="${3:-/out}"

mkdir -p "$OUT_DIR"

dnf install -y rpm-build dnf5-plugins bzip2 kmod bash coreutils tar git-core which \
  xz findutils m4 perl-interpreter perl-Carp perl-devel perl-generators \
  make diffutils gawk zstd gcc binutils redhat-rpm-config hmaccalc bison flex \
  gcc-c++ net-tools hostname bc elfutils-devel dwarves python3 python3-devel \
  python3-pyyaml glibc-static rsync opencsd-devel openssl-devel

rpmbuild -bb \
  --define "_sourcedir ${KERNEL_SRC_DIR}" \
  --define "_rpmdir /tmp/rpms" \
  "${PKG_DIR}/kernel/kernel.spec"

for spec in \
  "${PKG_DIR}/pipa-metapkg/pipa-metapkg.spec" \
  "${PKG_DIR}/pipa-kernel-flasher-hook/pipa-kernel-flasher-hook.spec" \
  "${PKG_DIR}/pipa-sound-conf/pipa-sound-conf.spec" \
  "${PKG_DIR}/pipa-sensor-restart/pipa-sensor-restart.spec"; do
  if [ -f "$spec" ]; then
    spec_dir="$(dirname "$spec")"
    rpmbuild -bb \
      --define "_sourcedir ${spec_dir}" \
      --define "_rpmdir /tmp/rpms" \
      "$spec"
  fi
done

shopt -s nullglob
for f in /tmp/rpms/aarch64/*.rpm /tmp/rpms/noarch/*.rpm; do
  cp -v "$f" "$OUT_DIR/"
done
shopt -u nullglob

rpm -qp --qf "%{VERSION}-%{RELEASE}.%{ARCH}" "${OUT_DIR}"/kernel-pipa-core-*.rpm > "${OUT_DIR}/.kernel_evr"
