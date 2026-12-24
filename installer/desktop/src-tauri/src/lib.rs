pub mod device;
pub mod models;
pub mod partition;
pub mod release;
pub mod serial;

use crate::device::ToolRunner;
use crate::models::{
    BackupFileResult, BackupSummary, DeviceSnapshot, FirstBootConfig, LatestReleaseMeta,
    LocalReleaseAssets, LogEvent, ProbeInfo, ProgressEvent, RepartitionPlan,
};
use crate::partition::{
    build_firstboot_env, compute_repartition_plan, detect_pc_iana_timezone,
};
use crate::release::{
    auto_scan_pc_assets, discover_local_assets, download_file, extract_fedora_images,
    fetch_latest_release,
};
use crate::serial::{discover_serial_ports, PipaAgentClient};
use chrono::Local;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};

pub struct AppState {
    pub work_dir: PathBuf,
    pub exe_dir: Option<PathBuf>,
    pub fb_cache: Mutex<HashMap<String, (String, String)>>,
    pub agent_port: Mutex<Option<String>>,
    pub last_probe: Mutex<Option<ProbeInfo>>,
    pub last_backup_dir: Mutex<Option<String>>,
}

impl AppState {
    pub fn new() -> Self {
        let work_dir = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
        let exe_dir = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.to_path_buf()));
        Self {
            work_dir,
            exe_dir,
            fb_cache: Mutex::new(HashMap::new()),
            agent_port: Mutex::new(None),
            last_probe: Mutex::new(None),
            last_backup_dir: Mutex::new(None),
        }
    }
}

fn emit_log(app: &AppHandle, level: &str, msg: &str) {
    let _ = app.emit(
        "pipa://log",
        LogEvent {
            level: level.to_string(),
            message: msg.to_string(),
            timestamp: Local::now().format("%H:%M:%S").to_string(),
        },
    );
}

fn emit_progress(
    app: &AppHandle,
    percent: f64,
    message: &str,
    speed_mbps: Option<f64>,
    eta_secs: Option<u64>,
) {
    let _ = app.emit(
        "pipa://progress",
        ProgressEvent {
            percent: percent.clamp(0.0, 100.0),
            message: message.to_string(),
            speed_mbps,
            eta_secs,
        },
    );
}

#[tauri::command]
async fn get_device_snapshot(state: State<'_, Arc<AppState>>) -> Result<DeviceSnapshot, String> {
    let st = state.inner().clone();
    tokio::task::spawn_blocking(move || {
        let mut runner = ToolRunner::new(st.work_dir.clone());
        let mut cache = st.fb_cache.lock().map_err(|e| e.to_string())?;
        Ok(runner.detect_snapshot(&mut cache))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn get_pc_timezone() -> String {
    detect_pc_iana_timezone()
}

#[tauri::command]
fn scan_local_assets(
    selected_path: Option<String>,
    state: State<'_, Arc<AppState>>,
) -> LocalReleaseAssets {
    if let Some(p) = selected_path {
        let trimmed = p.trim();
        if !trimmed.is_empty() {
            return discover_local_assets(
                Some(&PathBuf::from(trimmed)),
                state.exe_dir.as_deref(),
            );
        }
    }
    auto_scan_pc_assets(&state.work_dir, state.exe_dir.as_deref())
}

#[tauri::command]
async fn query_latest_release() -> Result<LatestReleaseMeta, String> {
    fetch_latest_release().await
}

#[tauri::command]
async fn download_latest_release(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<LocalReleaseAssets, String> {
    emit_log(&app, "INFO", "Querying latest release from GitHub...");
    emit_progress(&app, 2.0, "Fetching release metadata...", None, None);
    let rel = fetch_latest_release().await?;
    emit_log(&app, "OK", &format!("Found release: {}", rel.tag_name));

    let dl_dir = state.work_dir.join("downloads").join(&rel.tag_name);
    std::fs::create_dir_all(&dl_dir).map_err(|e| e.to_string())?;

    let wanted: Vec<_> = rel
        .assets
        .into_iter()
        .filter(|a| {
            let low = a.name.to_ascii_lowercase();
            (low.starts_with("pipa-fedora-")
                && (low.ends_with(".zip") || low.ends_with(".tar.zst"))
                && !low.contains("installer"))
                || a.name == "pipa-installer-boot.img"
                || a.name == "PipaDualBootSwitcher.apk"
        })
        .collect();

    if wanted.is_empty() {
        return Err(format!("No matching release assets found in {}", rel.tag_name));
    }

    for asset in wanted {
        let dest = dl_dir.join(&asset.name);
        if dest.is_file()
            && asset.size > 0
            && std::fs::metadata(&dest).map(|m| m.len()).unwrap_or(0) == asset.size
        {
            emit_log(&app, "OK", &format!("Already downloaded: {}", asset.name));
            continue;
        }
        emit_log(
            &app,
            "INFO",
            &format!(
                "Downloading {} ({:.1} MiB)...",
                asset.name,
                asset.size as f64 / 1_048_576.0
            ),
        );
        let name_clone = asset.name.clone();
        download_file(&asset.url, &dest, |done, total, mbps| {
            let pct = if total > 0 {
                (done as f64 / total as f64) * 100.0
            } else {
                0.0
            };
            let eta = if mbps > 0.05 && total > done {
                Some(((total - done) as f64 / 1_048_576.0 / mbps) as u64)
            } else {
                None
            };
            emit_progress(
                &app,
                pct,
                &format!(
                    "Downloading {} ({:.1}/{:.1} MiB)",
                    name_clone,
                    done as f64 / 1_048_576.0,
                    total as f64 / 1_048_576.0
                ),
                Some(mbps),
                eta,
            );
        })
        .await?;
        emit_log(&app, "OK", &format!("Downloaded {}", asset.name));
    }

    emit_progress(&app, 100.0, &format!("Release {} ready!", rel.tag_name), None, None);
    Ok(discover_local_assets(Some(&dl_dir), state.exe_dir.as_deref()))
}

#[tauri::command]
async fn install_platform_tools(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(String, String), String> {
    emit_log(&app, "INFO", "Checking / downloading Google Android Platform Tools...");
    let mut runner = ToolRunner::new(state.work_dir.clone());
    let (adb, fb) = runner
        .ensure_platform_tools(|done, total, mbps| {
            let pct = if total > 0 {
                (done as f64 / total as f64) * 100.0
            } else {
                50.0
            };
            emit_progress(&app, pct, "Downloading Google Platform Tools...", Some(mbps), None);
        })
        .await?;
    emit_log(&app, "OK", &format!("Platform Tools ready: {}", fb));
    emit_progress(&app, 100.0, "Platform Tools installed.", None, None);
    Ok((adb, fb))
}

fn connect_or_boot_sync(
    app: &AppHandle,
    state: &AppState,
    installer_boot_path: Option<&str>,
) -> Result<(String, ProbeInfo), String> {
    emit_progress(app, 10.0, "Checking for active Pipa Installer USB link...", None, None);
    for port in discover_serial_ports(false) {
        if let Ok(mut cli) = PipaAgentClient::connect(&port) {
            if let Ok(pong) = cli.ping(1) {
                emit_log(app, "OK", &format!("Installer agent active on {}: {}", port, pong));
                let info = cli.probe()?;
                *state.agent_port.lock().unwrap() = Some(port.clone());
                *state.last_probe.lock().unwrap() = Some(info.clone());
                emit_progress(app, 100.0, &format!("Probed {:.1} GiB UFS.", info.disk_gib), None, None);
                return Ok((port, info));
            }
        }
    }

    let runner = ToolRunner::new(state.work_dir.clone());
    if runner.adb.is_none() || runner.fastboot.is_none() {
        return Err("Platform Tools (adb/fastboot) not found. Click 'Install Tools' in Step 1 first.".into());
    }

    if runner.fastboot_devices().is_empty() {
        if !runner.adb_devices().is_empty() {
            emit_progress(app, 25.0, "Rebooting Android tablet into Fastboot...", None, None);
            emit_log(app, "INFO", "Rebooting tablet from Android into Fastboot...");
            runner.reboot_adb_to_bootloader()?;
        } else {
            emit_progress(app, 25.0, "Waiting for Fastboot (hold Vol Down + Power)...", None, None);
        }
        runner.wait_for_fastboot(45)?;
    }

    let boot_str = installer_boot_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "pipa-installer-boot.img not selected or found in Step 1.".to_string())?;
    let boot_path = PathBuf::from(boot_str);
    if !boot_path.is_file() {
        return Err(format!("Installer boot image not found: {}", boot_str));
    }

    emit_progress(app, 50.0, "Booting RAM-only pipa-installer-boot.img...", None, None);
    runner.fastboot_boot_ram(&boot_path, true, |lvl, msg| emit_log(app, lvl, msg))?;

    emit_progress(app, 75.0, "Waiting for USB serial handshake...", None, None);
    let port = runner.wait_for_agent(45)?;
    emit_log(app, "OK", &format!("Connected to installer agent on {}", port));

    let mut cli = PipaAgentClient::connect(&port)?;
    let info = cli.probe()?;
    *state.agent_port.lock().unwrap() = Some(port.clone());
    *state.last_probe.lock().unwrap() = Some(info.clone());
    emit_progress(
        app,
        100.0,
        &format!("Probed {:.1} GiB UFS ({} partitions).", info.disk_gib, info.partitions.len()),
        None,
        None,
    );
    Ok((port, info))
}

#[tauri::command]
async fn probe_tablet(
    installer_boot_path: Option<String>,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(String, ProbeInfo), String> {
    let st = state.inner().clone();
    tokio::task::spawn_blocking(move || {
        connect_or_boot_sync(&app, &st, installer_boot_path.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn run_backup(
    installer_boot_path: Option<String>,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<BackupSummary, String> {
    let st = state.inner().clone();
    tokio::task::spawn_blocking(move || {
        let port = {
            let cur = st.agent_port.lock().unwrap().clone();
            if let Some(p) = cur.filter(|p| PipaAgentClient::connect(p).and_then(|mut c| c.ping(1)).is_ok()) {
                p
            } else {
                connect_or_boot_sync(&app, &st, installer_boot_path.as_deref())?.0
            }
        };

        let ts = Local::now().format("%Y%m%d-%H%M%S").to_string();
        let bdir = st.work_dir.join("pipa-backups").join(&ts);
        std::fs::create_dir_all(&bdir).map_err(|e| e.to_string())?;

        let mut cli = PipaAgentClient::connect(&port)?;
        let targets = [
            ("gpt_sda", "gpt_sda.bin", 0.0, 10.0),
            ("dtbo_a", "dtbo_a.img", 10.0, 30.0),
            ("boot_a", "boot_a.img", 30.0, 100.0),
        ];

        let mut results = Vec::new();
        for (target, fname, s_pct, e_pct) in targets {
            emit_log(&app, "INFO", &format!("Backing up {} -> {}...", target, fname));
            let dest = bdir.join(fname);
            let (nbytes, sha) = cli.backup(target, &dest, |done, total, mbps| {
                let frac = if total > 0 { done as f64 / total as f64 } else { 1.0 };
                let pct = s_pct + frac * (e_pct - s_pct);
                emit_progress(
                    &app,
                    pct,
                    &format!(
                        "Backing up {} ({:.1}/{:.1} MiB)",
                        fname,
                        done as f64 / 1_048_576.0,
                        total as f64 / 1_048_576.0
                    ),
                    Some(mbps),
                    None,
                );
            })?;
            emit_log(
                &app,
                "OK",
                &format!("Verified {}: {} bytes | SHA-256 {}...", fname, nbytes, &sha[..16]),
            );
            results.push(BackupFileResult {
                file_name: fname.to_string(),
                bytes: nbytes,
                sha256: sha,
            });
        }

        let manifest_path = bdir.join("manifest.json");
        let manifest_json = serde_json::to_string_pretty(&results).map_err(|e| e.to_string())?;
        std::fs::write(&manifest_path, manifest_json).map_err(|e| e.to_string())?;

        let dir_str = bdir.to_string_lossy().to_string();
        *st.last_backup_dir.lock().unwrap() = Some(dir_str.clone());
        emit_progress(&app, 100.0, &format!("All 3 backups verified in {}", dir_str), None, None);

        Ok(BackupSummary {
            dir: dir_str,
            files: results,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn preview_repartition_plan(
    fedora_gib: u64,
    include_esp: bool,
    state: State<'_, Arc<AppState>>,
) -> Result<RepartitionPlan, String> {
    let guard = state.last_probe.lock().map_err(|e| e.to_string())?;
    let probe = guard
        .as_ref()
        .ok_or_else(|| "Probe tablet in Step 2 first.".to_string())?;
    compute_repartition_plan(probe, fedora_gib, include_esp)
}

#[tauri::command]
async fn execute_repartition(
    fedora_gib: u64,
    include_esp: bool,
    confirm_token: String,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<ProbeInfo, String> {
    if confirm_token.trim() != "REPARTITION" {
        return Err("Type REPARTITION in uppercase to confirm wiping userdata.".into());
    }
    let st = state.inner().clone();
    tokio::task::spawn_blocking(move || {
        let port = st
            .agent_port
            .lock()
            .unwrap()
            .clone()
            .ok_or_else(|| "Connect & probe tablet in Step 2 first.".to_string())?;

        emit_progress(&app, 25.0, "Running exact 1 MiB-aligned sgdisk repartition...", None, None);
        let mut cli = PipaAgentClient::connect(&port)?;
        let res = cli.repartition(fedora_gib, include_esp, "PIPA_WIPE_USERDATA")?;
        emit_log(&app, "OK", &format!("Repartition succeeded: {}", res));

        let new_probe = cli.probe()?;
        *st.last_probe.lock().unwrap() = Some(new_probe.clone());
        emit_progress(
            &app,
            100.0,
            "Repartition complete! Boot Android once to format smaller userdata.",
            None,
            None,
        );
        Ok(new_probe)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn validate_firstboot_config(cfg: FirstBootConfig) -> Result<String, String> {
    build_firstboot_env(&cfg)
}

#[tauri::command]
async fn flash_and_provision(
    assets: LocalReleaseAssets,
    cfg: FirstBootConfig,
    dry_run: bool,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let env_text = build_firstboot_env(&cfg)?;

    if dry_run {
        emit_log(&app, "INFO", "[DRY-RUN] Validated /etc/pipa-firstboot.env:");
        for line in env_text.lines() {
            let safe = if line.starts_with("PIPA_PASSWORD=")
                || line.starts_with("PIPA_ROOT_PASSWORD=")
                || line.starts_with("PIPA_WIFI_PASS=")
            {
                let k = line.split('=').next().unwrap_or("");
                format!("{}='***'", k)
            } else {
                line.to_string()
            };
            emit_log(&app, "INFO", &format!("  {}", safe));
        }
        emit_log(&app, "INFO", "[DRY-RUN] Plan: fastboot verify pipa -> flash boot_b -> flash linux -> erase dtbo_b -> provision -> set_active b -> reboot");
        emit_progress(&app, 100.0, "Dry-run validation complete (zero writes made).", None, None);
        return Ok(());
    }

    let st = state.inner().clone();
    tokio::task::spawn_blocking(move || {
        let runner = ToolRunner::new(st.work_dir.clone());
        if runner.adb.is_none() || runner.fastboot.is_none() {
            return Err("Platform Tools missing. Install in Step 1 first.".into());
        }

        emit_progress(&app, 5.0, "Extracting boot.img & root.img...", None, None);
        let extract_dir = st.work_dir.join("extracted");
        let (boot_img, root_img) = extract_fedora_images(&assets, &extract_dir, |name, done, total| {
            let pct = 5.0 + (done as f64 / total.max(1) as f64) * 18.0;
            emit_progress(
                &app,
                pct,
                &format!(
                    "Extracting {} ({:.1}/{:.1} MiB)...",
                    name,
                    done as f64 / 1_048_576.0,
                    total as f64 / 1_048_576.0
                ),
                None,
                None,
            );
        })?;
        emit_log(&app, "OK", &format!("Images ready: {} & {}", boot_img.display(), root_img.display()));

        // Reboot out of RAM installer or Android into Fastboot
        let cur_port = st.agent_port.lock().unwrap().clone();
        if let Some(p) = cur_port {
            if let Ok(mut cli) = PipaAgentClient::connect(&p) {
                let _ = cli.reboot("bootloader");
            }
            *st.agent_port.lock().unwrap() = None;
        }
        if runner.fastboot_devices().is_empty() && !runner.adb_devices().is_empty() {
            runner.reboot_adb_to_bootloader()?;
        }
        emit_progress(&app, 26.0, "Waiting for Fastboot...", None, None);
        runner.wait_for_fastboot(45)?;
        runner.verify_pipa_fastboot()?;

        emit_progress(&app, 32.0, "Flashing boot_b...", None, None);
        emit_log(&app, "INFO", "Flashing boot_b...");
        runner.fastboot_flash("boot_b", &boot_img)?;
        emit_log(&app, "OK", "Flashed boot_b.");

        emit_progress(&app, 48.0, "Flashing linux (root.img — 2-4 min)...", None, None);
        emit_log(&app, "INFO", "Flashing linux (root.img)...");
        runner.fastboot_flash("linux", &root_img)?;
        emit_log(&app, "OK", "Flashed linux.");

        emit_progress(&app, 74.0, "Clearing dtbo_b...", None, None);
        runner.fastboot_erase("dtbo_b")?;
        emit_log(&app, "OK", "Erased dtbo_b.");

        if let Some(ib) = &assets.installer_boot_img {
            let ibp = PathBuf::from(&ib.path);
            if ibp.is_file() {
                emit_progress(&app, 82.0, "Booting installer RAM image to provision account & Wi-Fi...", None, None);
                runner.fastboot_boot_ram(&ibp, false, |lvl, msg| emit_log(&app, lvl, msg))?;
                let port = runner.wait_for_agent(45)?;
                let mut cli = PipaAgentClient::connect(&port)?;
                let res = cli.provision(&env_text)?;
                emit_log(&app, "OK", &format!("Provisioned /etc/pipa-firstboot.env ({})", res));
                let _ = cli.reboot("bootloader");
                emit_progress(&app, 93.0, "Returning to Fastboot to activate Slot B...", None, None);
                runner.wait_for_fastboot(45)?;
            }
        }

        emit_progress(&app, 97.0, "Setting Active Slot B & booting Fedora 45 GNOME...", None, None);
        runner.fastboot_set_active("b")?;
        runner.fastboot_reboot()?;
        emit_progress(&app, 100.0, "Done! Xiaomi Pad 6 is booting Fedora 45 GNOME.", None, None);
        emit_log(&app, "OK", "All done! Welcome to Fedora 45 GNOME on Xiaomi Pad 6.");
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn restore_android_slot_a(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<String, String> {
    let st = state.inner().clone();
    tokio::task::spawn_blocking(move || {
        let runner = ToolRunner::new(st.work_dir.clone());
        emit_progress(&app, 12.0, "Checking tablet mode & current slot...", None, None);

        if runner.fastboot_devices().is_empty()
            && discover_serial_ports(false).is_empty()
            && !runner.adb_devices().is_empty()
        {
            if let Some(adb) = &runner.adb {
                let mut cmd = std::process::Command::new(adb);
                cmd.args(["shell", "getprop", "ro.boot.slot_suffix"]);
                #[cfg(windows)]
                {
                    use std::os::windows::process::CommandExt;
                    cmd.creation_flags(0x08000000);
                }
                if let Ok(out) = cmd.output() {
                    if String::from_utf8_lossy(&out.stdout).trim().eq_ignore_ascii_case("_a") {
                        emit_log(&app, "OK", "Tablet is already booted on Android (Slot A).");
                        emit_progress(&app, 100.0, "Already on Android (Slot A).", None, None);
                        return Ok("Already on Android (Slot A).".into());
                    }
                }
            }
        }

        let ports = discover_serial_ports(false);
        for p in ports {
            if let Ok(mut cli) = PipaAgentClient::connect(&p) {
                emit_progress(&app, 32.0, &format!("Rebooting installer ({}) to Fastboot...", p), None, None);
                let _ = cli.reboot("bootloader");
                *st.agent_port.lock().unwrap() = None;
                break;
            }
        }

        if runner.fastboot_devices().is_empty() && !runner.adb_devices().is_empty() {
            emit_progress(&app, 35.0, "Rebooting Android into Fastboot...", None, None);
            runner.reboot_adb_to_bootloader()?;
        }

        emit_progress(&app, 58.0, "Waiting for Fastboot...", None, None);
        runner.wait_for_fastboot(45)?;
        runner.verify_pipa_fastboot()?;
        emit_progress(&app, 82.0, "Setting active slot to A...", None, None);
        runner.fastboot_set_active("a")?;
        emit_progress(&app, 95.0, "Rebooting into HyperOS Android (Slot A)...", None, None);
        runner.fastboot_reboot()?;
        emit_log(&app, "OK", "Switched active slot to A and rebooting into Android.");
        emit_progress(&app, 100.0, "Switched to Android (Slot A).", None, None);
        Ok("Switched to Android (Slot A).".into())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn fix_brightness_adb(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let st = state.inner().clone();
    tokio::task::spawn_blocking(move || {
        let runner = ToolRunner::new(st.work_dir.clone());
        emit_log(&app, "INFO", "Sending 3s display Sleep/Wake reset over ADB...");
        emit_progress(&app, 35.0, "Resetting HyperOS DSI panel registers...", None, None);
        runner.fix_hyperos_brightness()?;
        emit_log(&app, "OK", "HyperOS panel brightness reset complete.");
        emit_progress(&app, 100.0, "Panel brightness reset complete.", None, None);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn install_dualboot_apk(
    apk_path: String,
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<(), String> {
    let st = state.inner().clone();
    tokio::task::spawn_blocking(move || {
        let runner = ToolRunner::new(st.work_dir.clone());
        if runner.adb_devices().is_empty() {
            return Err("No Android device detected via ADB. Boot Android with USB Debugging enabled.".into());
        }
        let p = PathBuf::from(&apk_path);
        emit_log(&app, "INFO", &format!("Installing {} via ADB...", p.file_name().unwrap_or_default().to_string_lossy()));
        emit_progress(&app, 45.0, "Installing PipaDualBootSwitcher.apk...", None, None);
        runner.adb_install_apk(&p)?;
        emit_log(&app, "OK", "Installed PipaDualBootSwitcher.apk cleanly!");
        emit_progress(&app, 100.0, "DualBoot APK installed.", None, None);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = Arc::new(AppState::new());
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            get_device_snapshot,
            get_pc_timezone,
            scan_local_assets,
            query_latest_release,
            download_latest_release,
            install_platform_tools,
            probe_tablet,
            run_backup,
            preview_repartition_plan,
            execute_repartition,
            validate_firstboot_config,
            flash_and_provision,
            restore_android_slot_a,
            fix_brightness_adb,
            install_dualboot_apk,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pipa Dual-Boot Studio");
}
