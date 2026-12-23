# Dual-Boot Guide for Xiaomi Pad 6 (`pipa`) — Android + Fedora 45 GNOME

> [!WARNING]
> Repartitioning (`parted`) erases `userdata` (all Android data). Back up everything important, keep a Fastboot Stock ROM handy, and verify partition numbers before running commands.

## Recommended Partition Layout (Magisk / KernelSU-Rooted Pad 6)

| Slot / Partition | OS / Role | Notes |
| --- | --- | --- |
| **Slot A (`boot_a` + `dtbo_a`)** | **Android (HyperOS / MIUI / Custom ROM)** | Disable Android OTA updates so updates don't overwrite Slot B |
| **Slot B (`boot_b` + erased `dtbo_b`)** | **Fedora Linux 45 GNOME** (or `u-boot-pipa.img`) | Booted directly or via U-Boot |
| **`userdata` (shrunk)** | Android data | Sized using the in-app Partition Calculator |
| **`linux` (new ext4 partition)** | Fedora `root.img` | Remaining storage |
| **`esp` (optional 128 MB FAT32)** | Optional U-Boot / UEFI ESP | Recommended if you plan to test `u-boot-pipa.img` later |

---

## Step 1: Backup Android Boot & DTBO Before Changing Anything

1. Install **`PipaDualBootSwitcher.apk`** from the [GitHub Release](https://github.com/Imtiaz-Official/pipa-fedora-builder-45/releases) onto your rooted Android tablet.
2. Open **Pipa DualBoot**, grant Superuser root access, and tap **Backup Android Boot & DTBO** (saves `boot_a.img` and `dtbo_a.img` to `/sdcard/Download/PipaDualBoot/`), then copy them off to your PC.
3. Turn off automatic Android OTA updates in Settings.

---

## Step 2: Plan & Repartition Storage (via Temporary TWRP)

1. In **Pipa DualBoot -> Fedora Setup & Provisioner**, open the **Partition Size Calculator**:
   - It reads your live UFS disk (`sda` size & `userdata` start sector), lets you pick the Android / Fedora split (e.g. `128 GB` Android + remaining GB Linux, optional `128 MB` `esp`), and exports `/sdcard/Download/PipaDualBoot/repartition_twrp.sh`.
2. Boot to bootloader (**Volume Down + Power**) and temporarily boot `twrp.img` (`boot-rmux.img`):
   ```bash
   fastboot boot twrp.img
   ```
3. Run your exported `repartition_twrp.sh` (or run `parted /dev/block/sda` manually to resize partition `34` `userdata`, optional `esp`, and `linux`), then reboot back to Android once and verify Android boots cleanly.

---

## Step 3: Flash Fedora 45 GNOME to Slot B (In-App or Fastboot)

Download and unzip the full release archive (`pipa-fedora-45-gnome-*.zip`) to get `boot.img` and `root.img`.

### Option A — In-App Flasher & First-Boot Setup (from Android)
1. Copy `boot.img` and `root.img` to `/sdcard/Download/PipaDualBoot/`.
2. In **Pipa DualBoot -> Fedora Setup**:
   - Select your **Username**, **Password**, **Hostname**, **Timezone**, **Autologin**, and optional **Wi-Fi SSID/Password** -> tap **Save First-Boot Config** (writes `/etc/pipa-firstboot.env` directly onto `linux` partition, applied and removed automatically on first boot by `pipa-firstboot.service` along with `resize2fs`).
   - Tap **Flash Slot B** to flash `boot_b`, `linux`, and clear `dtbo_b`.

### Option B — Fastboot from PC
```bash
adb reboot bootloader
fastboot flash boot_b boot.img
fastboot flash linux root.img
fastboot erase dtbo_b
fastboot set_active b
fastboot reboot
```

*(If not pre-configured in-app, default login is `user` / `147147`, root `fedora`.)*

---

## Step 4: Switching Between Android and Fedora

- **From Fedora $\rightarrow$ Android:** Open **Reboot to Android** in the GNOME app grid (or run `/usr/local/bin/pipa-switch-to-android`, which checks `qbootctl -b a` before running `qbootctl -s a && systemctl reboot`).
  - *Display tip:* If HyperOS boots with overly bright/washed contrast right after Linux, press Power once to lock (screen off) and wake the screen to reset the panel registers.
- **From Android $\rightarrow$ Fedora:** Open **Pipa DualBoot** (`io.pipa.dualboot`) or tap the **Boot Fedora** Quick Settings tile (verifies `/dev/block/by-name/linux` exists and Slot B is bootable before switching via `IBootControl` and rebooting).
- **Emergency / Fastboot recovery:** Hold **Volume Down + Power** and run `fastboot set_active a`.

---

## Optional: Testing Mainline `u-boot-pipa.img`

Each GitHub Release also includes **`u-boot-pipa.img`** (built from upstream `u-boot` with `qcom_defconfig`, `qcom-phone.config`, `sm8250-xiaomi-pipa.dtb`, `TEXT_BASE=0x80000000`, all 6 UFS LUNs, simple-framebuffer display, Volume-button `bootmenu`, UMS, and fastboot). Test-boot safely without flashing via:
```bash
fastboot boot u-boot-pipa.img
```
Hold **Volume Down** during boot to open the on-screen U-Boot `bootmenu`.
