import { StorageManager } from '../storage/StorageManager.js';
import { APP_CONFIG } from '../../config/app.config.js';

/**
 * DeviceManager.js
 *
 * Abstracts device technical specifications and identifier retrieval.
 * Provides the parameters required for TerminalAuthBean:
 *
 *   deviceId  — DUID from Tizen webapis, or a persisted synthetic UUID for web.
 *   mac       — Synthetic MAC derived from deviceId hash (privacy-safe).
 *   sn        — Synthetic serial derived from deviceId hash (privacy-safe).
 *   platform  — "tizen" or "web".
 *   terminalType — "Samsung Smart TV" or "PC TV Simulator".
 *   appVersion   — injected at call-time from APP_CONFIG.
 *
 * Evidence (from TerminalAuthBean APK fields):
 *   TerminalAuthBean(authVersion=, deviceId=, mac=, sn=, platform=, appVersion=)
 *
 * Privacy decisions for mac and sn:
 *   - The APK sends real MAC/SN from Android hardware.
 *   - In Tizen Web, reading the real MAC/SN requires privileges that are
 *     not declared in config.xml and may not be accessible.
 *   - Synthetic values derived from DUID are used to satisfy the protocol
 *     without exposing hardware identifiers unnecessarily.
 *   - This decision is documented in docs/DEVICE_PROTOCOL_MAPPING.md.
 */
class DeviceManagerClass {
    constructor() {
        this.info = {
            model:        'PC Chrome Simulator',
            uid:          'WEB-SIMULATED-DEV-DEVICE',
            firmware:     'Chrome/Edge Env',
            esn:          'ESN-MOCK-12345',
            platform:     'web',
            terminalType: 'PC TV Simulator'
        };
    }

    init() {
        if (typeof tizen !== 'undefined' && typeof webapis !== 'undefined' && webapis.productinfo) {
            try {
                this.info.model        = webapis.productinfo.getRealModel() || webapis.productinfo.getModel() || 'Samsung SmartTV';
                this.info.firmware     = webapis.productinfo.getFirmware() || 'Tizen OS';
                this.info.uid          = webapis.productinfo.getDuid() || 'TIZEN-MOCK-DUID';
                this.info.platform     = 'tizen';
                this.info.terminalType = 'Samsung Smart TV';
                this.info.esn          = this._generateTizenEsn();
                console.log('[DeviceManager] Tizen details read. Model:', this.info.model);
            } catch (err) {
                console.error('[DeviceManager] Error querying Samsung WebAPIs:', err);
                this._initFallback();
            }
        } else {
            this._initFallback();
        }
    }

    _initFallback() {
        let savedUid = StorageManager.get('simulated_device_uid');
        if (!savedUid) {
            savedUid = 'XUPER-WEB-' +
                Math.random().toString(36).substring(2, 10).toUpperCase() + '-' +
                Math.random().toString(36).substring(2, 10).toUpperCase();
            StorageManager.save('simulated_device_uid', savedUid);
        }
        this.info.model        = 'PC TV Simulator';
        this.info.uid          = savedUid;
        this.info.firmware     = 'Browser Sandbox';
        this.info.platform     = 'web';
        this.info.terminalType = 'PC TV Simulator';
        this.info.esn          = 'ESN-WEB-' + savedUid.split('-')[2];
        console.log('[DeviceManager] Web simulation initialized. DUID:', this.info.uid);
    }

    _generateTizenEsn() {
        try {
            if (typeof webapis !== 'undefined' && webapis.productinfo) {
                return 'TIZEN-' + webapis.productinfo.getModel() + '-' + webapis.productinfo.getDuid().substring(0, 10);
            }
        } catch (_) { /* silent */ }
        return 'ESN-TIZEN-GENERIC';
    }

    /**
     * Derives a simple numeric hash from a string for synthetic identifiers.
     * This is NOT a cryptographic hash — only used for reproducible ID derivation.
     */
    _simpleHash(str) {
        let h = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = (h * 0x01000193) >>> 0;
        }
        return h.toString(16).padStart(8, '0').toUpperCase();
    }

    // ── Public accessors ──────────────────────────────────────────────────────

    getDeviceInfo()  { return this.info; }

    /**
     * Returns the device DUID (unique device identifier).
     * Source: webapis.productinfo.getDuid() on Tizen, persisted UUID on web.
     */
    getDUID() { return this.info.uid; }

    /**
     * Returns a synthetic MAC address derived from the DUID.
     * Format: 02:00:XX:XX:XX:XX  (locally administered unicast prefix)
     * The real MAC is NOT read — privacy decision documented in DEVICE_PROTOCOL_MAPPING.md.
     */
    getMAC() {
        const hash = this._simpleHash(this.info.uid + 'mac');
        const h = hash.match(/.{2}/g);
        return `02:00:${h[0]}:${h[1]}:${h[2]}:${h[3]}`;
    }

    /**
     * Returns a synthetic serial number derived from the DUID.
     * Prefixed with 'XUPER-' to distinguish from real hardware serials.
     * The real SN is NOT read — privacy decision documented in DEVICE_PROTOCOL_MAPPING.md.
     */
    getSN() {
        return 'XUPER-' + this._simpleHash(this.info.uid + 'sn');
    }

    /**
     * Returns the platform identifier string as expected by TerminalAuthBean.
     * Value: "tizen" on Samsung TV, "web" in PC simulator.
     */
    getPlatform() { return this.info.platform; }

    /**
     * Returns the terminal type string.
     * Evidence: TerminalAuthBean field "terminalType" found in APK.
     */
    getTerminalType() { return this.info.terminalType; }

    /** Returns the TV model code. */
    getModel() { return this.info.model; }

    /**
     * Returns all device parameters needed to build TerminalAuthBean.
     * @param {string} appVersion — from APP_CONFIG.version
     */
    getTerminalAuthParams(appVersion) {
        return {
            deviceId:   this.getDUID(),
            mac:        this.getMAC(),
            sn:         this.getSN(),
            platform:   this.getPlatform(),
            appVersion: appVersion || APP_CONFIG.version
        };
    }
}

export const DeviceManager = new DeviceManagerClass();
