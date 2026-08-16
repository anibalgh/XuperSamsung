import { StorageManager } from '../storage/StorageManager.js';

/**
 * DeviceManager.js
 * Abstracts device technical specifications and identifier retrieval.
 * Employs official Samsung Tizen Web API namespaces with Chrome browser mock fallbacks.
 */
class DeviceManagerClass {
    constructor() {
        this.info = {
            model: 'PC Chrome Simulator',
            uid: 'WEB-SIMULATED-DEV-DEVICE',
            firmware: 'Chrome/Edge Env',
            esn: 'ESN-MOCK-12345'
        };
    }

    init() {
        // Detect Tizen native TV environment webapis
        if (window.tizen && window.webapis && window.webapis.productinfo) {
            try {
                // Official Samsung TV identifiers (publicly accessible APIs)
                this.info.model = window.webapis.productinfo.getRealModel() || window.webapis.productinfo.getModel() || 'Samsung SmartTV';
                this.info.firmware = window.webapis.productinfo.getFirmware() || 'Tizen OS';
                this.info.uid = window.webapis.productinfo.getDuid() || 'TIZEN-MOCK-DUID';
                this.info.esn = this.generateTizenEsn();
                console.log('[DeviceManager] Native Tizen details read:', this.info);
            } catch (err) {
                console.error('[DeviceManager] Error querying Samsung WebAPIs:', err);
                this.initFallbackInfo();
            }
        } else {
            // Web / PC Simulator fallback
            this.initFallbackInfo();
        }
    }

    initFallbackInfo() {
        // Generate and persist a simulated unique device identifier for web browser
        let savedUid = StorageManager.get('simulated_device_uid');
        if (!savedUid) {
            savedUid = 'XUPER-WEB-' + Math.random().toString(36).substring(2, 10).toUpperCase() + 
                       '-' + Math.random().toString(36).substring(2, 10).toUpperCase();
            StorageManager.save('simulated_device_uid', savedUid);
        }
        
        this.info.model = 'PC TV Simulator';
        this.info.uid = savedUid;
        this.info.firmware = 'Browser Sandbox';
        this.info.esn = 'ESN-WEB-' + savedUid.split('-')[2];
        console.log('[DeviceManager] Web simulation details initialized. DUID:', this.info.uid);
    }

    /**
     * Forms a mock ESN based on standard specifications
     */
    generateTizenEsn() {
        try {
            if (window.webapis && window.webapis.productinfo) {
                return 'TIZEN-' + window.webapis.productinfo.getModel() + '-' + window.webapis.productinfo.getDuid().substring(0, 10);
            }
        } catch (e) {
            // silent catch
        }
        return 'ESN-TIZEN-GENERIC';
    }

    /**
     * Returns full device statistics
     * @returns {Object}
     */
    getDeviceInfo() {
        return this.info;
    }

    /**
     * Get unique device ID (DUID / UUID)
     * @returns {string}
     */
    getDUID() {
        return this.info.uid;
    }

    /**
     * Get TV Model Code
     * @returns {string}
     */
    getModel() {
        return this.info.model;
    }
}

export const DeviceManager = new DeviceManagerClass();
