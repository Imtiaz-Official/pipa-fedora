use crate::models::ProbeInfo;
use crate::partition::parse_probe_lines;
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use flate2::read::GzDecoder;
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::ffi::OsStr;
#[cfg(windows)]
use std::os::windows::ffi::OsStrExt;

pub fn unpack_chunk_header(hdr: &[u8]) -> Result<(usize, u32), String> {
    if hdr.len() != 10 || &hdr[0..2] != b"CK" {
        return Err(format!("Invalid chunk header: {:?}", hdr));
    }
    let len = u32::from_be_bytes([hdr[2], hdr[3], hdr[4], hdr[5]]) as usize;
    let crc = u32::from_be_bytes([hdr[6], hdr[7], hdr[8], hdr[9]]);
    Ok((len, crc))
}

#[cfg(windows)]
pub fn discover_serial_ports(include_generic_usb: bool) -> Vec<String> {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let mut gadget_ports: Vec<String> = Vec::new();
    let mut active_usbser: Vec<String> = Vec::new();
    let mut active_all: HashSet<String> = HashSet::new();

    if let Ok(usb_key) = hklm.open_subkey(r"SYSTEM\CurrentControlSet\Enum\USB") {
        for dev_id in usb_key.enum_keys().flatten() {
            if !dev_id.to_ascii_uppercase().contains("VID_0525") {
                continue;
            }
            if let Ok(vid_key) = usb_key.open_subkey(&dev_id) {
                for inst_id in vid_key.enum_keys().flatten() {
                    if let Ok(dp) = vid_key.open_subkey(format!(r"{}\Device Parameters", inst_id)) {
                        if let Ok(port_name) = dp.get_value::<String, _>("PortName") {
                            if port_name.to_ascii_uppercase().starts_with("COM")
                                && !gadget_ports.contains(&port_name)
                            {
                                gadget_ports.push(port_name);
                            }
                        }
                    }
                }
            }
        }
    }

    if let Ok(sc) = hklm.open_subkey(r"HARDWARE\DEVICEMAP\SERIALCOMM") {
        for (dev_name, val) in sc.enum_values().flatten() {
            let port_val = val.to_string();
            if port_val.is_empty() {
                continue;
            }
            active_all.insert(port_val.clone());
            let dlow = dev_name.to_ascii_lowercase();
            if dlow.contains("bthmodem") {
                continue;
            }
            if dlow.contains("usbser") {
                active_usbser.push(port_val);
            }
        }
    }

    gadget_ports.retain(|p| active_all.contains(p));
    if include_generic_usb {
        for p in active_usbser {
            if !gadget_ports.contains(&p) {
                gadget_ports.push(p);
            }
        }
    }
    gadget_ports
}

#[cfg(unix)]
pub fn discover_serial_ports(include_generic_usb: bool) -> Vec<String> {
    if cfg!(target_os = "macos") {
        let mut ports = Vec::new();
        if let Ok(entries) = fs::read_dir("/dev") {
            for e in entries.flatten() {
                let name = e.file_name().to_string_lossy().to_string();
                if name.starts_with("cu.usbmodem") {
                    ports.push(format!("/dev/{}", name));
                }
            }
        }
        ports.sort();
        return ports;
    }

    let mut verified = Vec::new();
    let mut generic = Vec::new();
    if let Ok(entries) = fs::read_dir("/dev") {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if !name.starts_with("ttyACM") {
                continue;
            }
            let dev_path = format!("/dev/{}", name);
            let vid_path = format!("/sys/class/tty/{}/device/../idVendor", name);
            if let Ok(vid) = fs::read_to_string(&vid_path) {
                if vid.trim().eq_ignore_ascii_case("0525") {
                    verified.push(dev_path);
                    continue;
                }
            }
            generic.push(dev_path);
        }
    }
    verified.sort();
    generic.sort();
    if include_generic_usb || verified.is_empty() {
        verified.extend(generic);
    }
    verified
}

// ============================================================================
// Native Cross-Platform Serial Transport
// ============================================================================

#[cfg(windows)]
pub struct SerialPort {
    port: String,
    handle: windows_sys::Win32::Foundation::HANDLE,
}

#[cfg(windows)]
unsafe impl Send for SerialPort {}

#[cfg(windows)]
impl SerialPort {
    pub fn open(port: &str) -> Result<Self, String> {
        use windows_sys::Win32::Foundation::{GetLastError, GENERIC_READ, GENERIC_WRITE, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::Storage::FileSystem::{CreateFileW, OPEN_EXISTING};
        use windows_sys::Win32::Devices::Communication::{
            GetCommState, PurgeComm, SetCommState, SetCommTimeouts, SetupComm, COMMTIMEOUTS, DCB,
            PURGE_RXABORT, PURGE_RXCLEAR, PURGE_TXABORT, PURGE_TXCLEAR,
        };

        let full = if port.starts_with(r"\\.\") {
            port.to_string()
        } else {
            format!(r"\\.\{}", port)
        };
        let wide: Vec<u16> = OsStr::new(&full)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let h = unsafe {
            CreateFileW(
                wide.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                0,
                std::ptr::null(),
                OPEN_EXISTING,
                0,
                std::ptr::null_mut(),
            )
        };
        if h.is_null() || h == INVALID_HANDLE_VALUE {
            let err = unsafe { GetLastError() };
            return Err(format!("Failed to open {} (Win32 error {})", port, err));
        }

        unsafe {
            let mut dcb: DCB = std::mem::zeroed();
            dcb.DCBlength = std::mem::size_of::<DCB>() as u32;
            GetCommState(h, &mut dcb);
            dcb.BaudRate = 115200;
            dcb.ByteSize = 8;
            dcb.Parity = 0;
            dcb.StopBits = 0;
            // fBinary=1, fDtrControl=1, fRtsControl=1
            dcb._bitfield = 0x0001 | (1 << 4) | (1 << 12);
            SetCommState(h, &dcb);

            let to = COMMTIMEOUTS {
                ReadIntervalTimeout: 50,
                ReadTotalTimeoutMultiplier: 0,
                ReadTotalTimeoutConstant: 250,
                WriteTotalTimeoutMultiplier: 0,
                WriteTotalTimeoutConstant: 5000,
            };
            SetCommTimeouts(h, &to);
            SetupComm(h, 65536, 65536);
            PurgeComm(h, PURGE_RXABORT | PURGE_RXCLEAR | PURGE_TXABORT | PURGE_TXCLEAR);
        }

        Ok(Self {
            port: port.to_string(),
            handle: h,
        })
    }

    pub fn write_all(&mut self, data: &[u8]) -> Result<(), String> {
        use windows_sys::Win32::Foundation::GetLastError;
        use windows_sys::Win32::Storage::FileSystem::WriteFile;

        let mut off = 0;
        while off < data.len() {
            let mut written = 0u32;
            let ok = unsafe {
                WriteFile(
                    self.handle,
                    data[off..].as_ptr(),
                    (data.len() - off) as u32,
                    &mut written,
                    std::ptr::null_mut(),
                )
            };
            if ok == 0 {
                let err = unsafe { GetLastError() };
                return Err(format!("WriteFile failed on {} (err={})", self.port, err));
            }
            if written == 0 {
                return Err(format!("WriteFile wrote 0 bytes on {}", self.port));
            }
            off += written as usize;
        }
        Ok(())
    }

    pub fn read_some(&mut self, max_bytes: usize, timeout: Duration) -> Result<Vec<u8>, String> {
        use windows_sys::Win32::Foundation::GetLastError;
        use windows_sys::Win32::Storage::FileSystem::ReadFile;
        use windows_sys::Win32::Devices::Communication::ClearCommError;

        let deadline = Instant::now() + timeout;
        let mut buf = vec![0u8; max_bytes];
        while Instant::now() < deadline {
            let mut errs = 0u32;
            let mut got = 0u32;
            unsafe { ClearCommError(self.handle, &mut errs, std::ptr::null_mut()) };
            let ok = unsafe {
                ReadFile(
                    self.handle,
                    buf.as_mut_ptr(),
                    max_bytes as u32,
                    &mut got,
                    std::ptr::null_mut(),
                )
            };
            if ok == 0 {
                let err = unsafe { GetLastError() };
                return Err(format!("ReadFile failed on {} (err={})", self.port, err));
            }
            if got > 0 {
                buf.truncate(got as usize);
                return Ok(buf);
            }
        }
        Ok(Vec::new())
    }
}

#[cfg(windows)]
impl Drop for SerialPort {
    fn drop(&mut self) {
        unsafe {
            windows_sys::Win32::Foundation::CloseHandle(self.handle);
        }
    }
}

#[cfg(unix)]
pub struct SerialPort {
    port: String,
    fd: libc::c_int,
}

#[cfg(unix)]
impl SerialPort {
    pub fn open(port: &str) -> Result<Self, String> {
        use std::ffi::CString;
        let cpath = CString::new(port).map_err(|e| e.to_string())?;
        let fd = unsafe { libc::open(cpath.as_ptr(), libc::O_RDWR | libc::O_NOCTTY | libc::O_NONBLOCK) };
        if fd < 0 {
            return Err(format!("Failed to open {}: {}", port, std::io::Error::last_os_error()));
        }
        unsafe {
            let mut t: libc::termios = std::mem::zeroed();
            libc::tcgetattr(fd, &mut t);
            libc::cfmakeraw(&mut t);
            t.c_cflag |= libc::CS8 | libc::CREAD | libc::CLOCAL;
            t.c_cc[libc::VMIN] = 0;
            t.c_cc[libc::VTIME] = 2;
            libc::tcsetattr(fd, libc::TCSANOW, &t);
            libc::tcflush(fd, libc::TCIOFLUSH);
        }
        Ok(Self {
            port: port.to_string(),
            fd,
        })
    }

    pub fn write_all(&mut self, data: &[u8]) -> Result<(), String> {
        let mut off = 0;
        while off < data.len() {
            let n = unsafe { libc::write(self.fd, data[off..].as_ptr() as *const _, data.len() - off) };
            if n < 0 {
                return Err(format!("write failed on {}: {}", self.port, std::io::Error::last_os_error()));
            }
            off += n as usize;
        }
        Ok(())
    }

    pub fn read_some(&mut self, max_bytes: usize, timeout: Duration) -> Result<Vec<u8>, String> {
        let deadline = Instant::now() + timeout;
        let mut buf = vec![0u8; max_bytes];
        while Instant::now() < deadline {
            let rem = deadline.saturating_duration_since(Instant::now());
            let wait_ms = rem.min(Duration::from_millis(250));
            let mut rfds: libc::fd_set = unsafe { std::mem::zeroed() };
            unsafe {
                libc::FD_ZERO(&mut rfds);
                libc::FD_SET(self.fd, &mut rfds);
            }
            let mut tv = libc::timeval {
                tv_sec: wait_ms.as_secs() as _,
                tv_usec: wait_ms.subsec_micros() as _,
            };
            let sel = unsafe { libc::select(self.fd + 1, &mut rfds, std::ptr::null_mut(), std::ptr::null_mut(), &mut tv) };
            if sel > 0 {
                let n = unsafe { libc::read(self.fd, buf.as_mut_ptr() as *mut _, max_bytes) };
                if n > 0 {
                    buf.truncate(n as usize);
                    return Ok(buf);
                }
            }
        }
        Ok(Vec::new())
    }
}

#[cfg(unix)]
impl Drop for SerialPort {
    fn drop(&mut self) {
        unsafe { libc::close(self.fd) };
    }
}

impl SerialPort {
    pub fn read_exact(&mut self, n: usize, timeout: Duration) -> Result<Vec<u8>, String> {
        let deadline = Instant::now() + timeout;
        let mut out = Vec::with_capacity(n);
        while out.len() < n {
            let rem = deadline.saturating_duration_since(Instant::now());
            if rem.is_zero() {
                return Err(format!(
                    "Timed out reading {} bytes from {} (got {})",
                    n,
                    self.port,
                    out.len()
                ));
            }
            let chunk = self.read_some(n - out.len(), rem.min(Duration::from_secs(1)))?;
            out.extend_from_slice(&chunk);
        }
        Ok(out)
    }

    pub fn read_line(&mut self, timeout: Duration) -> Result<String, String> {
        let deadline = Instant::now() + timeout;
        let mut buf = Vec::new();
        loop {
            let rem = deadline.saturating_duration_since(Instant::now());
            if rem.is_zero() {
                return Err(format!("Timed out waiting for line from {}", self.port));
            }
            let ch = self.read_some(1, rem.min(Duration::from_millis(500)))?;
            if ch.is_empty() {
                continue;
            }
            if ch[0] == b'\r' {
                continue;
            }
            if ch[0] == b'\n' {
                return Ok(String::from_utf8_lossy(&buf).to_string());
            }
            buf.push(ch[0]);
        }
    }

    pub fn drain(&mut self) {
        while let Ok(v) = self.read_some(4096, Duration::from_millis(50)) {
            if v.is_empty() {
                break;
            }
        }
    }
}

// ============================================================================
// High-Level Pipa Installer Agent Client
// ============================================================================

pub const RECLAIM_CONFIRM_TOKEN: &str = "PIPA_RESTORE_STOCK";

pub(crate) fn validate_reclaim_token(confirm_token: &str) -> Result<(), String> {
    if confirm_token != RECLAIM_CONFIRM_TOKEN {
        return Err(format!(
            "Refusing to send RECLAIM without {} token.",
            RECLAIM_CONFIRM_TOKEN
        ));
    }
    Ok(())
}

pub struct PipaAgentClient {
    ser: SerialPort,
}

impl PipaAgentClient {
    pub fn connect(port: &str) -> Result<Self, String> {
        Ok(Self {
            ser: SerialPort::open(port)?,
        })
    }

    pub fn ping(&mut self, retries: usize) -> Result<String, String> {
        for _ in 0..retries {
            self.ser.drain();
            self.ser.write_all(b"PING\n")?;
            if let Ok(line) = self.ser.read_line(Duration::from_millis(2500)) {
                if line.starts_with("OK PONG") {
                    return Ok(line);
                }
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        Err("No PIPA-INSTALLER response on serial port".into())
    }

    pub fn probe(&mut self) -> Result<ProbeInfo, String> {
        self.ser.drain();
        self.ser.write_all(b"PROBE\n")?;
        let mut lines = Vec::new();
        let mut started = false;
        let deadline = Instant::now() + Duration::from_secs(20);
        while Instant::now() < deadline {
            let line = self.ser.read_line(Duration::from_secs(5))?;
            if line == "BEGIN" {
                started = true;
                continue;
            }
            if line == "END" {
                break;
            }
            if started {
                lines.push(line);
            }
        }
        if !started {
            return Err("PROBE did not receive BEGIN/END block from installer agent.".into());
        }
        Ok(parse_probe_lines(&lines))
    }

    pub fn backup<F>(
        &mut self,
        target: &str,
        dest_file: &Path,
        mut progress_cb: F,
    ) -> Result<(u64, String), String>
    where
        F: FnMut(u64, u64, f64),
    {
        self.ser.drain();
        self.ser
            .write_all(format!("BACKUP {}\n", target).as_bytes())?;
        let hdr_line = self.ser.read_line(Duration::from_secs(30))?;
        if hdr_line.starts_with("ERR") {
            return Err(format!("Tablet refused BACKUP {}: {}", target, hdr_line));
        }
        let parts: Vec<&str> = hdr_line.split_whitespace().collect();
        if parts.len() < 5 || parts[0] != "STREAM_BEGIN" {
            return Err(format!("Unexpected BACKUP header: {:?}", hdr_line));
        }
        let expected_bytes = parts[2].parse::<u64>().unwrap_or(0);
        let expected_sha = parts[3].to_ascii_lowercase();
        if parts[4] != "gzip" {
            return Err(format!("Unsupported backup codec: {}", parts[4]));
        }

        if let Some(parent) = dest_file.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let part_path = dest_file.with_extension("part");

        // Receive all CRC32-verified compressed chunks into an in-memory buffer first
        // (<= boot_a compressed ~120 MB, dtbo_a ~10 MB) or stream straight into temp .gz
        let gz_path = dest_file.with_extension("gz.part");
        let mut gz_file = File::create(&gz_path).map_err(|e| e.to_string())?;

        self.ser.write_all(b"N")?;
        let t0 = Instant::now();
        let mut comp_total = 0u64;

        loop {
            let mut retries = 0usize;
            let (len, payload) = loop {
                let res = (|| -> Result<(usize, Vec<u8>), String> {
                    let hdr = self.ser.read_exact(10, Duration::from_secs(20))?;
                    let (l, exp_crc) = unpack_chunk_header(&hdr)?;
                    let pay = if l > 0 {
                        self.ser.read_exact(l, Duration::from_secs(20))?
                    } else {
                        Vec::new()
                    };
                    let act_crc = if l > 0 {
                        crc32fast::hash(&pay)
                    } else {
                        0
                    };
                    if act_crc != exp_crc {
                        return Err(format!(
                            "CRC mismatch (expected {:#x}, got {:#x})",
                            exp_crc, act_crc
                        ));
                    }
                    Ok((l, pay))
                })();

                match res {
                    Ok(v) => break v,
                    Err(e) => {
                        retries += 1;
                        if retries > 5 {
                            let _ = self.ser.write_all(b"A");
                            let _ = fs::remove_file(&gz_path);
                            return Err(format!("Backup transfer failed for {}: {}", target, e));
                        }
                        self.ser.drain();
                        self.ser.write_all(b"R")?;
                    }
                }
            };

            if len == 0 {
                break;
            }
            gz_file.write_all(&payload).map_err(|e| e.to_string())?;
            comp_total += len as u64;
            let elapsed = t0.elapsed().as_secs_f64().max(0.05);
            let mbps = (comp_total as f64 / 1_048_576.0) / elapsed;
            // Approximate raw progress before final decompress
            let est_raw = comp_total.min(expected_bytes);
            progress_cb(est_raw, expected_bytes.max(1), mbps);
            self.ser.write_all(b"N")?;
        }
        gz_file.flush().map_err(|e| e.to_string())?;
        drop(gz_file);

        // Decompress & compute exact SHA-256
        let gz_in = File::open(&gz_path).map_err(|e| e.to_string())?;
        let mut dec = GzDecoder::new(gz_in);
        let mut out_f = File::create(&part_path).map_err(|e| e.to_string())?;
        let mut hasher = Sha256::new();
        let mut raw_written = 0u64;
        let mut buf = [0u8; 65536];
        loop {
            let n = std::io::Read::read(&mut dec, &mut buf).map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            out_f.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            hasher.update(&buf[..n]);
            raw_written += n as u64;
        }
        out_f.flush().map_err(|e| e.to_string())?;
        drop(out_f);
        let _ = fs::remove_file(&gz_path);

        let actual_sha = format!("{:x}", hasher.finalize());
        if raw_written != expected_bytes || actual_sha != expected_sha {
            let _ = fs::remove_file(&part_path);
            return Err(format!(
                "SHA-256 verification failed for {}! bytes={}/{}, sha={} != {}",
                target,
                raw_written,
                expected_bytes,
                &actual_sha[..12.min(actual_sha.len())],
                &expected_sha[..12.min(expected_sha.len())]
            ));
        }

        fs::rename(&part_path, dest_file).map_err(|e| e.to_string())?;
        let elapsed = t0.elapsed().as_secs_f64().max(0.05);
        let raw_mbps = (raw_written as f64 / 1_048_576.0) / elapsed;
        progress_cb(raw_written, expected_bytes, raw_mbps);
        Ok((raw_written, actual_sha))
    }

    pub fn repartition(
        &mut self,
        fedora_gib: u64,
        include_esp: bool,
        confirm_token: &str,
    ) -> Result<String, String> {
        if confirm_token != "PIPA_WIPE_USERDATA" {
            return Err("Refusing to send REPART without PIPA_WIPE_USERDATA token.".into());
        }
        let esp_flag = if include_esp { 1 } else { 0 };
        self.ser.drain();
        self.ser.write_all(
            format!("REPART {} {} {}\n", fedora_gib, esp_flag, confirm_token).as_bytes(),
        )?;
        let reply = self.ser.read_line(Duration::from_secs(60))?;
        if !reply.starts_with("OK ") {
            return Err(format!("Repartition failed on tablet: {}", reply));
        }
        Ok(reply)
    }

    pub fn reclaim_stock_layout(&mut self, confirm_token: &str) -> Result<String, String> {
        validate_reclaim_token(confirm_token)?;
        self.ser.drain();
        self.ser
            .write_all(format!("RECLAIM {}\n", confirm_token).as_bytes())?;
        let reply = self.ser.read_line(Duration::from_secs(60))?;
        if !reply.starts_with("OK ") {
            return Err(format!("Stock layout reclaim failed on tablet: {}", reply));
        }
        Ok(reply)
    }

    pub fn provision(&mut self, env_content: &str) -> Result<String, String> {
        let b64 = B64.encode(env_content.as_bytes());
        self.ser.drain();
        self.ser
            .write_all(format!("PROVISION {}\n", b64).as_bytes())?;
        let reply = self.ser.read_line(Duration::from_secs(30))?;
        if !reply.starts_with("OK ") {
            return Err(format!("First-boot provisioning failed: {}", reply));
        }
        Ok(reply)
    }

    pub fn reboot(&mut self, mode: &str) -> Result<String, String> {
        self.ser.drain();
        self.ser
            .write_all(format!("REBOOT {}\n", mode).as_bytes())?;
        Ok(self
            .ser
            .read_line(Duration::from_secs(5))
            .unwrap_or_else(|_| format!("OK REBOOTING {}", mode)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_chunk_header_decode() {
        let payload = b"hello pipa backup";
        let crc = crc32fast::hash(payload);
        let mut hdr = Vec::from(&b"CK"[..]);
        hdr.extend_from_slice(&(payload.len() as u32).to_be_bytes());
        hdr.extend_from_slice(&crc.to_be_bytes());
        let (len, parsed) = unpack_chunk_header(&hdr).unwrap();
        assert_eq!(len, payload.len());
        assert_eq!(parsed, crc);
        assert!(unpack_chunk_header(b"BADHEADER!").is_err());
    }

    #[test]
    fn test_reclaim_stock_layout_requires_token() {
        assert!(validate_reclaim_token("PIPA_RESTORE_STOCK").is_ok());
        assert!(validate_reclaim_token("").is_err());
        assert!(validate_reclaim_token("PIPA_WIPE_USERDATA").is_err());
        assert!(validate_reclaim_token("pipa_restore_stock").is_err());
    }
}
