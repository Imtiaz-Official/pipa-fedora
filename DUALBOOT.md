# Dual-Boot Guide for Xiaomi Pad 6 (`pipa`) — Android + Fedora 45 GNOME

> [!WARNING]
> Repartitioning (`parted`) erases `userdata` (all Android data). Back up everything important, keep a Fastboot Stock ROM handy, and run commands one by one.

## Recommended Partition Layout (Magisk-Rooted Pad 6)

| Slot / Partition | OS / Role | Notes |
| --- | --- | --- |
| **Slot A (`boot_a` + `dtbo_a`)** | **Android (HyperOS / MIUI / Custom ROM)** | Keep Android OTA disabled so updates don't overwrite Slot B |
| **Slot B (`boot_b` + erased `dtbo_b`)** | **Fedora Linux 45 GNOME** (or `u-boot-pipa.img`) | Booted directly or via U-Boot |
| **`userdata` (shrunk)** | Android data | Sized as desired (e.g., half storage) |
| **`linux` (new ext4 partition)** | Fedora `root.img` | Remaining storage |
| **`esp` (optional 128 MB FAT16/32)** | Optional U-Boot / UEFI ESP | Recommended if you plan to test `u-boot-pipa.img` or UEFI later |

---

## Step 1: Backup Android Boot & DTBO Before Changing Anything

1. Install **`PipaDualBootSwitcher.apk`** from the GitHub Release onto your Magisk-rooted Android.
2. Open **Pipa DualBoot**, grant root, and tap **Backup Android Boot & DTBO** (saves `boot_a.img` and `dtbo_a.img` to `/sdcard/Download/PipaDualBoot/`), then copy them off to your PC.
3. Turn off automatic Android OTA updates in Settings.

---

## Step 2: One-Time Storage Repartition (via Temporary TWRP)

1. Boot to bootloader (**Volume Down + Power**) and temporarily boot `twrp.img` (`boot-rmux.img`):
   ```bash
   fastboot boot twrp.img
   ```
2. Push `parted` and inspect `/dev/block/sda`:
   ```bash
   adb push parted /tmp/parted
   adb shell chmod +x /tmp/parted
   adb shell /tmp/parted /dev/block/sda print
   ```
3. Note the exact `Start` and `End` of `userdata` (usually partition `34`, e.g. `11.1GB` to `253GB` on 256 GB models, or `125GB` on 128 GB models).
4. Inside `(parted)`:
   - Delete `userdata`: `rm 34`
   - Create smaller `userdata` (e.g., `11.1GB` to `153GB`): `mkpart userdata ext4 11.1GB 153GB`
   - *(Optional)* Create `esp` (`128MB`) for future U-Boot/UEFI experiments: `mkpart esp fat32 153GB 153.2GB` and `set 35 esp on`
   - Create `linux` for the rest of the disk: `mkpart linux ext4 153.2GB 253GB` *(adjust numbers & partition number to match your disk!)*
   - Verify names (`name 34 userdata`, `name 35 esp`, `name 36 linux`) and run `print` before `quit`.
5. Reboot back to Android once (`adb reboot`) and verify Android boots cleanly.

---

## Step 3: Flash Fedora 45 GNOME to Slot B

If you downloaded split release parts (`pipa-fedora-45-gnome.zip_part_*`), reassemble and unzip them first:
- **Linux / WSL:** `cat pipa-fedora-45-gnome.zip_part_* > pipa-fedora-45-gnome.zip && unzip pipa-fedora-45-gnome.zip`
- **Windows PowerShell:** `cmd /c copy /b pipa-fedora-45-gnome.zip_part_* pipa-fedora-45-gnome.zip` then extract `boot.img` and `root.img`.

Reboot to bootloader (`adb reboot bootloader`) and flash Slot B:
```bash
fastboot flash boot_b boot.img
fastboot flash linux root.img
fastboot erase dtbo_b
fastboot set_active b
fastboot reboot
```

*(Default login: user `user` / password `147147`; root password `fedora`.)*

---

## Step 4: Switching Between Android and Fedora

- **From Fedora $\rightarrow$ Android:** Open **Reboot to Android** in the GNOME app grid (or run `/usr/local/bin/pipa-switch-to-android`, which checks `qbootctl -b a` before running `qbootctl -s a && systemctl reboot`).
- **From Android $\rightarrow$ Fedora:** Open **Pipa DualBoot** (`io.pipa.dualboot`) or tap the **Boot Fedora** Quick Settings tile (verifies `/dev/block/by-name/linux` exists and Slot B is bootable before switching via `IBootControl` and rebooting).
- **Emergency / Fastboot recovery:** Hold **Volume Down + Power** and run `fastboot set_active a`.

---

## Optional: Testing Mainline `u-boot-pipa.img`

The GitHub Release also includes **`u-boot-pipa.img`** (built from upstream `u-boot` with `qcom_defconfig`, `qcom-phone.config`, `sm8250-xiaomi-pipa.dtb`, UFS, simple-framebuffer display, Volume-button `bootmenu`, UMS, and fastboot). You can test-boot it safely without flashing via:
```bash
fastboot boot u-boot-pipa.img
```
Hold **Volume Down** during boot to enter the on-screen U-Boot `bootmenu`.
