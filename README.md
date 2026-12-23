<div align="center">

<h1>Fedora 45 · Xiaomi Pad 6 (<code>pipa</code>)</h1>

<p>Mainline Fedora 45 Workstation (GNOME), patched <code>libcamera</code> SoftISP, SM8250 U-Boot, and Android Dual-Boot Suite.</p>

<p>
  <a href="https://fedoraproject.org/"><img src="https://img.shields.io/badge/Fedora-45%20aarch64-3c6eb4?style=flat-square&logo=fedora&logoColor=white&labelColor=161b22" alt="Fedora 45" /></a>
  <a href="https://github.com/Imtiaz-Official/pipa-fedora-packages"><img src="https://img.shields.io/badge/Kernel-7.1.7--pipa-2ea44f?style=flat-square&logo=linux&logoColor=white&labelColor=161b22" alt="Kernel 7.1.7" /></a>
  <a href="https://github.com/Imtiaz-Official/pipa-fedora-builder-45/releases"><img src="https://img.shields.io/github/v/release/Imtiaz-Official/pipa-fedora-builder-45?include_prereleases&style=flat-square&label=Release&color=8957e5&labelColor=161b22" alt="Release" /></a>
  <a href="https://github.com/Imtiaz-Official/pipa-fedora-builder-45/releases"><img src="https://img.shields.io/github/downloads/Imtiaz-Official/pipa-fedora-builder-45/total?style=flat-square&label=Downloads&color=30363d&labelColor=161b22" alt="Downloads" /></a>
  <a href="https://rr1111.github.io/pipa-linux-wiki"><img src="https://img.shields.io/badge/Wiki-pipa--linux-58a6ff?style=flat-square&labelColor=161b22" alt="Wiki" /></a>
</p>

<p>
  <a href="./INSTALL.md">Install</a> ·
  <a href="./DUALBOOT.md">Dual-Boot</a> ·
  <a href="./BUILD.md">Build</a> ·
  <a href="./dualboot-apk/README.md">DualBoot APK</a> ·
  <a href="https://github.com/Imtiaz-Official/pipa-fedora-packages">Package Sources</a>
</p>

</div>

---

> Forked from [`rr1111/pipa-fedora-builder-43`](https://github.com/rr1111/pipa-fedora-builder-43) (originally [`timoxa0/pipa-fedora-builder`](https://github.com/timoxa0/pipa-fedora-builder)) and maintained by **[Imtiaz-Official](https://github.com/Imtiaz-Official)**.

### What's Inside

- **Hardware-Verified Fedora 45 GNOME** — Patched `libcamera v0.7.2` SoftISP on Adreno `FD650`, `cma=384M` camera memory fix, `ibus` Wayland OSK fix, GDM rotation/scaling permissions fix, and `ssc-accel` auto-rotation.
- **Patched `kernel-pipa` (`7.1.7`)** — Rear `ov13b10` & front `hi846` cameras, 9.5V PPS (`sc8551`) fast-charging DTOs, and `pipa-sensors` enabled out of the box ([package sources](https://github.com/Imtiaz-Official/pipa-fedora-packages)).
- **1-Click PC Dual-Boot Wizard (`PipaDualBoot-Installer.zip`)** — Modern dark-mode desktop GUI (`Windows` / `Linux` / `macOS`) with automatic or local-file release selection, zero-TWRP RAM-only installer boot (`pipa-installer-boot.img`), automatic PC backup (`gpt_sda.bin`, `boot_a.img`, `dtbo_a.img`), visual storage split slider, and first-boot Fedora provisioning.
- **`PipaDualBootSwitcher.apk` (`io.pipa.dualboot`)** — Rooted Android companion with a live **Partition Calculator**, **First-Boot Provisioner** (username, password, hostname, Wi-Fi), **Slot B Flasher**, `boot_a`/`dtbo_a` backup, and Quick Settings tile.
- **Mainline `u-boot-pipa.img`** — Fixed SM8250 `TEXT_BASE=0x80000000`, UFS support, simple-framebuffer display, and Volume-button `bootmenu`.

<details>
<summary><strong>Technical Changelog (Fedora 45, Cameras, Sensors, Dual-Boot & CI)</strong></summary>

- **Cameras:** Enabled `CONFIG_VIDEO_OV13B10=m` + V4L2 selection API, fixed `hi846` reset sequencing, added `ov13b10`/`hi846` SoftISP helpers & sensor properties to `libcamera v0.7.2`, and raised CMA to `cma=384M` in `mkosi.skeleton/etc/cmdline` (verified at `~30 fps` rear / `~24 fps` front).
- **Sensors & Rotation:** Seeded `/mnt/vendor/persist/sensors/` (`fastrpc:fastrpc`) for `hexagonrpcd-sdsp` and added [`82-pipa-ssc-accel.rules`](./mkosi.skeleton/etc/udev/rules.d/82-pipa-ssc-accel.rules) (`IIO_SENSOR_PROXY_TYPE+="ssc-accel"`).
- **GNOME & GDM:** Updated profile to Fedora 45 (`f45-backgrounds-gnome`, `papers`, `snapshot`), fixed `/var/lib/gdm` ownership (`gdm:gdm`, `755`), and included `ibus` + `ibus-gtk4` for Wayland OSK stability.
- **Android 4.19 Provisioning:** Disabled `orphan_file` & `metadata_csum_seed` in `mkfs.ext4` (`build.sh`) so rooted Android can RW-mount `linux` and write `/etc/pipa-firstboot.env` (`pipa-firstboot.service` applies user/password/hostname/Wi-Fi and runs `resize2fs`).
- **ARM64 CI Pipeline:** Native `ubuntu-24.04-arm` workflow building full unsplit `pipa-fedora-45-gnome-*.zip`, `boot-gnome.img`, `u-boot-pipa.img`, `PipaDualBootSwitcher.apk`, and built RPMs.

</details>

---

### Hardware Status

| Subsystem | Status | Notes |
| :--- | :---: | :--- |
| Display (`1800×2880 @ 120 Hz`) | ✅ | `msm_dpu` + GNOME Wayland rotation & fractional scaling |
| GPU & Video (`Adreno 650`) | ✅ | Mesa `FD650` (OpenGL ES 3.2) + Iris V4L2 enc/dec |
| Touch, Pen & OSK | ✅ | `NVTCapacitiveTouchScreen` + `NVTCapacitivePen` + `ibus` OSK |
| Speakers & Microphones | ✅ | Quad `aw88261` + `wcd938x` mics (`alsa-ucm-conf-sm8250`) |
| Wi-Fi & Bluetooth | ✅ | QCA6390 `ath11k_pci` (2.4/5 GHz) + UART `hci0` |
| Rear Camera (`ov13b10`) | ✅ | `~30 fps` via `FD650` SoftISP (`cma=384M`) |
| Front Camera (`hi846`) | ✅ | `~24 fps` via `FD650` SoftISP (`cma=384M`) |
| Auto-Rotation & Light Sensor | ✅ | `hexagonrpcd-sdsp` + `iio-sensor-proxy` (`ssc-accel`, `tcs3701`) |
| Charging & Battery | ✅ | `upower` + USB-C `PD` / `PD_PPS` fast charging |
| UFS & Sleep | ✅ | UFS 3.1 + `pipa-sensor-restart` resume hook |

---

### Quick Start (Dual-Boot)

> [!NOTE]
> Back up `boot_a.img` and `dtbo_a.img` first and **disable Android OTA updates** so OTAs do not overwrite Slot B.

1. **Recommended (1-Click GUI Wizard):** Download **`PipaDualBoot-Installer.zip`** from [Releases](https://github.com/Imtiaz-Official/pipa-fedora-builder-45/releases), unzip, and run **`install-dualboot.bat`** (Windows) or **`./install-dualboot.sh`** (Linux/macOS). Point it to an already-downloaded Fedora release zip or let it auto-download the latest release — it handles PC backups, zero-TWRP repartitioning, flashing Slot B, and Fedora account/Wi-Fi setup.
2. **Manual / In-App Alternative:** Install **`PipaDualBootSwitcher.apk`**, back up `boot_a` + `dtbo_a` to PC, repartition `userdata` + `linux`, and flash `pipa-fedora-45-gnome-*.zip` in-app or via Fastboot:
   ```bash
   fastboot flash boot_b boot.img
   fastboot flash linux root.img
   fastboot erase dtbo_b
   fastboot set_active b
   fastboot reboot
   ```
   *(Stock image login if not configured in-app/wizard: `user` / `147147` · `root` / `fedora`.)*

Full guides: **[DUALBOOT.md](./DUALBOOT.md)** · **[INSTALL.md](./INSTALL.md)** · **[BUILD.md](./BUILD.md)**

---

### Troubleshooting

- **Washed / high-brightness display after rebooting from Linux -> HyperOS:** Press the Power button once to lock (screen off) and wake the display — Android resets `ktz8866` / DSI panel registers immediately.
- **Camera busy when switching lenses (`-16`):** Run `systemctl --user restart wireplumber` to release `/dev/media0`.
- **DRM playback (Firefox / Chromium):** Run `widevine-installer` *(Widevine CDM is not bundled or altered)*.

---

### Maintainer & Credits

#### **[Imtiaz-Official](https://github.com/Imtiaz-Official)** — Fork Maintainer & Feature Development
- **Android <-> Fedora Dual-Boot Suite (`PipaDualBootSwitcher.apk` & `DUALBOOT.md`):** Built the full Xiaomi Pad 6 dual-boot workflow on top of `BootControl` (`boot_a`/`dtbo_a` backup, Quick Settings tile, live UFS **Partition Size Calculator** with `repartition_twrp.sh` export, **First-Boot Account/Wi-Fi Provisioner** via `pipa-firstboot.service` & Android-compatible ext4 formatting, **In-App Slot B Flasher**, and GNOME **Reboot to Android** launcher).
- **Mainline U-Boot Integration (`u-boot-pipa.img`):** Added the SM8250 `pipa` U-Boot build pipeline to CI, resolved the blank boot hang (`CONFIG_TEXT_BASE=0x80000000`), and hardware-verified UFS LUNs + simple-framebuffer `vidconsole` + Volume-button `bootmenu`.
- **Fedora 45 GNOME & Hardware Fixes:** Ported GNOME desktop & CI releases to Fedora 45 (`ubuntu-24.04-arm`, unsplit archives), enabled rear `ov13b10` & fixed front `hi846` cameras (`kernel-pipa` + `libcamera v0.7.2` SoftISP + `cma=384M`), fixed Wayland OSK (`ibus`/`ibus-gtk4`), fixed GDM rotation/scaling permissions, and fixed accelerometer auto-rotation (`82-pipa-ssc-accel.rules` + `/mnt/vendor/persist/sensors/` seeding).

#### Upstream Projects & Foundations
| Project / Author | Role |
| :--- | :--- |
| **[rr1111](https://github.com/rr1111/pipa-fedora-builder-43)** | Base Fedora builder fork, `kernel-pipa`, `pipa-sound-conf`, and [Pipa Linux Wiki](https://rr1111.github.io/pipa-linux-wiki) |
| **[timoxa0](https://github.com/timoxa0/pipa-fedora-builder)** & **[nik012003](https://github.com/nik012003/nabu-fedora-builder)** | Original `pipa` / `nabu` Fedora image builder scripts |
| **[capntrips](https://github.com/capntrips/BootControl)** | Upstream `BootControl` HAL base for the Android switcher app |
| **[Das U-Boot](https://source.denx.de/u-boot/u-boot)** & **[pipa-mainline](https://github.com/pipa-mainline/linux)** | Upstream U-Boot & mainline `pipa` kernel port (`adomerle`, `V1p0ll`, `Lukapanio`, `domin746826`, et al.) |
| **[Pocketblue](https://github.com/pocketblue)** | COPR sensor/audio packages (`libssc`, `hexagonrpc`, `qbootctl`, `bootmac`, UCM profiles) |

<sub>Independent community project — not affiliated with Fedora Linux, Red Hat, Qualcomm, or Xiaomi.</sub>
