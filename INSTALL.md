# Installation Guide (`pipa`)

For full dual-boot instructions (recommended for keeping HyperOS/Android on Slot A and Fedora 45 GNOME on Slot B using **`PipaDualBootSwitcher.apk`**), see **[DUALBOOT.md](./DUALBOOT.md)**.

---

<details>
  <summary><strong>Dual-Boot Installation (Slot A Android + Slot B Fedora 45 — Tested)</strong></summary>

1. Install **`PipaDualBootSwitcher.apk`** on your rooted Android tablet and back up `boot_a.img` + `dtbo_a.img`.
2. Use the app's **Partition Size Calculator** (or `parted` inside temporary TWRP) to shrink `userdata` and create `linux` (and optional `esp`).
   - Keep Android OTA updates disabled so OTA doesn't overwrite Slot B.
3. Either use **Pipa DualBoot -> Flash Slot B** + **First-Boot Provisioner** directly from Android, **or** flash via Fastboot from PC:

```bash
fastboot flash boot_b boot.img
fastboot flash linux root.img
fastboot erase dtbo_b
fastboot set_active b
fastboot reboot
```

4. Switch back to Android anytime via **Reboot to Android** (`pipa-switch-to-android` / `qbootctl -s a`), and switch back to Fedora via the **Boot Fedora** app or Quick Settings tile.

</details>

<details>
  <summary><strong>Single-Boot Installation (Replaces Android `userdata`)</strong></summary>

> [!WARNING]
> Single-boot flashes `root.img` onto `userdata` and erases all Android data.

1. Reboot into bootloader (**Volume Down + Power**):
```bash
fastboot flash boot_ab boot.img
fastboot flash userdata root.img
fastboot erase dtbo
fastboot reboot
```

</details>
