# Building Fedora Images (`pipa-fedora-builder-45`)

## Automated GitHub Actions Build (Recommended)

Run the **`Build Fedora 45 GNOME + Kernel + U-Boot + DualBoot APK`** workflow (`workflow_dispatch` in `.github/workflows/build-gnome-dualboot.yml`) on `ubuntu-24.04-arm`. It builds:
- `kernel-pipa` + `libcamera` + `pipa-metapkg` RPMs from [`Imtiaz-Official/pipa-fedora-packages`](https://github.com/Imtiaz-Official/pipa-fedora-packages)
- `u-boot-pipa.img` (`TEXT_BASE=0x80000000`)
- `PipaDualBootSwitcher.apk` (`dualboot-apk/`)
- Full Fedora 45 GNOME `root.img` + `boot.img` zip archive and publishes them as a GitHub Release.

---

## Local Docker Build

### 1. Clone the Repository
```bash
git clone https://github.com/Imtiaz-Official/pipa-fedora-builder-45
cd pipa-fedora-builder-45
```

### 2. Build the Builder Container
```bash
docker build -t 'pipa-fedora-builder-45' .
```

### 3. Run the Image Build
```bash
docker run --privileged --rm -v "$(pwd)"/images:/build/images -v "/dev:/dev" pipa-fedora-builder-45 <desktop-arg>
```
Replace `<desktop-arg>` with one of:
- `gnome` *(Fedora 45 Minimal GNOME — tested on hardware)*
- `plasma` *(default if omitted or unrecognized)*
- `plasma-mobile`
- `tty`
- `custom` *(uses `mkosi.profiles/custom.conf`)*

See [INSTALL.md](./INSTALL.md) and [DUALBOOT.md](./DUALBOOT.md) for flashing instructions.

### Building Notes
- Building takes ~20–30 minutes depending on hardware and network speed.
- `qemu-user-static` (binfmt_misc `aarch64`) is required when building on an `x86_64` host.
- `mkfs.ext4` disables `orphan_file` and `metadata_csum_seed` (`-O ^orphan_file,^metadata_csum_seed`) so rooted Android 4.19 kernels can also mount `linux` RW for first-boot provisioning.
