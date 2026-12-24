use crate::models::DeviceSnapshot;
use crate::partition::{assert_product_is_pipa, is_pipa_identifier};
use crate::release::download_file;
use crate::serial::{discover_serial_ports, PipaAgentClient};
use regex::Regex;
use std::collections::HashMap;
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::process::{Command, Output};
use std::time::{Duration, Instant};
use zip::ZipArchive;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

fn parse_fastboot_bool(val: &str) -> Option<bool> {
    match val.trim().to_ascii_lowercase().as_str() {
        "yes" | "true" | "1" => Some(true),
        "no" | "false" | "0" => Some(false),
        _ => None,
    }
}

fn run_hidden(bin: &str, args: &[&str]) -> Result<Output, String> {
    let mut cmd = Command::new(bin);
    cmd.args(args);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output().map_err(|e| format!("Failed running {}: {}", bin, e))
}

fn find_in_path(name: &str) -> Option<String> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let full = dir.join(name);
        if full.is_file() {
            return Some(full.to_string_lossy().to_string());
        }
    }
    None
}

#[cfg(windows)]
fn winreg_fastboot_driver_warning() -> String {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    if let Ok(usb) = hklm.open_subkey(r"SYSTEM\CurrentControlSet\Enum\USB") {
        for dev_id in usb.enum_keys().flatten() {
            let up = dev_id.to_ascii_uppercase();
            if !up.contains("VID_18D1&PID_D00D") && !up.contains("VID_2717") {
                continue;
            }
            if let Ok(vk) = usb.open_subkey(&dev_id) {
                for inst in vk.enum_keys().flatten() {
                    if let Ok(ik) = vk.open_subkey(&inst) {
                        let cfg: u32 = ik.get_value("ConfigFlags").unwrap_or(0);
                        let svc: String = ik.get_value("Service").unwrap_or_default();
                        if (cfg & 0x40) != 0 || (svc.is_empty() && up.contains("PID_D00D")) {
                            return "Fastboot USB driver missing (check Windows Update -> Optional Updates)".into();
                        }
                    }
                }
            }
        }
    }
    String::new()
}

#[cfg(not(windows))]
fn winreg_fastboot_driver_warning() -> String {
    String::new()
}

#[derive(Clone)]
pub struct ToolRunner {
    pub work_dir: PathBuf,
    pub adb: Option<String>,
    pub fastboot: Option<String>,
}

impl ToolRunner {
    pub fn new(work_dir: PathBuf) -> Self {
        let mut s = Self {
            work_dir,
            adb: None,
            fastboot: None,
        };
        s.refresh_tools();
        s
    }

    pub fn refresh_tools(&mut self) -> (Option<String>, Option<String>) {
        let exe = if cfg!(windows) { ".exe" } else { "" };
        let mut cand_dirs = vec![self.work_dir.join("tools").join("platform-tools")];
        if cfg!(windows) {
            if let Some(la) = std::env::var_os("LOCALAPPDATA") {
                cand_dirs.push(PathBuf::from(la).join("Android").join("Sdk").join("platform-tools"));
            }
            cand_dirs.push(PathBuf::from(r"C:\adb"));
        } else if let Some(home) = std::env::var_os("HOME") {
            cand_dirs.push(PathBuf::from(home).join("Android").join("Sdk").join("platform-tools"));
        }

        self.adb = find_in_path(&format!("adb{}", exe));
        self.fastboot = find_in_path(&format!("fastboot{}", exe));

        for d in cand_dirs {
            if self.adb.is_none() {
                let p = d.join(format!("adb{}", exe));
                if p.is_file() {
                    self.adb = Some(p.to_string_lossy().to_string());
                }
            }
            if self.fastboot.is_none() {
                let p = d.join(format!("fastboot{}", exe));
                if p.is_file() {
                    self.fastboot = Some(p.to_string_lossy().to_string());
                }
            }
        }
        (self.adb.clone(), self.fastboot.clone())
    }

    pub async fn ensure_platform_tools<F>(&mut self, mut progress_cb: F) -> Result<(String, String), String>
    where
        F: FnMut(u64, u64, f64),
    {
        self.refresh_tools();
        if let (Some(a), Some(f)) = (&self.adb, &self.fastboot) {
            return Ok((a.clone(), f.clone()));
        }

        let url = if cfg!(target_os = "windows") {
            "https://dl.google.com/android/repository/platform-tools-latest-windows.zip"
        } else if cfg!(target_os = "macos") {
            "https://dl.google.com/android/repository/platform-tools-latest-darwin.zip"
        } else {
            "https://dl.google.com/android/repository/platform-tools-latest-linux.zip"
        };

        let tools_dir = self.work_dir.join("tools");
        fs::create_dir_all(&tools_dir).map_err(|e| e.to_string())?;
        let zip_path = tools_dir.join("platform-tools.zip");

        download_file(url, &zip_path, |d, t, m| progress_cb(d, t, m)).await?;

        let f = File::open(&zip_path).map_err(|e| e.to_string())?;
        let mut za = ZipArchive::new(f).map_err(|e| e.to_string())?;
        for i in 0..za.len() {
            let mut entry = za.by_index(i).map_err(|e| e.to_string())?;
            let Some(rel) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
                continue;
            };
            let target = tools_dir.join(rel);
            if entry.is_dir() {
                fs::create_dir_all(&target).map_err(|e| e.to_string())?;
            } else {
                if let Some(p) = target.parent() {
                    fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
                let mut out = File::create(&target).map_err(|e| e.to_string())?;
                std::io::copy(&mut entry, &mut out).map_err(|e| e.to_string())?;
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let _ = fs::set_permissions(&target, fs::Permissions::from_mode(0o755));
                }
            }
        }
        let _ = fs::remove_file(&zip_path);

        self.refresh_tools();
        match (&self.adb, &self.fastboot) {
            (Some(a), Some(f)) => Ok((a.clone(), f.clone())),
            _ => Err("Failed locating adb/fastboot after extracting Platform Tools.".into()),
        }
    }

    pub fn adb_devices_detailed(&self) -> Vec<HashMap<String, String>> {
        let Some(adb) = &self.adb else {
            return Vec::new();
        };
        let Ok(out) = run_hidden(adb, &["devices", "-l"]) else {
            return Vec::new();
        };
        let stdout = String::from_utf8_lossy(&out.stdout);
        let mut devs = Vec::new();
        for line in stdout.lines().skip(1) {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('*') {
                continue;
            }
            let parts: Vec<&str> = trimmed.split_whitespace().collect();
            if parts.len() < 2 {
                continue;
            }
            let mut m = HashMap::new();
            m.insert("serial".into(), parts[0].into());
            m.insert("state".into(), parts[1].into());
            for tok in &parts[2..] {
                if let Some((k, v)) = tok.split_once(':') {
                    m.insert(k.to_string(), v.to_string());
                }
            }
            devs.push(m);
        }
        devs
    }

    pub fn adb_devices(&self) -> Vec<String> {
        self.adb_devices_detailed()
            .into_iter()
            .filter(|d| d.get("state").map(|s| s == "device").unwrap_or(false))
            .filter_map(|d| d.get("serial").cloned())
            .collect()
    }

    pub fn adb_battery_pct(&self) -> Option<u8> {
        let adb = self.adb.as_ref()?;
        let out = run_hidden(adb, &["shell", "dumpsys", "battery"]).ok()?;
        let txt = String::from_utf8_lossy(&out.stdout);
        for line in txt.lines() {
            let t = line.trim();
            if let Some(rest) = t.strip_prefix("level:") {
                if let Ok(v) = rest.trim().parse::<u8>() {
                    return Some(v);
                }
            }
        }
        None
    }

    pub fn fastboot_devices(&self) -> Vec<String> {
        let Some(fb) = &self.fastboot else {
            return Vec::new();
        };
        let Ok(out) = run_hidden(fb, &["devices"]) else {
            return Vec::new();
        };
        let stdout = String::from_utf8_lossy(&out.stdout);
        let mut devs = Vec::new();
        for line in stdout.lines() {
            let parts: Vec<&str> = line.trim().split_whitespace().collect();
            if parts.len() >= 2 && parts[1].to_ascii_lowercase().contains("fastboot") {
                devs.push(parts[0].to_string());
            }
        }
        devs
    }

    pub fn fastboot_getvar(&self, var: &str) -> String {
        let Some(fb) = &self.fastboot else {
            return String::new();
        };
        let Ok(out) = run_hidden(fb, &["getvar", var]) else {
            return String::new();
        };
        let combined = format!(
            "{}\n{}",
            String::from_utf8_lossy(&out.stdout),
            String::from_utf8_lossy(&out.stderr)
        );
        let pat = format!(r"(?i)^\s*{}\s*:\s*(.*)$", regex::escape(var));
        let re = Regex::new(&pat).unwrap();
        for line in combined.lines() {
            if let Some(cap) = re.captures(line) {
                return cap[1].trim().to_string();
            }
        }
        String::new()
    }

    pub fn verify_pipa_fastboot(&self) -> Result<String, String> {
        let prod = self.fastboot_getvar("product");
        assert_product_is_pipa(&prod)?;
        Ok(self.fastboot_getvar("current-slot"))
    }

    pub fn verify_bootloader_unlocked(&self) -> Result<(), String> {
        if self.fastboot_devices().is_empty() {
            return Ok(());
        }
        let unlocked = self.fastboot_getvar("unlocked");
        match unlocked.trim().to_ascii_lowercase().as_str() {
            "no" | "false" | "0" => Err(
                "Bootloader is LOCKED (unlocked=no). Unlock Xiaomi Pad 6 bootloader via Mi Unlock before proceeding."
                    .into(),
            ),
            _ => Ok(()),
        }
    }

    pub fn check_adb_battery_min(&self, min_pct: u8) -> Result<(), String> {
        if !self.adb_devices().is_empty() {
            if let Some(pct) = self.adb_battery_pct() {
                if pct < min_pct {
                    return Err(format!(
                        "Battery is {}% (below {}% minimum). Charge your Pad 6 before repartitioning or flashing.",
                        pct, min_pct
                    ));
                }
            }
        }
        Ok(())
    }

    pub fn detect_snapshot(
        &mut self,
        fb_cache: &mut HashMap<String, (String, String, Option<bool>)>,
    ) -> DeviceSnapshot {
        self.refresh_tools();
        let mut snap = DeviceSnapshot {
            mode: "none".into(),
            adb_state: "none".into(),
            adb_path: self.adb.clone(),
            fastboot_path: self.fastboot.clone(),
            headline: "No tablet detected".into(),
            detail: "Connect Xiaomi Pad 6 via USB data cable".into(),
            hint: "Enable USB Debugging in Android, or hold Volume Down + Power for Fastboot.".into(),
            ..Default::default()
        };

        let ports = discover_serial_ports(false);
        if let Some(p) = ports.first() {
            snap.serial_port = p.clone();
        }

        let fb = self.fastboot_devices();
        let adb_all = self.adb_devices_detailed();

        if let Some(ser) = fb.first() {
            snap.fastboot_serial = ser.clone();
            let (prod, slot, unlocked) = if let Some(cached) = fb_cache.get(ser) {
                cached.clone()
            } else {
                let p = self.fastboot_getvar("product");
                let s = self.fastboot_getvar("current-slot");
                let u = parse_fastboot_bool(&self.fastboot_getvar("unlocked"));
                if !p.is_empty() {
                    fb_cache.insert(ser.clone(), (p.clone(), s.clone(), u));
                }
                (p, s, u)
            };
            snap.fastboot_product = prod.clone();
            snap.fastboot_slot = slot.clone();
            snap.fastboot_unlocked = unlocked;
            if !prod.is_empty() && !is_pipa_identifier(&prod) {
                snap.mode = "wrong_device".into();
                snap.headline = format!("Wrong Device ({})", prod);
                snap.detail = format!("Fastboot {} · expected pipa", ser);
                snap.hint = "Disconnect non-pipa devices before proceeding.".into();
            } else {
                snap.mode = "fastboot".into();
                let slot_txt = if slot.is_empty() {
                    String::new()
                } else {
                    format!(" · Slot {}", slot.to_ascii_uppercase())
                };
                snap.headline = format!("Fastboot · Xiaomi Pad 6{}", slot_txt);
                snap.detail = format!(
                    "Serial {} · product={}",
                    ser,
                    if prod.is_empty() { "pipa" } else { &prod }
                );
                snap.hint = if unlocked == Some(false) {
                    "WARNING: Bootloader is LOCKED (unlocked=no). Unlock Xiaomi Pad 6 bootloader via Mi Unlock before flashing or booting.".into()
                } else {
                    "Ready! You can probe/backup or flash directly from Fastboot.".into()
                };
            }
            return snap;
        }

        if !snap.serial_port.is_empty() {
            snap.mode = "installer".into();
            snap.headline = format!("Pipa Installer Active ({})", snap.serial_port);
            snap.detail = "Zero-TWRP USB Gadget (VID_0525)".into();
            snap.hint = "RAM-only installer running on Pad 6 — ready for probe, backup, repartition, or provision.".into();
            return snap;
        }

        if let Some(d) = adb_all.first() {
            let ser = d.get("serial").cloned().unwrap_or_default();
            let st = d.get("state").cloned().unwrap_or_default();
            let prod = d.get("product").cloned().unwrap_or_default();
            let dev = d.get("device").cloned().unwrap_or_default();
            let model = d.get("model").cloned().unwrap_or_default();
            snap.adb_serial = ser.clone();
            snap.adb_state = st.clone();
            snap.adb_product = if !dev.is_empty() { dev.clone() } else { prod.clone() };
            snap.adb_model = model.clone();

            if st == "device" {
                let id_check = if !dev.is_empty() { &dev } else { &prod };
                if !id_check.is_empty() && !(is_pipa_identifier(&dev) || is_pipa_identifier(&prod)) {
                    snap.mode = "wrong_device".into();
                    snap.headline = format!("Wrong ADB Device ({})", id_check);
                    snap.detail = format!("{} (expected pipa)", if model.is_empty() { &ser } else { &model });
                    snap.hint = "Disconnect other Android devices so only Xiaomi Pad 6 is connected.".into();
                } else {
                    snap.mode = "adb".into();
                    snap.battery_pct = self.adb_battery_pct();
                    snap.headline = format!("Android ADB · Pad 6 ({})", ser);
                    let bat_str = snap
                        .battery_pct
                        .map(|b| format!(" · {}% Battery", b))
                        .unwrap_or_default();
                    snap.detail = format!(
                        "{} ({}){}",
                        if model.is_empty() { "23043RP34G" } else { &model },
                        if !prod.is_empty() { &prod } else { "pipa" },
                        bat_str
                    );
                    snap.hint = "Connected cleanly! Ready for Probe, Backup, Flash, or APK install.".into();
                }
            } else if st == "unauthorized" {
                snap.mode = "adb_unauth".into();
                snap.headline = "ADB Unauthorized".into();
                snap.detail = format!("Serial {} awaiting USB debugging trust", ser);
                snap.hint = "Unlock tablet screen and tap 'Allow USB Debugging' (Always allow).".into();
            } else {
                snap.mode = "adb_offline".into();
                snap.headline = format!("ADB {} ({})", st, ser);
                snap.detail = "Reconnect USB cable or toggle USB Debugging".into();
                snap.hint = "Or hold Volume Down + Power to boot straight into Fastboot.".into();
            }
            return snap;
        }

        let drv = winreg_fastboot_driver_warning();
        if !drv.is_empty() {
            snap.mode = "driver_issue".into();
            snap.driver_warning = drv.clone();
            snap.headline = "USB Driver Needed".into();
            snap.detail = drv;
            snap.hint = "Open Windows Update -> Advanced options -> Optional updates and install Google/Xiaomi Bootloader Interface.".into();
        }
        snap
    }

    pub fn reboot_adb_to_bootloader(&self) -> Result<(), String> {
        let adb = self.adb.as_ref().ok_or("adb not found")?;
        let out = run_hidden(adb, &["reboot", "bootloader"])?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
        Ok(())
    }

    pub fn wait_for_fastboot(&self, timeout_secs: u64) -> Result<String, String> {
        let deadline = Instant::now() + Duration::from_secs(timeout_secs);
        while Instant::now() < deadline {
            let devs = self.fastboot_devices();
            if let Some(d) = devs.first() {
                return Ok(d.clone());
            }
            std::thread::sleep(Duration::from_millis(800));
        }
        Err("Tablet not detected in Fastboot mode. Hold Volume Down + Power until FASTBOOT appears.".into())
    }

    pub fn fastboot_set_active(&self, slot: &str) -> Result<(), String> {
        let fb = self.fastboot.as_ref().ok_or("fastboot not found")?;
        let out = run_hidden(fb, &["set_active", slot])?;
        if !out.status.success() {
            return Err(format!(
                "fastboot set_active {} failed: {}",
                slot,
                String::from_utf8_lossy(&out.stderr).trim()
            ));
        }
        Ok(())
    }

    pub fn fastboot_erase(&self, part: &str) -> Result<(), String> {
        let fb = self.fastboot.as_ref().ok_or("fastboot not found")?;
        let out = run_hidden(fb, &["erase", part])?;
        if !out.status.success() {
            return Err(format!(
                "fastboot erase {} failed: {}",
                part,
                String::from_utf8_lossy(&out.stderr).trim()
            ));
        }
        Ok(())
    }

    pub fn fastboot_flash(&self, part: &str, img: &Path) -> Result<(), String> {
        let fb = self.fastboot.as_ref().ok_or("fastboot not found")?;
        let img_str = img.to_string_lossy().to_string();
        let out = run_hidden(fb, &["flash", part, &img_str])?;
        if !out.status.success() {
            return Err(format!(
                "fastboot flash {} failed: {}",
                part,
                String::from_utf8_lossy(&out.stderr).trim()
            ));
        }
        Ok(())
    }

    pub fn fastboot_reboot(&self) -> Result<(), String> {
        let fb = self.fastboot.as_ref().ok_or("fastboot not found")?;
        let _ = run_hidden(fb, &["reboot"])?;
        Ok(())
    }

    pub fn fastboot_boot_ram<F>(&self, boot_img: &Path, allow_erase_dtbo_b: bool, mut log: F) -> Result<(), String>
    where
        F: FnMut(&str, &str),
    {
        let fb = self.fastboot.as_ref().ok_or("fastboot not found")?;
        let slot = self.verify_pipa_fastboot()?;
        log(
            "OK",
            &format!(
                "Verified Xiaomi Pad 6 (product=pipa, current-slot={})",
                if slot.is_empty() { "?" } else { &slot }
            ),
        );
        if !slot.is_empty() && !slot.eq_ignore_ascii_case("b") {
            log(
                "INFO",
                &format!(
                    "Switching temporarily from Slot '{}' to Slot B for mainline RAM boot (Slot A Android untouched)...",
                    slot
                ),
            );
            self.fastboot_set_active("b")?;
        }

        let img_str = boot_img.to_string_lossy().to_string();
        log("INFO", &format!("Booting RAM-only {}...", boot_img.file_name().unwrap_or_default().to_string_lossy()));
        let out = run_hidden(fb, &["boot", &img_str])?;
        if !out.status.success() {
            return Err(format!(
                "fastboot boot failed: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            ));
        }

        if allow_erase_dtbo_b {
            let t0 = Instant::now();
            while t0.elapsed() < Duration::from_secs(11) {
                if !discover_serial_ports(false).is_empty() {
                    return Ok(());
                }
                if t0.elapsed() >= Duration::from_secs(6)
                    && !self.fastboot_devices().is_empty()
                    && !self.fastboot_getvar("product").is_empty()
                {
                    log("WARN", "Stock dtbo_b prevented mainline boot; clearing dtbo_b (Slot B only) & retrying...");
                    self.fastboot_erase("dtbo_b")?;
                    self.fastboot_set_active("b")?;
                    let out2 = run_hidden(fb, &["boot", &img_str])?;
                    if !out2.status.success() {
                        return Err(format!(
                            "fastboot boot retry failed: {}",
                            String::from_utf8_lossy(&out2.stderr).trim()
                        ));
                    }
                    return Ok(());
                }
                std::thread::sleep(Duration::from_millis(800));
            }
        }
        Ok(())
    }

    pub fn wait_for_agent(&self, timeout_secs: u64) -> Result<String, String> {
        let deadline = Instant::now() + Duration::from_secs(timeout_secs);
        while Instant::now() < deadline {
            for port in discover_serial_ports(true) {
                if let Ok(mut cli) = PipaAgentClient::connect(&port) {
                    if cli.ping(2).is_ok() {
                        return Ok(port);
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(900));
        }
        Err("Installer USB serial port did not appear. Check USB data cable.".into())
    }

    pub fn adb_install_apk(&self, apk: &Path) -> Result<(), String> {
        let adb = self.adb.as_ref().ok_or("adb not found")?;
        let s = apk.to_string_lossy().to_string();
        let out = run_hidden(adb, &["install", "-r", &s])?;
        if !out.status.success() {
            return Err(format!(
                "adb install failed: {}",
                String::from_utf8_lossy(&out.stderr).trim()
            ));
        }
        Ok(())
    }

    pub fn fix_hyperos_brightness(&self) -> Result<(), String> {
        let adb = self.adb.as_ref().ok_or("adb not found")?;
        if self.adb_devices().is_empty() {
            return Err("No Android device connected via ADB.".into());
        }
        run_hidden(adb, &["shell", "input", "keyevent", "KEYCODE_WAKEUP"])?;
        std::thread::sleep(Duration::from_millis(500));
        run_hidden(adb, &["shell", "input", "keyevent", "KEYCODE_SLEEP"])?;
        std::thread::sleep(Duration::from_millis(2800));
        run_hidden(adb, &["shell", "input", "keyevent", "KEYCODE_WAKEUP"])?;
        Ok(())
    }
}
