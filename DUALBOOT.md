# Dual-Boot Guide for Xiaomi Pad 6 (`pipa`) — Android + Fedora 45 GNOME

> [!IMPORTANT]
> **Prerequisites (cannot be automated):**
> 1. Your Xiaomi Pad 6 bootloader must already be **unlocked** (via Xiaomi Mi Unlock).
> 2. **Back up personal Android files** (photos, documents, WhatsApp, etc.) to your PC or cloud **once** before first-time repartitioning. Android's `userdata` partition is encrypted F2FS and must be recreated once to make space for Fedora's `linux` partition. Future Fedora updates and OS switches **never** touch your Android data.

---

## Which Release Files Do I Need?

Visit the [Latest Release](https://github.com/Imtiaz-Official/pipa-fedora-builder-45/releases/latest) page. You do **not** need every file:

| Release File | Needed? | What It Is For |
| --- | --- | --- |
| **`PipaDualBootStudio-Windows-Portable.exe`** *(or `.AppImage` / `.deb` on Linux)* | **Yes (Best — Zero Setup)** | Native Tauri v2 + React GPU-rendered Desktop App (no Python required!) |
| **`PipaDualBoot-Installer.zip`** | **Alternative / Companion** | Cross-platform Python GUI + CLI (`install-dualboot.bat` / `.sh`) + Zero-TWRP `pipa-installer-boot.img` |
| **`pipa-installer-boot.img`** | **Required by Installer** | RAM-only Zero-TWRP installer kernel image (`~18 MiB`) — also included inside `PipaDualBoot-Installer.zip` |
| **`pipa-fedora-45-gnome-*.zip`** | **Optional pre-download** | Full Fedora 45 GNOME image (`boot.img` + `root.img`). The Studio app can **either use your already-downloaded file** or auto-download it for you. |
| **`PipaDualBootSwitcher.apk`** | **Recommended** | Android app (`io.pipa.dualboot`) for 1-tap switching between Android & Fedora (requires Magisk / KernelSU root) |
| **`u-boot-pipa.img`** | Optional | Mainline U-Boot for testing (`fastboot boot u-boot-pipa.img`) |
| `*.rpm`, `boot-gnome.img` | Ignore | Individual kernel / libcamera RPM packages for developers & advanced users |

---

## Partition Layout

| Slot / Partition | OS / Role | Notes |
| --- | --- | --- |
| **Slot A (`boot_a` + `dtbo_a`)** | **Android (HyperOS / MIUI / Custom ROM)** | Keep Android OTA updates disabled so Slot B is not overwritten |
| **Slot B (`boot_b` + erased `dtbo_b`)** | **Fedora Linux 45 GNOME** | Booted directly via Slot B (or via U-Boot) |
| **`userdata` (shrunk, 1 MiB aligned)** | Android data | Exact start LBA preserved (`sda34`) |
| **`esp` (optional 128 MiB FAT32)** | Optional U-Boot / UEFI ESP | Recommended if you plan to use `u-boot-pipa.img` |
| **`linux` (ext4)** | Fedora 45 rootfs (`root.img`) | Automatically expanded via `resize2fs` on first boot |

---

## Path A (Recommended): Pipa Dual-Boot Studio (1-Click Zero-TWRP)

**No TWRP, no manual `parted` commands, and works even on unrooted Android!**

1. Download **`PipaDualBootStudio-Windows-Portable.exe`** (or `.AppImage` on Linux) + **`pipa-installer-boot.img`** (or **`PipaDualBoot-Installer.zip`**) from the [Latest Release](https://github.com/Imtiaz-Official/pipa-fedora-builder-45/releases/latest).
2. Double-click **`PipaDualBootStudio-Windows-Portable.exe`** (zero Python setup required — or use **`install-dualboot.bat`** / **`./install-dualboot.sh`** for the lightweight Python fallback).
3. Follow the 5-step studio wizard:
   - **Step 1 — Device & Release:**
     - If you **already downloaded** `pipa-fedora-45-gnome-*.zip`, select **"Use Already-Downloaded Local Release"** and click **Browse Zip...** or **Browse Folder...**.
     - Otherwise choose **"Auto-Download Latest Release from GitHub"**.
     - If `adb` / `fastboot` are missing, click **Auto-Install Platform Tools** (downloads Google's official zip automatically).
   - **Step 2 — Probe & Mandatory Safety Backup:**
     - Connects to your tablet (verifying `product == pipa`), boots RAM-only **`pipa-installer-boot.img`** without modifying flash, reads your exact UFS partition table, and saves **SHA-256 verified backups** of `gpt_sda.bin`, `dtbo_a.img`, and `boot_a.img` to `./pipa-backups/<timestamp>/`.
   - **Step 3 — Visual Storage Split:**
     - If a `linux` partition **already exists**, the wizard automatically enters **Safe Update Mode** and skips repartitioning (Android data 100% untouched).
     - On first-time dual-boot, drag the slider to choose your Android / Fedora split (e.g. `64 GiB` or `96 GiB` Fedora + optional `128 MiB ESP`), type `REPARTITION`, and let `sgdisk` create the exact 1 MiB-aligned partitions. Then boot Android once so Android formats the smaller `userdata`.
   - **Step 4 — Fedora Account & Wi-Fi:**
     - Choose your Linux **Username**, **Password**, **Root Password**, **Hostname** (`pipa-fedora`), **Timezone**, **GNOME Auto-Login**, and optional **Wi-Fi SSID & Password**.
   - **Step 5 — Flash & Boot:**
     - Extracts `boot.img` and `root.img`, flashes `boot_b`, flashes `linux`, erases `dtbo_b`, writes `/etc/pipa-firstboot.env` onto `linux`, sets Active Slot `b`, and reboots straight into **Fedora 45 GNOME**!

### Advanced CLI Flags (`pipa-dualboot.py`)

```bash
python3 installer/pipa-dualboot.py --probe-only            # Read-only UFS GPT probe (zero writes)
python3 installer/pipa-dualboot.py --backup-only           # SHA-256 verified PC backup only
python3 installer/pipa-dualboot.py --dry-run               # Preview commands without writing anything
python3 installer/pipa-dualboot.py --restore-android       # Immediately switch back to Android Slot A
python3 installer/pipa-dualboot.py --cli --local-path ...  # Headless terminal wizard
```

---

## Path B (Alternative): In-App Android Dual-Boot (`PipaDualBootSwitcher.apk`)

For rooted (Magisk / KernelSU) users who prefer managing updates directly on the tablet:

1. Install **`PipaDualBootSwitcher.apk`** on Android and grant Superuser permission.
2. Open **Pipa DualBoot** and tap **Backup Android Boot & DTBO** (saves `boot_a.img` and `dtbo_a.img` to `/sdcard/Download/PipaDualBoot/`).
3. In **Fedora Setup & Provisioner**, use the **Partition Size Calculator** to export `/sdcard/Download/PipaDualBoot/repartition_twrp.sh`.
4. **CRITICAL:** Copy the entire `/sdcard/Download/PipaDualBoot/` folder (`boot_a.img`, `dtbo_a.img`, `repartition_twrp.sh`) to your **PC** before booting TWRP — formatting `userdata` wipes `/sdcard`!
5. Boot TWRP temporarily (`fastboot boot twrp.img`), run `repartition_twrp.sh`, and boot Android once.
6. Copy `boot.img` and `root.img` to `/sdcard/Download/PipaDualBoot/`, configure your Fedora account/Wi-Fi in-app, and tap **Flash Slot B**.

---

## Switching Between Android and Fedora

- **Fedora $\rightarrow$ Android:** Open **Reboot to Android** in the GNOME app grid (or run `/usr/local/bin/pipa-switch-to-android`, which verifies Slot A via `qbootctl -b a` before switching and rebooting).
  - **HyperOS Display Tip:** If HyperOS boots with washed-out / overly bright contrast immediately after leaving mainline Linux, press the **Power button once to turn the screen off**, then wake it — this resets the DSI panel registers immediately.
- **Android $\rightarrow$ Fedora:** Open **Pipa DualBoot** (`io.pipa.dualboot`) or tap the **Boot Fedora** Quick Settings tile (checks `/dev/block/by-name/linux` and Slot B health before switching via `IBootControl`).

---

## Path C: Emergency Recovery (Always Works)

Your Android installation lives safely on **Slot A (`boot_a` + `dtbo_a`)** and is never overwritten by Fedora flashing.

1. Hold **Volume Down + Power** until the **FASTBOOT** logo appears.
2. Click **Restore Android (Slot A)** in the PC Wizard sidebar, OR run:
   ```bash
   fastboot set_active a
   fastboot reboot
   ```
3. To restore your backed-up Android boot/DTBO images from `./pipa-backups/<timestamp>/`:
   ```bash
   fastboot flash boot_a boot_a.img
   fastboot flash dtbo_a dtbo_a.img
   fastboot set_active a
   fastboot reboot
   ```

---

## Optional: Testing Mainline `u-boot-pipa.img`

Every release includes **`u-boot-pipa.img`** (mainline U-Boot for `qcom/sm8250-xiaomi-pipa` with `TEXT_BASE=0x80000000`, all 6 UFS LUNs, simple-framebuffer display, Volume-button `bootmenu`, UMS, and fastboot). Test safely in RAM without flashing:

```bash
fastboot boot u-boot-pipa.img
```

Hold **Volume Down** during boot to open the on-screen U-Boot `bootmenu`.
