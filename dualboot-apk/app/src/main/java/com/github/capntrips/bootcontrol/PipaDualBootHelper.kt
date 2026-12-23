package com.github.capntrips.bootcontrol

import com.topjohnwu.superuser.Shell

data class PipaDualBootStatus(
    val hasLinuxPartition: Boolean = false,
    val linuxSizeGiB: String = "N/A",
    val hasEspPartition: Boolean = false,
    val backupPath: String = "/sdcard/Download/PipaDualBoot",
    val hasBackup: Boolean = false
)

object PipaDualBootHelper {
    private const val BACKUP_DIR = "/sdcard/Download/PipaDualBoot"

    fun probe(): PipaDualBootStatus {
        val res = Shell.cmd(
            "if [ -e /dev/block/by-name/linux ]; then echo LINUX_OK; blockdev --getsize64 /dev/block/by-name/linux 2>/dev/null || echo 0; else echo LINUX_NO; echo 0; fi",
            "if [ -e /dev/block/by-name/esp ] || [ -e /dev/block/by-name/fedora_esp ]; then echo ESP_OK; else echo ESP_NO; fi",
            "if [ -s $BACKUP_DIR/boot_a.img ] && [ -s $BACKUP_DIR/dtbo_a.img ]; then echo BAK_OK; else echo BAK_NO; fi"
        ).exec()
        val lines = res.out
        val hasLinux = lines.getOrNull(0) == "LINUX_OK"
        val bytes = lines.getOrNull(1)?.toLongOrNull() ?: 0L
        val gib = if (bytes > 0L) String.format("%.1f GiB", bytes.toDouble() / (1024.0 * 1024.0 * 1024.0)) else "N/A"
        val hasEsp = lines.getOrNull(2) == "ESP_OK"
        val hasBackup = lines.getOrNull(3) == "BAK_OK"
        return PipaDualBootStatus(
            hasLinuxPartition = hasLinux,
            linuxSizeGiB = gib,
            hasEspPartition = hasEsp,
            backupPath = BACKUP_DIR,
            hasBackup = hasBackup
        )
    }

    fun backupBootAndDtbo(): Pair<Boolean, String> {
        val res = Shell.cmd(
            "mkdir -p $BACKUP_DIR",
            "dd if=/dev/block/by-name/boot_a of=$BACKUP_DIR/boot_a.img bs=4096 2>&1",
            "dd if=/dev/block/by-name/dtbo_a of=$BACKUP_DIR/dtbo_a.img bs=4096 2>&1"
        ).exec()
        return if (res.isSuccess) {
            true to "Saved boot_a.img & dtbo_a.img to $BACKUP_DIR"
        } else {
            false to (res.err.joinToString("\n").ifBlank { res.out.joinToString("\n") })
        }
    }

    fun rebootSystem() {
        Shell.cmd("/system/bin/svc power reboot || /system/bin/reboot").submit()
    }
}
