import { PORTAL_CONFIG } from '../../config/portal.config.js';
import { APP_CONFIG } from '../../config/app.config.js';

/**
 * PortalClient.js
 *
 * HTTP client for all Portal API interactions.
 *
 * The base URL is set dynamically via setBaseUrl(), called by PortalResolver
 * after resolving the live configuration. Until setBaseUrl() is called the
 * client uses PORTAL_CONFIG.API_BASE_URL as a static fallback.
 *
 * Request/Response structures are based exclusively on evidence extracted
 * from the reference APK (classes.dex data-class toString() signatures):
 *
 *   TerminalAuthBean(authVersion=, deviceId=, mac=, sn=, platform=, appVersion=)
 *   TerminalAuthResult(returnCode=, token=, snToken=)
 *
 *   LoginBean(accountType=, username=, password=, loginType=)
 *   LoginResult(returnCode=)
 *   LoginResultData(userId=, userToken=, userInfo=)
 *   UserInfo(userId=, userName=, loginTime=, loginIp=, loginCountry=, remainingDays=)
 *
 *   Session validation: implicit via authenticated portal request (/playinfo).
 *   Logout: local-only (no remote /logout endpoint found in APK).
 *
 * TLS: HTTPS enforced — plain HTTP is rejected.
 * Logging: passwords are never logged; tokens are masked.
 */
class PortalClientClass {
    constructor() {
        this._baseUrl = PORTAL_CONFIG.API_BASE_URL || '';
        this.timeout  = PORTAL_CONFIG.REQUEST_TIMEOUT || 10000;
    }

    /**
     * Injects the resolved portal base URL.
     * Called by PortalResolver once the live config is obtained.
     * @param {string} url — HTTPS base URL e.g. "https://portal.example.com"
     */
    setBaseUrl(url) {
        if (!url || !url.toLowerCase().startsWith('https://')) {
            throw new Error('SECURITY: setBaseUrl() requires an HTTPS URL.');
        }
        this._baseUrl = url.replace(/\/$/, '');
        console.log('[PORTAL-CLIENT] Base URL configured.');
    }

    // ── Logging helpers ───────────────────────────────────────────────────────

    _maskToken(token) {
        if (!token) return 'null';
        if (token.length <= 8) return '****';
        return `********${token.substring(token.length - 4)}`;
    }

    _safeLogBody(rawBody) {
        try {
            const parsed = JSON.parse(rawBody);
            if (parsed.password !== undefined) parsed.password = '******';
            return JSON.stringify(parsed);
        } catch (_) {
            return '[body]';
        }
    }

    // ── Core request engine ───────────────────────────────────────────────────

    async _request(endpoint, options = {}) {
        const baseUrl = this._baseUrl;

        if (!baseUrl) {
            throw new Error(
                'AUTHENTICATION PROTOCOL INCOMPLETE: API_BASE_URL is not configured. ' +
                'Portal resolver must resolve the base URL before making requests.'
            );
        }

        if (!baseUrl.toLowerCase().startsWith('https://')) {
            throw new Error('SECURITY ERROR: Plain HTTP is not allowed. HTTPS is mandatory.');
        }

        const url = `${baseUrl}/${endpoint.replace(/^\//, '')}`;
        const controller = new AbortController();
        const timeoutId  = setTimeout(() => controller.abort(), this.timeout);

        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        };

        // Masked log headers
        const logHeaders = { ...headers };
        if (logHeaders['Authorization']) {
            const parts = logHeaders['Authorization'].split(' ');
            logHeaders['Authorization'] =
                parts.length === 2 && parts[0] === 'Bearer'
                    ? `Bearer ${this._maskToken(parts[1])}`
                    : '******';
        }

        console.log(
            `[AUTH-CLIENT] ${options.method || 'GET'} ${endpoint}`,
            '| Headers:', logHeaders,
            '| Body:', options.body ? this._safeLogBody(options.body) : 'null'
        );

        try {
            const response = await fetch(url, {
                ...options,
                headers,
                signal: controller.signal
            });

            console.log(`[AUTH-CLIENT] Response: ${response.status}`);

            if (!response.ok) {
                if (response.status === 401) throw new Error('Credenciales inválidas o sesión expirada.');
                if (response.status === 403) throw new Error('Acceso prohibido (403).');
                if (response.status >= 500)  throw new Error('Error interno del servidor (500).');
                throw new Error(`Error de red: HTTP ${response.status}`);
            }

            // Keep the abort timer armed until the body is fully read: a peer
            // that sends headers and then stalls the body would otherwise hang
            // response.json() forever (the timeout must cover body reads too).
            const data = await response.json();
            clearTimeout(timeoutId);
            return data;

        } catch (error) {
            clearTimeout(timeoutId);
            if (error.name === 'AbortError') {
                console.error(`[AUTH-CLIENT] Timeout: ${endpoint}`);
                throw new Error('El servidor tardó demasiado en responder (Timeout).');
            }
            console.error(`[AUTH-CLIENT] Error: ${error.message}`);
            throw error;
        }
    }

    // ── Authentication endpoints ──────────────────────────────────────────────

    /**
     * Terminal Authentication — Phase 1 of the login flow.
     * Validates device hardware identity against the portal.
     *
     * Bean: TerminalAuthBean(authVersion=, deviceId=, mac=, sn=, platform=, appVersion=)
     * Evidence: classes.dex toString() signature + mPortalApi.synchStartPlay(...HTTPS, PORTAL_MAIN,...)
     *
     * @param {Object} deviceParams — provided by DeviceManager
     */
    async terminalAuth(deviceParams) {
        // TerminalAuthBean — fields from APK data-class evidence
        const bean = {
            authVersion: '1.0',
            deviceId:    deviceParams.deviceId,
            mac:         deviceParams.mac,
            sn:          deviceParams.sn,
            platform:    deviceParams.platform,
            appVersion:  deviceParams.appVersion
        };

        return this._request('/login', {
            method: 'POST',
            body: JSON.stringify(bean)
        });
    }

    /**
     * User Login — Phase 2 of the login flow.
     * Submits user credentials and receives the userToken.
     *
     * Bean: LoginBean(accountType=, username=, password=, loginType=)
     * Evidence: classes.dex toString() signature + /login endpoint string
     *
     * @param {string} username
     * @param {string} password  — discarded immediately after call by AuthManager
     * @param {string} [termToken] — optional terminal auth token for Authorization header
     */
    async login(username, password, termToken) {
        // LoginBean — fields from APK data-class evidence
        const bean = {
            accountType: 'subscriber',
            username,
            password,
            loginType: 'account'
        };

        const headers = {};
        if (termToken) {
            headers['Authorization'] = `Bearer ${termToken}`;
        }

        return this._request('/login', {
            method: 'POST',
            headers,
            body: JSON.stringify(bean)
        });
    }

    /**
     * Implicit session validation via an authenticated portal request.
     * Evidence: No explicit /validate endpoint found in APK.
     * Uses /playinfo as a lightweight probe — a 401 response signals expiry.
     *
     * @param {string} userToken
     */
    async validateSession(userToken) {
        return this._request('/playinfo', {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${userToken}` }
        });
    }

    /**
     * Local-only logout — no remote endpoint found in APK.
     * This is a no-op placeholder; the real purge happens in AuthManager.
     * Kept for API compatibility with existing tests.
     */
    async logout(_userToken) {
        // Evidence: No /logout route found in APK string pool.
        // Logout is local-only: AuthManager.clearLocalSession().
        console.log('[AUTH-CLIENT] Logout: local-only (no remote endpoint).');
        return Promise.resolve({ ok: true });
    }

    // ── Data API stubs — PHASE 2, NOT WIRED ─────────────────────────────────
    // WARNING: no caller exists anywhere in the repository yet (verified by
    // grep during the telemetry audit). These shapes document the intended
    // Portal API contract for Phase 2 (see docs/AUTH_PROTOCOL.md and the
    // TODOs in config/app.config.js). Implement or delete them when wiring
    // the real portal; do not treat them as working endpoints.

    async getHome() {
        return Promise.resolve({
            hero_banner: {
                id: 1,
                title: 'Destacado: Xuper 4K HDR Showcase',
                image: 'assets/images/placeholder_banner.jpg',
                video_url: 'http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4'
            },
            categories: [
                { id: 'new_releases', name: 'Estrenos VOD', items: [] },
                { id: 'recommended',  name: 'Recomendados para ti', items: [] }
            ]
        });
    }

    async getLiveData() {
        return Promise.resolve({
            channels: [
                { id: 101, name: 'Xuper 4K Ultra',       number: 1, stream_url: 'http://mock-live/stream101.m3u8', logo: '' },
                { id: 102, name: 'Hydra HD Live',         number: 2, stream_url: 'http://mock-live/stream102.m3u8', logo: '' },
                { id: 103, name: 'Samsung Showcase TV',   number: 3, stream_url: 'http://mock-live/stream103.m3u8', logo: '' }
            ]
        });
    }

    async startPlayLive(_channelId) {
        return Promise.resolve({
            success: true,
            stream_url: 'http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
            drm: { type: 'none' }
        });
    }

    async getColumnContents(columnId) {
        return Promise.resolve({
            column_id: columnId,
            items: [
                { id: 201, title: 'Sears HDR Demo Movie', type: 'movie', url: 'http://mock-vod/201' },
                { id: 202, title: 'Nature UHD Showcase',  type: 'movie', url: 'http://mock-vod/202' }
            ]
        });
    }

    async startPlayVOD(_vodId) {
        return Promise.resolve({
            success: true,
            stream_url: 'http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
            drm: { type: 'none' }
        });
    }

    async getProgram(channelIds, startTime, endTime) {
        return Promise.resolve({
            programs: {
                101: [{ id: 5001, title: 'Noticias Xuper',  start: startTime, end: endTime, description: 'Noticiero matutino.' }],
                102: [{ id: 5002, title: 'Hydra Deportes', start: startTime, end: endTime, description: 'Resumen de jornada.' }]
            }
        });
    }

    async heartbeat() {
        return Promise.resolve({ status: 'alive' });
    }
}

export const PortalClient = new PortalClientClass();
