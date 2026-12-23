<div align="center">

# Fedora 45 Linux for Xiaomi Pad 6 (`pipa`)

**Mainline Fedora 45 Workstation (GNOME) • Camera SoftISP • U-Boot • Android Dual-Boot Suite**

[![Fedora 45](https://img.shields.io/badge/Fedora-45%20aarch64-51A2DA?style=for-the-badge&logo=fedora&logoColor=white)](https://fedoraproject.org/)
[![Device](https://img.shields.io/badge/Device-Xiaomi%20Pad%206%20(pipa)-FF6900?style=for-the-badge&logo=xiaomi&logoColor=white)](https://rr1111.github.io/pipa-linux-wiki)
[![Kernel](https://img.shields.io/badge/Kernel-7.1.7--pipa-2EA44F?style=for-the-badge&logo=linux&logoColor=white)](https://github.com/Imtiaz-Official/pipa-fedora-packages)
[![Releases](https://img.shields.io/github/v/release/Imtiaz-Official/pipa-fedora-builder-45?include_prereleases&style=for-the-badge&label=Releases&color=6E56CF)](https://github.com/Imtiaz-Official/pipa-fedora-builder-45/releases)
[![Wiki](https://img.shields.io/badge/Docs-Pipa%20Linux%20Wiki-8A2BE2?style=for-the-badge)](https://rr1111.github.io/pipa-linux-wiki)

[Installation Guide](./INSTALL.md) · [Dual-Boot Guide](./DUALBOOT.md) · [Build Guide](./BUILD.md) · [DualBoot APK](./dualboot-apk/README.md) · [Package Sources](https://github.com/Imtiaz-Official/pipa-fedora-packages)

</div>

---

## Overview

This project builds ready-to-flash **Fedora Linux 45 (`aarch64`)** system images, patched kernel & `libcamera` RPMs, mainline **U-Boot (`u-boot-pipa.img`)**, and the **Pipa DualBoot Switcher (`PipaDualBootSwitcher.apk`)** companion app for the **Xiaomi Pad 6 (`pipa`, Qualcomm SM8250)**.

Maintained by **[Imtiaz-Official](https://github.com/Imtiaz-Official)** — forked from [rr1111/pipa-fedora-builder-43](https://github.com/rr1111/pipa-fedora-builder-43) (originally by [timoxa0/pipa-fedora-builder](https://github.com/timoxa0/pipa-fedora-builder)).

---

## Key Highlights & Hardware Fixes

| Component | What Was Added / Fixed |
| :--- | :--- |
| **Dual Cameras (`ov13b10` & `hi846`)** | Enabled rear `ov13b10` (V4L2 selection API), fixed front `hi846` reset sequencing, added `libcamera v0.7.2` SoftISP sensor helpers, and set **`cma=384M`** so both cameras allocate DMA buffers cleanly via Adreno `FD650` GPU debayering (`~30 fps` rear, `~24 fps` front). |
| **Auto-Rotation & Sensors** | Seeded writable `/mnt/vendor/persist/sensors/` (`fastrpc:fastrpc`) for `hexagonrpcd-sdsp` and added [`82-pipa-ssc-accel.rules`](./mkosi.skeleton/etc/udev/rules.d/82-pipa-ssc-accel.rules) (`ssc-accel`) so `iio-sensor-proxy` exposes live orientation. |
| **Wayland On-Screen Keyboard** | Included `ibus` + `ibus-gtk4` in GNOME builds so `gnome-shell` launches `ibus-daemon` cleanly without OSK focus/auto-close failures, and fixed `/var/lib/gdm` permissions for proper GDM login rotation & scaling. |
| **Android Dual-Boot App** | Upgraded [`PipaDualBootSwitcher.apk`](./dualboot-apk/README.md) (`io.pipa.dualboot`) with a live **Partition Size Calculator** (`repartition_twrp.sh`), **First-Boot Account/Wi-Fi Provisioner** (`pipa-firstboot.service`), **In-App Slot B Flasher**, Android `boot_a`/`dtbo_a` backup, and Quick Settings tile. |
| **U-Boot & Full ARM64 CI** | Fixed SM8250 `CONFIG_TEXT_BASE=0x80000000` (`u-boot-pipa.img`) with UFS + simple-framebuffer + Volume-key `bootmenu`, and built native `ubuntu-24.04-arm` workflows producing unsplit release archives. |

---

## Hardware Support Matrix

*Verified on Xiaomi Pad 6 (`pipa_global`) running Fedora 45 GNOME (`kernel-pipa 7.1.7`, `Mesa 26.3.2`, `libcamera 0.7.2`).*

| Subsystem | Status | Implementation / Notes |
| :--- | :---: | :--- |
| **Display (`1800×2880 @ 120 Hz`)** | ✅ | `msm_dpu` + GNOME Wayland rotation & fractional scaling |
| **GPU & Media** | ✅ | Adreno 650 (`FD650`, OpenGL ES 3.2) + Qualcomm Iris V4L2 enc/dec |
| **Touchscreen & Xiaomi Pen** | ✅ | `NVTCapacitiveTouchScreen` (10-pt) & `NVTCapacitivePen` |
| **On-Screen Keyboard** | ✅ | Wayland OSK backed by `ibus` + `ibus-gtk4` |
| **Audio (Speakers & Mics)** | ✅ | Quad `aw88261` speakers + `wcd938x` top-side mics (`alsa-ucm-conf-sm8250`) |
| **Wi-Fi & Bluetooth** | ✅ | QCA6390 `ath11k_pci` (2.4/5 GHz) & UART `hci0` Bluetooth |
| **Rear Camera (`ov13b10`)** | ✅ | `libcamera` SoftISP via `FD650` (`~30 fps`, `cma=384M`) |
| **Front Camera (`hi846`)** | ✅ | `libcamera` SoftISP via `FD650` (`~24 fps`, `cma=384M`) |
| **Accelerometer & Light Sensor** | ✅ | SLPI `hexagonrpcd-sdsp` + `iio-sensor-proxy` (`ssc-accel` + `tcs3701`) |
| **Charging & Battery** | ✅ | `upower` telemetry + USB-C `PD` / `PD_PPS` fast charging |
| **UFS Storage & Suspend** | ✅ | Internal UFS 3.1 + `pipa-sensor-restart` sleep/wake hook |

---

## Available Desktop Flavors

- **GNOME (`gnome`)** — *Primary tested tablet experience* (minimal GNOME 51 / Fedora 45, `snapshot` camera, auto-rotation, `ibus` OSK, `Reboot to Android` launcher).
- **KDE Plasma (`plasma`) / Plasma Mobile (`plasma-mobile`)** — Upstream `mkosi` profiles.
- **TTY (`tty`)** — Minimal CLI base (includes `./niri-install` for Niri / Hyprland + DankMaterialShell).
- **Included utilities:** `fish` (default shell for `user`), `tuned` / `tuned-ppd`, and `widevine-installer`.

---

## Quick Start

> [!IMPORTANT]
> **Keep a backup** of your stock `boot_a.img` and `dtbo_a.img`, and **disable Android OTA updates** before dual-booting so OTA never overwrites Slot B.

1. **Install `PipaDualBootSwitcher.apk`** from the [Releases](https://github.com/Imtiaz-Official/pipa-fedora-builder-45/releases) page on rooted Android and back up `boot_a` + `dtbo_a`.
2. **Repartition once** using the app's **Partition Size Calculator** (`repartition_twrp.sh` under temporary TWRP) to shrink `userdata` and create `linux` *(plus optional `128 MB` `esp`)*.
3. **Provision & Flash Slot B** either directly inside **Pipa DualBoot** (sets your Fedora username, password, hostname, timezone, and Wi-Fi before first boot) or via Fastboot:
   ```bash
   fastboot flash boot_b boot.img
   fastboot flash linux root.img
   fastboot erase dtbo_b
   fastboot set_active b
   fastboot reboot
   ```
   *(Unprovisioned stock login: user `user` / password `147147` · root `fedora`.)*

See **[DUALBOOT.md](./DUALBOOT.md)** for complete step-by-step instructions and optional `u-boot-pipa.img` testing.

---

## Notes & Troubleshooting

- **Washed / high-brightness display returning to HyperOS:** Press the Power button once to turn the screen off and wake it back up — Android resets the `ktz8866` / DSI panel registers immediately.
- **Camera busy when switching sensors (`-16`):** Restart PipeWire's session manager (`systemctl --user restart wireplumber`) to release `/dev/media0`.
- **DRM streaming (Firefox / Chromium):** Run `widevine-installer` after booting *(Widevine CDM is neither modified nor bundled)*.

---

## Credits & Ecosystem

| Contributor / Project | Role |
| :--- | :--- |
| **[Imtiaz-Official](https://github.com/Imtiaz-Official)** | Fedora 45 GNOME fork & ARM64 CI, camera CMA/SoftISP integration, `ibus` OSK & `ssc-accel` fixes, SM8250 U-Boot fix, `pipa-firstboot`, and `PipaDualBootSwitcher` |
| **[rr1111](https://github.com/rr1111/pipa-fedora-builder-43)** | Upstream Fedora 43 base fork, `kernel-pipa`, `pipa-sound-conf`, and [Pipa Linux Wiki](https://rr1111.github.io/pipa-linux-wiki) |
| **[timoxa0](https://github.com/timoxa0/pipa-fedora-builder)** & **[nik012003](https://github.com/nik012003/nabu-fedora-builder)** | Original `pipa` / `nabu` Fedora image builder scripts |
| **[capntrips](https://github.com/capntrips/BootControl)** | Upstream `BootControl` HAL base for the Android switcher app |
| **[Pocketblue](https://github.com/pocketblue)** | COPR packages (`libssc`, `hexagonrpc`, `qbootctl`, `bootmac`, UCM profiles) |
| **[pipa-mainline](https://github.com/pipa-mainline/linux)** | Mainline Xiaomi Pad 6 kernel (`adomerle`, `V1p0ll`, `Lukapanio`, `domin746826`, et al.) |

- **Related `pipa` Linux projects:** [postmarketOS](https://wiki.postmarketos.org/wiki/Xiaomi_Pad_6_(xiaomi-pipa)) · [void-pipa](https://github.com/pipa-mainline/void-pipa) · [void-linux-pipa](https://github.com/userg0d/void-linux-pipa) · [armtix-xiaomi-pipa](https://github.com/Neo10e/armtix-xiaomi-pipa)

<sub>This project is an independent community effort and is not affiliated with Fedora Linux, Red Hat, Qualcomm, or Xiaomi.</sub>
