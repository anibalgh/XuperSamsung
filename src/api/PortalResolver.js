import { PORTAL_CONFIG } from '../../config/portal.config.js';
import { StorageManager } from '../storage/StorageManager.js';

/**
 * PortalResolver.js
 *
 * Responsible for resolving the live portal Base URL from the remote
 * dynamic configuration endpoint (https://yumao.puata.info/cc_info).
 *
 * The endpoint requires the custom HTTP header "appkey" extracted from
 * the original APK manifest (PORTAL_KEY). It responds with a configuration
 * map of domain names that the app uses to determine its PORTAL_MAIN host.
 *
 * Because cc_info is blocked by CORS in a standard browser context, this
 * resolver uses a fallback chain:
 *   1. Try to fetch fresh config from cc_info.
 *   2. On failure, try to use a previously cached valid config (TTL: 24h).
 *   3. If no cache, fall back to PORTAL_CONFIG.API_BASE_URL (manual override).
 *
 * States: PORTAL_UNRESOLVED → RESOLVING_PORTAL → PORTAL_READY | PORTAL_ERROR
 */

const RESOLVER_STATES = {
    PORTAL_UNRESOLVED: 'PORTAL_UNRESOLVED',
    RESOLVING_PORTAL:  'RESOLVING_PORTAL',
    PORTAL_READY:      'PORTAL_READY',
    PORTAL_ERROR:      'PORTAL_ERROR'
};

// Configuration for the remote domain resolver.
// appkey is a non-secret application identifier read from the APK manifest
// under the PORTAL_KEY meta-data tag. It is sent as an HTTP header.
const RESOLVER_URL     = 'https://yumao.puata.info/cc_info';
const RESOLVER_APPKEY  = '346f53476b586674612b4b66324e497a6f726863434832554f6c37597433615275667a582f6e556b634f4b3538304f2b3748567573673d3d';
const RESOLVER_TIMEOUT = 8000;   // 8 seconds
const CACHE_KEY        = 'portal_config_cache';
const CACHE_TTL_MS     = 24 * 60 * 60 * 1000; // 24 hours

class PortalResolverClass {
    constructor() {
        this.state         = RESOLVER_STATES.PORTAL_UNRESOLVED;
        this.portalBaseUrl = null;
        this.resolvedAt    = null;
        this.source        = null;
    }

    _setState(newState) {
        this.state = newState;
        console.log(`[PORTAL] Resolver state: ${newState}`);
    }

    /**
     * Attempts to resolve the active portal configuration.
     * @param {boolean} [forceFresh=false] — Skip cache and fetch live config.
     * @returns {Promise<{portalBaseUrl: string, source: string, resolvedAt: number}>}
     */
    async resolve(forceFresh = false) {
        // Return immediately if already resolved and cache is valid.
        if (!forceFresh && this.state === RESOLVER_STATES.PORTAL_READY && this.portalBaseUrl) {
            console.log('[PORTAL] Using in-memory resolved config.');
            return this._buildResult();
        }

        this._setState(RESOLVER_STATES.RESOLVING_PORTAL);
        console.log('[PORTAL] Resolving portal configuration...');

        // 1. Try live fetch from cc_info
        try {
            const liveConfig = await this._fetchLiveConfig();
            if (liveConfig) {
                this._applyConfig(liveConfig.url, 'live');
                return this._buildResult();
            }
        } catch (err) {
            console.warn('[PORTAL] Live config fetch failed:', err.message);
        }

        // 2. Try persisted cache
        if (!forceFresh) {
            const cached = this._loadCache();
            if (cached) {
                console.log('[PORTAL] Using cached portal config (age:', Math.round((Date.now() - cached.resolvedAt) / 3600000), 'h).');
                this._applyConfig(cached.url, 'cache');
                return this._buildResult();
            }
        }

        // 3. Fallback to manual override in portal.config.js
        const fallback = PORTAL_CONFIG.API_BASE_URL;
        if (fallback && fallback.startsWith('https://')) {
            console.log('[PORTAL] Using fallback config from portal.config.js.');
            this._applyConfig(fallback, 'fallback');
            return this._buildResult();
        }

        // 4. Nothing available
        this._setState(RESOLVER_STATES.PORTAL_ERROR);
        throw new Error(
            'PORTAL_RESOLUTION_FAILED: No se pudo obtener una URL de portal válida. ' +
            'Verifique la conectividad de red o configure API_BASE_URL en config/portal.config.js.'
        );
    }

    /**
     * Fetches the dynamic config from the remote resolver endpoint.
     * This call may fail due to CORS in browser environments.
     * In Tizen native widget mode, CORS is not applied.
     */
    async _fetchLiveConfig() {
        const controller = new AbortController();
        const timeoutId  = setTimeout(() => controller.abort(), RESOLVER_TIMEOUT);

        try {
            console.log('[PORTAL] Contacting configuration server...');
            const response = await fetch(RESOLVER_URL, {
                method:  'GET',
                headers: { 'appkey': RESOLVER_APPKEY },
                signal:  controller.signal
            });
            clearTimeout(timeoutId);

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const data = await response.json();

            // resp_code === 0 means success from this server.
            if (data && data.resp_code === 0) {
                // The server returns domain names under keys like "portal_main".
                // Use portal_main as primary, portal_backup as secondary.
                const portalMain = data.portal_main || data['portal_main'];
                if (portalMain) {
                    const url = portalMain.startsWith('http') ? portalMain : `https://${portalMain}`;
                    this._validateHttps(url);
                    this._saveCache(url);
                    console.log('[PORTAL] Portal configuration resolved from live server.');
                    return { url };
                }
            }

            // If resp_code !== 0, the server requires specific request format or
            // authorization that this environment cannot provide.
            // Log the message without exposing internal data.
            console.warn('[PORTAL] Configuration server returned non-zero resp_code. Using fallback.');
            return null;

        } catch (err) {
            clearTimeout(timeoutId);
            if (err.name === 'AbortError') {
                throw new Error('Timeout al contactar el servidor de configuración.');
            }
            // CORS errors appear as TypeError in browsers.
            if (err instanceof TypeError) {
                throw new Error('CORS o red bloqueó el acceso al servidor de configuración. Normal en simulador web.');
            }
            throw err;
        }
    }

    /**
     * Validates that a URL uses HTTPS. Throws if not.
     */
    _validateHttps(url) {
        if (!url || !url.toLowerCase().startsWith('https://')) {
            throw new Error(`SECURITY: La URL resuelta no es HTTPS: "${url}". Rechazada.`);
        }
    }

    /**
     * Applies a resolved URL and transitions state to PORTAL_READY.
     */
    _applyConfig(url, source) {
        this._validateHttps(url);
        this.portalBaseUrl = url.replace(/\/$/, ''); // Strip trailing slash
        this.resolvedAt    = Date.now();
        this.source        = source;
        this._setState(RESOLVER_STATES.PORTAL_READY);
    }

    _buildResult() {
        return {
            portalBaseUrl: this.portalBaseUrl,
            source:        this.source,
            resolvedAt:    this.resolvedAt
        };
    }

    // ── Cache helpers ─────────────────────────────────────────────────────────

    _saveCache(url) {
        try {
            StorageManager.save(CACHE_KEY, { url, resolvedAt: Date.now() });
        } catch (e) { /* non-critical */ }
    }

    _loadCache() {
        try {
            const entry = StorageManager.get(CACHE_KEY, null);
            if (!entry || !entry.url || !entry.resolvedAt) return null;
            if (Date.now() - entry.resolvedAt > CACHE_TTL_MS) {
                StorageManager.remove(CACHE_KEY);
                return null;
            }
            return entry;
        } catch (e) {
            return null;
        }
    }

    // ── Public helpers ────────────────────────────────────────────────────────

    getPortalBaseUrl()  { return this.portalBaseUrl; }
    getState()          { return this.state; }
    isReady()           { return this.state === RESOLVER_STATES.PORTAL_READY; }
}

export const PortalResolver = new PortalResolverClass();
export { RESOLVER_STATES };
