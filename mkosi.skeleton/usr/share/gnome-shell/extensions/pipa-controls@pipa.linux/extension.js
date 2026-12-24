/* extension.js
 * Pipa Controls GNOME Shell Extension (Xiaomi Pad 6 / pipa)
 * Supports GNOME Shell 48 - 51.
 */

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { QuickMenuToggle, SystemIndicator } from 'resource:///org/gnome/shell/ui/quickSettings.js';

const DISPLAY_CONFIG_BUS = 'org.gnome.Mutter.DisplayConfig';
const DISPLAY_CONFIG_PATH = '/org/gnome/Mutter/DisplayConfig';

const POWER_PROFILE_ENDPOINTS = [
    {
        busName: 'org.freedesktop.UPower.PowerProfiles',
        objectPath: '/org/freedesktop/UPower/PowerProfiles',
        ifaceName: 'org.freedesktop.UPower.PowerProfiles',
    },
    {
        busName: 'net.hadess.PowerProfiles',
        objectPath: '/net/hadess/PowerProfiles',
        ifaceName: 'net.hadess.PowerProfiles',
    },
];

const UPOWER_BUS = 'org.freedesktop.UPower';
const UPOWER_PATH = '/org/freedesktop/UPower';

const PIPA_CHARGE_CTL = '/usr/local/bin/pipa-charge-ctl';
const PIPA_REFRESH_CTL = '/usr/local/bin/pipa-refresh-ctl';
const BATT_SYSFS_DIR = '/sys/class/power_supply/qcom-battery';
const CHG_SYSFS_DIR = '/sys/class/power_supply/pm8150b-charger';
const CHARGE_CONF_PATH = '/etc/pipa-charge-ctl.conf';

const A11Y_APPS_SCHEMA = 'org.gnome.desktop.a11y.applications';
const A11Y_OSK_KEY = 'screen-keyboard-enabled';
const TOUCHPAD_SCHEMA = 'org.gnome.desktop.peripherals.touchpad';
const TOUCHPAD_EVENTS_KEY = 'send-events';

const REFRESH_OPTIONS = [
    { id: '60', hz: 60, label: '60' },
    { id: '90', hz: 90, label: '90' },
    { id: '120', hz: 120, label: '120' },
    { id: '144', hz: 144, label: '144' },
    { id: 'auto', hz: null, label: 'Auto' },
];

const PROFILE_OPTIONS = [
    { id: 'power-saver', label: 'Saver', icon: 'power-profile-power-saver-symbolic' },
    { id: 'balanced', label: 'Balanced', icon: 'power-profile-balanced-symbolic' },
    { id: 'performance', label: 'Perf', icon: 'power-profile-performance-symbolic' },
];

const TEXT_DECODER = new TextDecoder('utf-8');

function callDBus(connection, busName, objectPath, interfaceName, methodName, params = null, cancellable = null) {
    return new Promise((resolve, reject) => {
        connection.call(
            busName,
            objectPath,
            interfaceName,
            methodName,
            params,
            null,
            Gio.DBusCallFlags.NONE,
            -1,
            cancellable,
            (conn, res) => {
                try {
                    resolve(conn.call_finish(res));
                } catch (err) {
                    reject(err);
                }
            }
        );
    });
}

function runSubprocess(argv, cancellable = null) {
    return new Promise((resolve, reject) => {
        let proc;
        try {
            proc = Gio.Subprocess.new(
                argv,
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE
            );
        } catch (err) {
            reject(err);
            return;
        }

        proc.communicate_utf8_async(null, cancellable, (p, res) => {
            try {
                const [, stdout, stderr] = p.communicate_utf8_finish(res);
                if (p.get_successful())
                    resolve(stdout ?? '');
                else
                    reject(new Error((stderr || stdout || `Command exited with ${p.get_exit_status()}`).trim()));
            } catch (err) {
                reject(err);
            }
        });
    });
}

function readTextFile(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        if (!ok || !bytes)
            return null;
        return TEXT_DECODER.decode(bytes).trim();
    } catch {
        return null;
    }
}

function readIntFile(path, fallback = null) {
    const raw = readTextFile(path);
    if (raw === null || raw === '')
        return fallback;
    const parsed = Number.parseInt(raw, 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

function parseKeyValueConf(path) {
    const result = {};
    const text = readTextFile(path);
    if (!text)
        return result;

    for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('='))
            continue;
        const [k, v] = trimmed.split('=', 2).map(s => s.trim());
        result[k] = v;
    }
    return result;
}

function findRefreshCtlPath() {
    if (GLib.file_test(PIPA_REFRESH_CTL, GLib.FileTest.IS_EXECUTABLE))
        return PIPA_REFRESH_CTL;
    return GLib.find_program_in_path('pipa-refresh-ctl');
}

function getRefreshConfPath() {
    return GLib.build_filenamev([GLib.get_user_config_dir(), 'pipa-refresh.conf']);
}

function readBatteryTelemetry() {
    const capacity = readIntFile(`${BATT_SYSFS_DIR}/capacity`, null);
    const status = readTextFile(`${BATT_SYSFS_DIR}/status`) ?? 'Unknown';
    const voltageUv = readIntFile(`${BATT_SYSFS_DIR}/voltage_now`, 0);
    const currentUa = readIntFile(`${BATT_SYSFS_DIR}/current_now`, 0);
    const acOnline = readIntFile(`${CHG_SYSFS_DIR}/online`, 0) === 1;
    const inputSuspend = readIntFile(`${CHG_SYSFS_DIR}/input_suspend`, 0);

    const conf = parseKeyValueConf(CHARGE_CONF_PATH);
    const parsedLimit = Number.parseInt(conf.limit ?? '0', 10);
    const limitPct = Number.isNaN(parsedLimit) ? 0 : parsedLimit;

    let watts = (voltageUv / 1e6) * (currentUa / 1e6);
    if (status === 'Discharging' && watts > 0)
        watts = -watts;

    return {
        capacity,
        status,
        voltageV: voltageUv / 1e6,
        watts,
        acOnline,
        bypassEnabled: inputSuspend === 2,
        limitEnabled: limitPct > 0,
        limitPct,
    };
}

function formatWatts(watts) {
    if (Math.abs(watts) < 0.05)
        return '0.0 W';
    const sign = watts > 0 ? '+' : '-';
    return `${sign}${Math.abs(watts).toFixed(1)} W`;
}

function createPillSectionItem(titleText, options, onSelect) {
    const item = new PopupMenu.PopupBaseMenuItem({
        reactive: false,
        can_focus: false,
        style_class: 'pipa-section-item',
    });

    const container = new St.BoxLayout({
        orientation: Clutter.Orientation.VERTICAL,
        x_expand: true,
        style_class: 'pipa-section-box',
    });
    item.add_child(container);

    const title = new St.Label({
        text: titleText,
        style_class: 'pipa-section-title',
        x_align: Clutter.ActorAlign.START,
    });
    container.add_child(title);

    const row = new St.BoxLayout({
        x_expand: true,
        style_class: 'pipa-pill-row',
    });
    container.add_child(row);

    const buttons = new Map();
    for (const opt of options) {
        const btn = new St.Button({
            style_class: 'pipa-pill-btn',
            can_focus: true,
            toggle_mode: false,
            x_expand: true,
        });

        if (opt.icon) {
            const box = new St.BoxLayout({
                style_class: 'pipa-pill-btn-box',
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
            });
            box.add_child(new St.Icon({
                icon_name: opt.icon,
                icon_size: 14,
            }));
            box.add_child(new St.Label({
                text: opt.label,
                y_align: Clutter.ActorAlign.CENTER,
            }));
            btn.set_child(box);
        } else {
            btn.set_child(new St.Label({
                text: opt.label,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }

        btn.connect('clicked', () => onSelect(opt));
        row.add_child(btn);
        buttons.set(opt.id, btn);
    }

    return { item, buttons };
}

const PipaControlsToggle = GObject.registerClass(
class PipaControlsToggle extends QuickMenuToggle {
    _init(ext) {
        const _ = ext.gettext.bind(ext);

        super._init({
            title: _('Pipa Controls'),
            iconName: 'tablet-symbolic',
            menuEnabled: true,
            toggleMode: false,
        });

        this._ext = ext;
        this._ = _;
        this._cancellable = new Gio.Cancellable();
        this._destroyed = false;
        this._applyingRefresh = false;
        this._syncingUi = false;
        this._chargeBusy = false;

        this._currentHz = null;
        this._activeProfile = 'balanced';
        this._availableProfiles = new Set(['power-saver', 'balanced', 'performance']);
        this._powerProfileEndpoint = null;
        this._telemetry = readBatteryTelemetry();

        this._settings = ext.getSettings();
        this._a11ySettings = new Gio.Settings({ schema_id: A11Y_APPS_SCHEMA });
        this._touchpadSettings = new Gio.Settings({ schema_id: TOUCHPAD_SCHEMA });

        this.menu.setHeader('tablet-symbolic', _('Pipa Controls'), _('Xiaomi Pad 6'));

        this._buildMenu();
        this._connectSignals();
        this._syncRefreshModeFromCtl();

        this._refreshPowerProfiles();
        this._refreshDisplayState();
        this._refreshTelemetry();
        this._resetPollTimer();
    }

    _buildMenu() {
        const _ = this._;

        // 1. Refresh Rate section
        const refreshSection = createPillSectionItem(
            _('Refresh Rate'),
            REFRESH_OPTIONS.map(o => ({ ...o, label: o.id === 'auto' ? _('Auto') : `${o.hz} Hz` })),
            opt => this._onRefreshOptionSelected(opt)
        );
        this._refreshButtons = refreshSection.buttons;
        this.menu.addMenuItem(refreshSection.item);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // 2. Power Profile section
        const profileSection = createPillSectionItem(
            _('Power Profile'),
            PROFILE_OPTIONS.map(o => ({ ...o, label: _(o.label) })),
            opt => this._setPowerProfile(opt.id)
        );
        this._profileButtons = profileSection.buttons;
        this.menu.addMenuItem(profileSection.item);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // 3. Battery Care section
        this._telemetryItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'pipa-telemetry-item',
        });
        this._telemetryLabel = new St.Label({
            text: _('Battery: reading…'),
            style_class: 'pipa-telemetry-label',
            x_expand: true,
        });
        this._telemetryItem.add_child(this._telemetryLabel);
        this.menu.addMenuItem(this._telemetryItem);

        this._limitSwitch = new PopupMenu.PopupSwitchMenuItem(_('80% Charge Limit'), false);
        this._limitSwitch.connect('toggled', (_item, state) => {
            if (!this._syncingUi)
                this._onLimitToggled(state);
        });
        this.menu.addMenuItem(this._limitSwitch);

        this._bypassSwitch = new PopupMenu.PopupSwitchMenuItem(_('USB Bypass (Wall Power)'), false);
        this._bypassSwitch.connect('toggled', (_item, state) => {
            if (!this._syncingUi)
                this._onBypassToggled(state);
        });
        this.menu.addMenuItem(this._bypassSwitch);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // 4. Tablet & Input Tweaks section
        this._oskSwitch = new PopupMenu.PopupSwitchMenuItem(
            _('On-Screen Keyboard'),
            this._a11ySettings.get_boolean(A11Y_OSK_KEY)
        );
        this._oskSwitch.connect('toggled', (_item, state) => {
            if (!this._syncingUi)
                this._a11ySettings.set_boolean(A11Y_OSK_KEY, state);
        });
        this.menu.addMenuItem(this._oskSwitch);

        this._touchpadSwitch = new PopupMenu.PopupSwitchMenuItem(
            _('Touchpad'),
            this._touchpadSettings.get_string(TOUCHPAD_EVENTS_KEY) !== 'disabled'
        );
        this._touchpadSwitch.connect('toggled', (_item, state) => {
            if (!this._syncingUi)
                this._touchpadSettings.set_string(TOUCHPAD_EVENTS_KEY, state ? 'enabled' : 'disabled');
        });
        this.menu.addMenuItem(this._touchpadSwitch);
    }

    _connectSignals() {
        this._clickedId = this.connect('clicked', () => this.menu.open());

        this._menuOpenId = this.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (isOpen) {
                this._syncRefreshModeFromCtl();
                this._refreshTelemetry();
                this._refreshDisplayState();
                this._refreshPowerProfiles();
            }
            this._resetPollTimer();
        });

        this._a11yHandlerId = this._a11ySettings.connect(`changed::${A11Y_OSK_KEY}`, () => {
            this._syncInputSwitches();
        });

        this._touchpadHandlerId = this._touchpadSettings.connect(`changed::${TOUCHPAD_EVENTS_KEY}`, () => {
            this._syncInputSwitches();
        });

        this._extSettingsIds = [
            this._settings.connect('changed::refresh-mode', () => {
                this._updateRefreshButtons();
                this._updateSubtitle();
                if (this._settings.get_string('refresh-mode') === 'auto' && !findRefreshCtlPath())
                    this._scheduleAutoRefresh();
            }),
            this._settings.connect('changed::poll-interval-seconds', () => this._resetPollTimer()),
            this._settings.connect('changed::charge-limit-pct', () => this._syncChargeLabels()),
        ];

        this._monitorsSignalId = Gio.DBus.session.signal_subscribe(
            DISPLAY_CONFIG_BUS,
            DISPLAY_CONFIG_BUS,
            'MonitorsChanged',
            DISPLAY_CONFIG_PATH,
            null,
            Gio.DBusSignalFlags.NONE,
            () => this._refreshDisplayState()
        );

        this._upowerSignalId = Gio.DBus.system.signal_subscribe(
            UPOWER_BUS,
            'org.freedesktop.DBus.Properties',
            'PropertiesChanged',
            UPOWER_PATH,
            null,
            Gio.DBusSignalFlags.NONE,
            () => {
                this._refreshTelemetry();
                if (!findRefreshCtlPath())
                    this._scheduleAutoRefresh();
            }
        );

        this._powerProfileSignalIds = POWER_PROFILE_ENDPOINTS.map(ep =>
            Gio.DBus.system.signal_subscribe(
                ep.busName,
                'org.freedesktop.DBus.Properties',
                'PropertiesChanged',
                ep.objectPath,
                null,
                Gio.DBusSignalFlags.NONE,
                (_conn, _sender, _path, _iface, _sig, params) => {
                    try {
                        const [ifaceName, changed] = params.recursiveUnpack();
                        if (ifaceName === ep.ifaceName && changed) {
                            if ('ActiveProfile' in changed)
                                this._activeProfile = changed.ActiveProfile;
                            if ('Profiles' in changed && Array.isArray(changed.Profiles)) {
                                this._availableProfiles = new Set(
                                    changed.Profiles.map(p => p.Profile).filter(Boolean)
                                );
                            }
                            this._powerProfileEndpoint = ep;
                            this._updateProfileButtons();
                            if (!findRefreshCtlPath())
                                this._scheduleAutoRefresh();
                        }
                    } catch (err) {
                        console.error(`Pipa Controls: PowerProfiles signal parse failed: ${err.message}`);
                    }
                }
            )
        );
    }

    _syncRefreshModeFromCtl() {
        if (!findRefreshCtlPath())
            return;
        const conf = parseKeyValueConf(getRefreshConfPath());
        if (!('auto' in conf))
            return;
        const ctlAuto = conf.auto === '1';
        const curMode = this._settings.get_string('refresh-mode');
        if (ctlAuto && curMode !== 'auto')
            this._settings.set_string('refresh-mode', 'auto');
        else if (!ctlAuto && curMode === 'auto')
            this._settings.set_string('refresh-mode', 'manual');
    }

    _syncInputSwitches() {
        this._syncingUi = true;
        try {
            this._oskSwitch.setToggleState(this._a11ySettings.get_boolean(A11Y_OSK_KEY));
            this._touchpadSwitch.setToggleState(
                this._touchpadSettings.get_string(TOUCHPAD_EVENTS_KEY) !== 'disabled'
            );
        } finally {
            this._syncingUi = false;
        }
    }

    _syncChargeLabels() {
        const limitPct = this._settings.get_int('charge-limit-pct');
        this._limitSwitch.label.text = `${limitPct}% ${this._('Charge Limit')}`;
    }

    _resetPollTimer() {
        if (this._pollTimerId) {
            GLib.Source.remove(this._pollTimerId);
            this._pollTimerId = null;
        }

        const interval = this.menu.isOpen
            ? 2
            : Math.max(2, this._settings.get_int('poll-interval-seconds'));

        this._pollTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, interval, () => {
            if (this._destroyed)
                return GLib.SOURCE_REMOVE;
            this._refreshTelemetry();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _scheduleAutoRefresh() {
        if (this._destroyed || this._settings.get_string('refresh-mode') !== 'auto')
            return;
        if (findRefreshCtlPath())
            return;
        if (this._autoRefreshTimerId)
            GLib.Source.remove(this._autoRefreshTimerId);

        this._autoRefreshTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
            this._autoRefreshTimerId = null;
            if (!this._destroyed && this._settings.get_string('refresh-mode') === 'auto')
                this._applyDynamicAutoRefresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    _computeAutoTargetHz() {
        const { acOnline, capacity } = this._telemetry;
        if (this._activeProfile === 'power-saver')
            return 60;
        if (!acOnline && capacity !== null && capacity <= 20)
            return 60;
        if (this._activeProfile === 'performance' || acOnline)
            return 144;
        return 120;
    }

    async _applyDynamicAutoRefresh() {
        const targetHz = this._computeAutoTargetHz();
        if (this._currentHz !== null && Math.abs(this._currentHz - targetHz) < 2.0)
            return;
        await this._setDisplayRefreshHz(targetHz, 1);
    }

    async _onRefreshOptionSelected(opt) {
        const ctlPath = findRefreshCtlPath();

        if (opt.id === 'auto') {
            this._settings.set_string('refresh-mode', 'auto');
            this._updateRefreshButtons();
            if (ctlPath) {
                try {
                    await runSubprocess([ctlPath, 'auto', 'on'], this._cancellable);
                    this._refreshDisplayState();
                } catch (err) {
                    if (!err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                        console.error(`Pipa Controls: pipa-refresh-ctl auto on failed: ${err.message}`);
                }
            } else {
                await this._applyDynamicAutoRefresh();
            }
            return;
        }

        this._settings.set_string('refresh-mode', opt.id);
        this._updateRefreshButtons();

        if (ctlPath) {
            try {
                await runSubprocess([ctlPath, 'auto', 'off'], this._cancellable);
                await runSubprocess([ctlPath, 'set', String(opt.hz), '--persistent'], this._cancellable);
                this._refreshDisplayState();
                return;
            } catch (err) {
                if (!err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    console.error(`Pipa Controls: pipa-refresh-ctl set failed, falling back to DisplayConfig: ${err.message}`);
            }
        }

        await this._setDisplayRefreshHz(opt.hz, 2);
    }

    async _refreshDisplayState() {
        try {
            const reply = await callDBus(
                Gio.DBus.session,
                DISPLAY_CONFIG_BUS,
                DISPLAY_CONFIG_PATH,
                DISPLAY_CONFIG_BUS,
                'GetCurrentState',
                null,
                this._cancellable
            );
            if (this._destroyed)
                return;

            const [, monitors] = reply.recursiveUnpack();
            const builtin = this._findBuiltinMonitor(monitors);
            if (builtin) {
                const currentMode = builtin[1].find(m => m[6]?.['is-current'] === true);
                if (currentMode)
                    this._currentHz = currentMode[3];
            }

            this._updateRefreshButtons();
            this._updateSubtitle();

            if (this._settings.get_string('refresh-mode') === 'auto' && !findRefreshCtlPath())
                this._scheduleAutoRefresh();
        } catch (err) {
            if (!err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.error(`Pipa Controls: DisplayConfig GetCurrentState failed: ${err.message}`);
        }
    }

    _findBuiltinMonitor(monitors) {
        if (!Array.isArray(monitors) || monitors.length === 0)
            return null;
        return (
            monitors.find(m => m[2]?.['is-builtin'] === true) ||
            monitors.find(m => m[0]?.[0] === 'DSI-1') ||
            monitors[0]
        );
    }

    async _setDisplayRefreshHz(targetHz, method = 2) {
        if (this._applyingRefresh || this._destroyed)
            return;

        this._applyingRefresh = true;
        try {
            const reply = await callDBus(
                Gio.DBus.session,
                DISPLAY_CONFIG_BUS,
                DISPLAY_CONFIG_PATH,
                DISPLAY_CONFIG_BUS,
                'GetCurrentState',
                null,
                this._cancellable
            );
            if (this._destroyed)
                return;

            const [serial, monitors, logicalMonitors, props] = reply.recursiveUnpack();
            const builtin = this._findBuiltinMonitor(monitors);
            if (!builtin)
                return;

            const builtinConnector = builtin[0][0];
            const modes = builtin[1];
            const currentMode = modes.find(m => m[6]?.['is-current'] === true) || modes[0];
            if (!currentMode)
                return;

            const [curWidth, curHeight] = [currentMode[1], currentMode[2]];
            const candidates = modes
                .filter(m => m[1] === curWidth && m[2] === curHeight)
                .sort((a, b) => Math.abs(a[3] - targetHz) - Math.abs(b[3] - targetHz));

            const chosenMode = candidates[0];
            if (!chosenMode || Math.abs(chosenMode[3] - targetHz) > 5.0)
                return;

            if (currentMode[0] === chosenMode[0]) {
                this._currentHz = chosenMode[3];
                this._updateRefreshButtons();
                this._updateSubtitle();
                return;
            }

            const monitorByConnector = new Map();
            for (const mon of monitors) {
                const connector = mon[0][0];
                const cur = mon[1].find(m => m[6]?.['is-current'] === true) || mon[1][0];
                const underscan = mon[2]?.['is-underscanning'] === true;
                monitorByConnector.set(connector, {
                    modeId: cur?.[0],
                    underscan,
                });
            }

            const packedLogical = logicalMonitors.map(lm => [
                lm[0],
                lm[1],
                lm[2],
                lm[3],
                lm[4],
                lm[5].map(m => {
                    const connector = m[0];
                    const info = monitorByConnector.get(connector);
                    const modeId = connector === builtinConnector ? chosenMode[0] : info?.modeId;
                    const monProps = {};
                    if (info?.underscan)
                        monProps['enable_underscanning'] = new GLib.Variant('b', true);
                    return [connector, modeId, monProps];
                }),
            ]);

            const applyProps = {};
            if (props && 'layout-mode' in props)
                applyProps['layout-mode'] = new GLib.Variant('u', props['layout-mode']);

            const params = new GLib.Variant(
                '(uua(iiduba(ssa{sv}))a{sv})',
                [serial, method, packedLogical, applyProps]
            );

            await callDBus(
                Gio.DBus.session,
                DISPLAY_CONFIG_BUS,
                DISPLAY_CONFIG_PATH,
                DISPLAY_CONFIG_BUS,
                'ApplyMonitorsConfig',
                params,
                this._cancellable
            );

            if (!this._destroyed) {
                this._currentHz = chosenMode[3];
                this._updateRefreshButtons();
                this._updateSubtitle();
            }
        } catch (err) {
            if (!err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.error(`Pipa Controls: ApplyMonitorsConfig failed: ${err.message}`);
        } finally {
            this._applyingRefresh = false;
        }
    }

    _updateRefreshButtons() {
        const mode = this._settings.get_string('refresh-mode');
        const currentRounded = this._currentHz !== null ? Math.round(this._currentHz) : null;

        for (const opt of REFRESH_OPTIONS) {
            const btn = this._refreshButtons.get(opt.id);
            if (!btn)
                continue;

            let selected = false;
            if (mode === 'auto')
                selected = opt.id === 'auto';
            else if (opt.hz !== null && currentRounded !== null)
                selected = Math.abs(currentRounded - opt.hz) <= 2;
            else
                selected = mode === opt.id;

            btn.checked = selected;
            if (opt.id === 'auto') {
                const lbl = btn.get_child();
                if (lbl) {
                    lbl.text = mode === 'auto' && currentRounded
                        ? `${this._('Auto')} (${currentRounded})`
                        : this._('Auto');
                }
            }
        }
    }

    async _refreshPowerProfiles() {
        for (const ep of POWER_PROFILE_ENDPOINTS) {
            try {
                const reply = await callDBus(
                    Gio.DBus.system,
                    ep.busName,
                    ep.objectPath,
                    'org.freedesktop.DBus.Properties',
                    'GetAll',
                    new GLib.Variant('(s)', [ep.ifaceName]),
                    this._cancellable
                );
                if (this._destroyed)
                    return;

                const [allProps] = reply.recursiveUnpack();
                this._powerProfileEndpoint = ep;
                if (allProps.ActiveProfile)
                    this._activeProfile = allProps.ActiveProfile;
                if (Array.isArray(allProps.Profiles)) {
                    this._availableProfiles = new Set(
                        allProps.Profiles.map(p => p.Profile).filter(Boolean)
                    );
                }
                this._updateProfileButtons();
                return;
            } catch {
                // Try next PowerProfiles endpoint
            }
        }
    }

    async _setPowerProfile(profileId) {
        const ep = this._powerProfileEndpoint || POWER_PROFILE_ENDPOINTS[0];
        try {
            await callDBus(
                Gio.DBus.system,
                ep.busName,
                ep.objectPath,
                'org.freedesktop.DBus.Properties',
                'Set',
                new GLib.Variant('(ssv)', [
                    ep.ifaceName,
                    'ActiveProfile',
                    new GLib.Variant('s', profileId),
                ]),
                this._cancellable
            );
            if (!this._destroyed) {
                this._activeProfile = profileId;
                this._updateProfileButtons();
                if (!findRefreshCtlPath())
                    this._scheduleAutoRefresh();
            }
        } catch (err) {
            if (!err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.error(`Pipa Controls: failed to set power profile ${profileId}: ${err.message}`);
        }
    }

    _updateProfileButtons() {
        for (const opt of PROFILE_OPTIONS) {
            const btn = this._profileButtons.get(opt.id);
            if (!btn)
                continue;
            btn.reactive = this._availableProfiles.has(opt.id);
            btn.checked = this._activeProfile === opt.id;
        }
    }

    _refreshTelemetry() {
        if (this._destroyed)
            return;

        const prevAc = this._telemetry?.acOnline;
        const t = readBatteryTelemetry();
        this._telemetry = t;

        this._syncChargeLabels();

        const pctStr = t.capacity !== null ? `${t.capacity}%` : '--%';
        const voltStr = t.voltageV > 0 ? `${t.voltageV.toFixed(2)} V` : '';
        const wattStr = t.bypassEnabled
            ? this._('Wall Bypass')
            : `${formatWatts(t.watts)}${voltStr ? ` (${voltStr})` : ''}`;
        this._telemetryLabel.text = `${this._('Battery')}: ${pctStr} · ${t.status} · ${wattStr}`;

        this._syncingUi = true;
        try {
            this._limitSwitch.setToggleState(t.limitEnabled);
            this._bypassSwitch.setToggleState(t.bypassEnabled);
        } finally {
            this._syncingUi = false;
        }

        this._updateSubtitle();

        if (prevAc !== undefined && prevAc !== t.acOnline && !findRefreshCtlPath())
            this._scheduleAutoRefresh();
    }

    async _runChargeCtl(args) {
        if (this._chargeBusy || this._destroyed)
            return;

        this._chargeBusy = true;
        this._limitSwitch.reactive = false;
        this._bypassSwitch.reactive = false;
        try {
            await runSubprocess(['pkexec', PIPA_CHARGE_CTL, ...args], this._cancellable);
        } catch (err) {
            if (!err.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.error(`Pipa Controls: pipa-charge-ctl ${args.join(' ')} failed: ${err.message}`);
        } finally {
            this._chargeBusy = false;
            if (!this._destroyed) {
                this._limitSwitch.reactive = true;
                this._bypassSwitch.reactive = true;
                this._refreshTelemetry();
            }
        }
    }

    _onLimitToggled(enable) {
        const limitPct = this._settings.get_int('charge-limit-pct');
        this._runChargeCtl(enable ? ['limit', String(limitPct)] : ['limit', 'off']);
    }

    _onBypassToggled(enable) {
        this._runChargeCtl(['bypass', enable ? 'on' : 'off']);
    }

    _updateSubtitle() {
        const t = this._telemetry;
        const mode = this._settings.get_string('refresh-mode');
        const hzRounded = this._currentHz !== null ? Math.round(this._currentHz) : null;
        const hzPart = hzRounded
            ? (mode === 'auto' ? `Auto ${hzRounded} Hz` : `${hzRounded} Hz`)
            : null;

        const parts = [];
        if (hzPart)
            parts.push(hzPart);

        if (t.capacity !== null)
            parts.push(`${t.capacity}%`);

        if (t.bypassEnabled)
            parts.push(this._('Bypass'));
        else if (t.voltageV > 0)
            parts.push(formatWatts(t.watts));

        this.subtitle = parts.join(' · ');
    }

    destroy() {
        this._destroyed = true;

        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        if (this._pollTimerId) {
            GLib.Source.remove(this._pollTimerId);
            this._pollTimerId = null;
        }
        if (this._autoRefreshTimerId) {
            GLib.Source.remove(this._autoRefreshTimerId);
            this._autoRefreshTimerId = null;
        }
        if (this._clickedId) {
            this.disconnect(this._clickedId);
            this._clickedId = null;
        }
        if (this._menuOpenId && this.menu) {
            this.menu.disconnect(this._menuOpenId);
            this._menuOpenId = null;
        }
        if (this._a11yHandlerId && this._a11ySettings) {
            this._a11ySettings.disconnect(this._a11yHandlerId);
            this._a11yHandlerId = null;
        }
        if (this._touchpadHandlerId && this._touchpadSettings) {
            this._touchpadSettings.disconnect(this._touchpadHandlerId);
            this._touchpadHandlerId = null;
        }
        if (this._extSettingsIds && this._settings) {
            for (const id of this._extSettingsIds)
                this._settings.disconnect(id);
            this._extSettingsIds = null;
        }
        if (this._monitorsSignalId) {
            Gio.DBus.session.signal_unsubscribe(this._monitorsSignalId);
            this._monitorsSignalId = null;
        }
        if (this._upowerSignalId) {
            Gio.DBus.system.signal_unsubscribe(this._upowerSignalId);
            this._upowerSignalId = null;
        }
        if (this._powerProfileSignalIds) {
            for (const id of this._powerProfileSignalIds)
                Gio.DBus.system.signal_unsubscribe(id);
            this._powerProfileSignalIds = null;
        }

        this._settings = null;
        this._a11ySettings = null;
        this._touchpadSettings = null;

        super.destroy();
    }
});

const PipaControlsIndicator = GObject.registerClass(
class PipaControlsIndicator extends SystemIndicator {
    _init(ext) {
        super._init();
        this._toggle = new PipaControlsToggle(ext);
        this.quickSettingsItems.push(this._toggle);
    }

    destroy() {
        for (const item of this.quickSettingsItems)
            item.destroy();
        this.quickSettingsItems = [];
        super.destroy();
    }
});

export default class PipaControlsExtension extends Extension {
    enable() {
        this._indicator = new PipaControlsIndicator(this);
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicator);
    }

    disable() {
        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }
    }
}
