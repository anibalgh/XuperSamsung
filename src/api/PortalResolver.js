import { PORTAL_CONFIG } from '../../config/portal.config.js';
import { StorageManager } from '../storage/StorageManager.js';

/**
 * PortalResolver.js
 *
 * Resuelve la Base URL HTTPS del portal Xuper.
 *
 * ── D1: cadena de resolución real (docs/AUTH_PROTOCOL.md) ──────────────────
 *
 * El app original NO resuelve el portal vía un endpoint HTTP de configuración.
 * Los hosts del portal llegan despachados por push Alibaba accs y se cachean
 * en SharedPreferences "DomainCache"; el último recurso estático son los string
 * resources del APK, cifrados con 3DES (decodificados en el Lote A y
 * almacenados en PORTAL_CONFIG.FALLBACK_HOSTS).
 *
 * La premisa anterior de este fichero (resolver cc_info de yumao.puata.info
 * como fuente de portales) era incorrecta: cc_info es telemetría CCG, no el
 * resolver de portales (ver docs/TELEMETRY_INVENTORY.md). Se elimina.
 *
 * Cadena de resolución (orden de prioridad):
 *   1. Override manual PORTAL_CONFIG.API_BASE_URL (HTTPS obligatorio).
 *   2. Cache persistida válida (TTL 24h) — mecanismo para un futuro
 *      integración de dispatch (D1: el dispatch real vía push Alibaba accs no
 *      es reproducible desde un widget Tizen sin el SDK de Alibaba).
 *   3. Hosts fallback estáticos del APK (FALLBACK_HOSTS.portal_main).
 *   4. Nada disponible → PORTAL_RESOLUTION_FAILED.
 *
 * States: PORTAL_UNRESOLVED → RESOLVING_PORTAL → PORTAL_READY | PORTAL_ERROR
 */

const RESOLVER_STATES = {
    PORTAL_UNRESOLVED: 'PORTAL_UNRESOLVED',
    RESOLVING_PORTAL:  'RESOLVING_PORTAL',
    PORTAL_READY:      'PORTAL_READY',
    PORTAL_ERROR:      'PORTAL_ERROR'
};

const CACHE_KEY    = 'portal_config_cache';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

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
     * @param {boolean} [forceFresh=false] — Skip the persisted cache.
     * @returns {Promise<{portalBaseUrl: string, source: string, resolvedAt: number}>}
     */
    async resolve(forceFresh = false) {
        // Return immediately if already resolved.
        if (!forceFresh && this.state === RESOLVER_STATES.PORTAL_READY && this.portalBaseUrl) {
            console.log('[PORTAL] Using in-memory resolved config.');
            return this._buildResult();
        }

        this._setState(RESOLVER_STATES.RESOLVING_PORTAL);
        console.log('[PORTAL] Resolving portal configuration...');

        // 1. Manual override in portal.config.js (HTTPS obligatorio)
        const override = PORTAL_CONFIG.API_BASE_URL;
        if (override && override.toLowerCase().startsWith('https://')) {
            console.log('[PORTAL] Using manual override (API_BASE_URL).');
            this._applyConfig(override, 'fallback');
            return this._buildResult();
        }
        if (override) {
            // Override presente pero inseguro: se ignora con aviso explícito
            // (nunca se silencian los errores de configuración).
            console.warn('[PORTAL] API_BASE_URL configurado sin HTTPS — ignorado por seguridad.');
        }

        // 2. Persisted cache (TTL 24h)
        if (!forceFresh) {
            const cached = this._loadCache();
            if (cached) {
                console.log('[PORTAL] Using cached portal config (age:', Math.round((Date.now() - cached.resolvedAt) / 3600000), 'h).');
                this._applyConfig(cached.url, 'cache');
                return this._buildResult();
            }
        }

        // 3. Hosts fallback estáticos del APK (string resources 3DES, Lote A)
        const staticHost = PORTAL_CONFIG.FALLBACK_HOSTS && PORTAL_CONFIG.FALLBACK_HOSTS.portal_main;
        if (staticHost) {
            const url = `https://${staticHost}`;
            console.log('[PORTAL] Using static fallback host from APK string resources.');
            this._applyConfig(url, 'static-fallback');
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