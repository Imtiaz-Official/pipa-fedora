# Fedora Linux 45 for the Xiaomi Pad 6 (`pipa`)

[![](https://img.shields.io/badge/Pipa%20Linux%20Wiki-8A2BE2)](https://rr1111.github.io/pipa-linux-wiki)
[![](https://img.shields.io/badge/Releases-0000FF)](https://github.com/Imtiaz-Official/pipa-fedora-builder-45/releases)

Maintained by **[Imtiaz-Official](https://github.com/Imtiaz-Official)** — forked from [rr1111/pipa-fedora-builder-43](https://github.com/rr1111/pipa-fedora-builder-43) (originally by [timoxa0/pipa-fedora-builder](https://github.com/timoxa0/pipa-fedora-builder)).

---

### What This Project Adds & Fixes (Fedora 45 GNOME + Dual-Boot)

- **Fedora 45 GNOME Desktop (`gnome` profile):**
  - Updated builder, packages, and desktop stack to Fedora 45 (`f45-backgrounds-gnome`, `papers`, `snapshot`, patched `libcamera` `0.7.2` + `pipewire-plugin-libcamera`).
  - Fixed GDM `/var/lib/gdm` ownership & permissions so the login screen applies display rotation and scaling cleanly.
  - Added **`ibus` + `ibus-gtk4`** so GNOME Wayland's On-Screen Keyboard (`ibus-daemon`) launches cleanly instead of auto-closing.
  - Added **`cma=384M`** on the kernel cmdline so both **Rear (`ov13b10`)** and **Front (`hi846`)** cameras allocate `DmaBufAllocator` frames reliably instead of exhausting the default `32 MB` CMA pool.
  - Seeded `/mnt/vendor/persist/sensors/` (owned by `fastrpc:fastrpc`) and added `82-pipa-ssc-accel.rules` (`ssc-accel` on `fastrpc-*`) so `hexagonrpcd-sdsp` + `iio-sensor-proxy` expose the accelerometer for GNOME auto-rotation.
  - Added a safe **Reboot to Android** GNOME launcher (`pipa-switch-to-android`, verifies Slot A bootability via `qbootctl -b a`).
- **Patched `kernel-pipa` (`7.1.7-2.pipa.fc45`) & `libcamera` (`0.7.2-7.pipa.fc45`):**
  - Source packages live in [`Imtiaz-Official/pipa-fedora-packages`](https://github.com/Imtiaz-Official/pipa-fedora-packages).
  - Enabled `CONFIG_VIDEO_OV13B10=m` with V4L2 selection API support, fixed `hi846` front-camera reset sequencing, enabled `pipa-sensors` in `pipa-metapkg`, and included 9.5V PPS (`sc8551`) fast-charging DTOs.
  - Added `ov13b10` and `hi846` SoftISP helpers & sensor properties to `libcamera v0.7.2` (verified on Adreno `FD650` GPU SoftISP at `24 fps` front / `30 fps` rear).
- **Android Dual-Boot App (`PipaDualBootSwitcher.apk`, `io.pipa.dualboot`):**
  - Forked from [`capntrips/BootControl`](https://github.com/capntrips/BootControl) and upgraded with:
    - **Partition Size Calculator** (reads live `/sys/class/block/sda` + `userdata` geometry and exports `repartition_twrp.sh`).
    - **First-Boot Provisioner** (`pipa-firstboot.service` + `mkfs.ext4 -O ^orphan_file,^metadata_csum_seed` so rooted Android can set Fedora username, password, hostname, autologin, timezone, and Wi-Fi before first boot).
    - **In-App Slot B Flasher** (`boot.img`, `root.img`, and `dtbo_b` erase) + Quick Settings **Boot Fedora** tile and Android `boot_a`/`dtbo_a` backup.
- **Mainline `u-boot-pipa.img` & Unsplit ARM64 CI Releases:**
  - Fixed SM8250 `CONFIG_TEXT_BASE=0x80000000` (fixing blank boot hangs), tested on hardware with all 6 UFS LUNs, simple-framebuffer console, and Volume-button `bootmenu`.
  - GitHub Actions builds full unsplit release archives natively on `ubuntu-24.04-arm` (`pipa-fedora-45-gnome-*.zip`, `boot-gnome.img`, `u-boot-pipa.img`, `PipaDualBootSwitcher.apk`, and built RPMs).

---

### Flavors
- **Minimal GNOME Desktop** *(actively tested & recommended for tablet + dual-boot)*
- **Minimal KDE Plasma** / **KDE Plasma Mobile**
- **TTY with essentials** (run `./niri-install` for Niri / Hyprland + DankMaterialShell)
- **Common tools:** `fish` (default shell for `user`), `tuned` & `tuned-ppd`, `widevine-installer`.

#### [Installation Guide](./INSTALL.md) | [Dual-Boot Guide (Android + Fedora + U-Boot)](./DUALBOOT.md) | [Image Building Guide](./BUILD.md) | [DualBoot APK Docs](./dualboot-apk/README.md)

---

### Hardware Status (Verified on Xiaomi Pad 6 `pipa`)

| Feature | Status | Notes |
| --- | --- | --- |
| Display (`1800x2880 @ 120Hz`) | ✅️ | `msm_dpu` + GNOME Wayland rotation/scaling |
| GPU (`Adreno 650` / Mesa `FD650`) | ✅️ | OpenGL ES 3.2 (`Mesa 26.3.2`) + Iris V4L2 enc/dec |
| Touchscreen & Xiaomi Pen | ✅️ | `NVTCapacitiveTouchScreen` + `NVTCapacitivePen` |
| On-Screen Keyboard (Wayland) | ✅️ | `ibus` + `ibus-gtk4` included |
| Speakers (`aw88261` x4) & Mics | ✅️ | PipeWire + `alsa-ucm-conf-sm8250` |
| Wi-Fi (`ath11k_pci`) & Bluetooth | ✅️ | QCA6390 Wi-Fi 5GHz & UART Bluetooth `hci0` |
| Back Camera (`ov13b10`) | ✅️ | ~30 fps via Adreno `FD650` SoftISP (`cma=384M`) |
| Front Camera (`hi846`) | ✅️ | ~24 fps via Adreno `FD650` SoftISP (`cma=384M`) |
| Auto-Rotation & Light Sensor | ✅️ | `iio-sensor-proxy` + `hexagonrpcd-sdsp` (`ssc-accel`) |
| Charging & Battery Status | ✅️ | `upower` + USB-C `PD` / `PD_PPS` fast charging *(PC USB-A SDP is trickle-only)* |
| UFS & Sleep | ✅️ | Full UFS 3.1; `pipa-sensor-restart` hook on wake |

### Default Credentials (Stock Image)
- **Admin (`sudo`) user:** `user` / password `147147`
- **Root:** `root` / password `fedora`
- If provisioned through **Pipa DualBoot** or `/etc/pipa-firstboot.env`, your configured username, password, hostname, and Wi-Fi are applied automatically on first boot.

### Known Notes & Tips
- **High brightness / washed-out screen after rebooting from Linux back to HyperOS:** Press the Power button once to lock (screen off) and wake the screen — Android resets the `ktz8866` / DSI panel registers immediately.
- **Switching cameras rapidly (`-16 Device or resource busy`):** If `libcamera` / PipeWire fails to release `/dev/media0` between front/back camera streams, run `systemctl --user restart wireplumber`.
- Run `widevine-installer` for DRM playback in Firefox / Chromium *(Widevine CDM is neither modified nor pre-bundled)*.
- Visit [Pipa Linux Wiki](https://rr1111.github.io/pipa-linux-wiki) for general Pad 6 Linux notes.

## Related Projects
- [pipa-fedora-packages](https://github.com/Imtiaz-Official/pipa-fedora-packages) — Kernel, `libcamera`, and `pipa` RPM sources for this project
- [postmarketOS](https://wiki.postmarketos.org/wiki/Xiaomi_Pad_6_(xiaomi-pipa)) — pmOS for `pipa`
- [void-pipa](https://github.com/pipa-mainline/void-pipa) / [void-linux-pipa](https://github.com/userg0d/void-linux-pipa) — Void Linux for `pipa`
- [armtix-xiaomi-pipa](https://github.com/Neo10e/armtix-xiaomi-pipa) — ARMtix for `pipa`

## Credits & Contributions
- **[Imtiaz-Official](https://github.com/Imtiaz-Official)** — Fedora 45 GNOME fork & CI pipeline (`build-gnome-dualboot.yml`), `cma=384M` camera fix, `libcamera` `0.7.2` SoftISP `ov13b10`/`hi846` patches, `ibus` OSK fix, `ssc-accel` + `/mnt/vendor/persist/sensors/` auto-rotation fix, SM8250 U-Boot `TEXT_BASE` fix, `pipa-firstboot.service`, and `PipaDualBootSwitcher` (`Partition Calculator`, `First-Boot Config`, and `In-App Flasher`).
- **[rr1111](https://github.com/rr1111/pipa-fedora-builder-43)** — Fedora 43 base fork, `kernel-pipa`, `pipa-sound-conf`, and `pipa-linux-wiki`.
- **[timoxa0](https://github.com/timoxa0/pipa-fedora-builder)** — Original `pipa-fedora-builder` scripts.
- **[capntrips](https://github.com/capntrips/BootControl)** — Upstream `BootControl` Android base for `PipaDualBootSwitcher`.
- **[Pocketblue](https://github.com/pocketblue)** — COPR repos (`libssc`, `hexagonrpc`, `qbootctl`, `bootmac`, UCM packages).
- **[pipa-mainline](https://github.com/pipa-mainline/linux)** — Mainline Xiaomi Pad 6 kernel port (`adomerle`, `V1p0ll`, `Lukapanio`, `domin746826`, and contributors).
- **[nik012003](https://github.com/nik012003/nabu-fedora-builder)** — Original `nabu-fedora-builder` foundation.
- **[Fedora Linux](https://www.fedoraproject.org)** — Upstream OS packages.

*This project is not affiliated with Fedora Linux, Red Hat, or Xiaomi.*
