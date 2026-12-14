import { PORTAL_CONFIG } from '../../config/portal.config.js';
import { APP_CONFIG } from '../../config/app.config.js';
import {
    deriveSessionKey,
    encryptBody,
    decryptDataField,
    transformPassword
} from '../crypto/portal-crypto.js';

/**
 * PortalClient.js
 *
 * HTTP client for all Portal API interactions.
 *
 * The base URL is set dynamically via setBaseUrl(), called by PortalResolver
 * after resolving the live configuration. Until setBaseUrl() is called the
 * client uses PORTAL_CONFIG.API_BASE_URL as a static fallback.
 *
 * ── D1: protocolo real verificado en vivo (docs/AUTH_PROTOCOL.md) ──────────
 *
 * Wire del portal Xuper (verificado contra el servicio real, D1):
 *
 *   Request body  : hex(Base64(3DES-ECB/PKCS5(JSON UTF-8)))   [fc/b/b()]
 *   Response body : JSON envelope {returnCode, errorMessage, data}
 *                   donde `data` viaja cifrado con el mismo pipeline
 *                   [fc/b/a()]; "0"/"1" en returnCode según endpoint.
 *   Clave de body : e(S)[:24], con S derivada de PORTAL_KEY (k2/b/g.java).
 *   Headers       : Content-Type application/json;charset=utf-8,
 *                   apk, apkVer, spkgVer  [zb/a.java interceptor okhttp].
 *   Password      : el app NO envía la password en claro —
 *                   transformPassword() = md5hex(pwd+salt)+AES_b64(pwd)
 *                   [k2/b/c.java c()]; medido en D1: el portal gatea clientes
 *                   crudos por ATTESTATION (portalCode/sn/drmId/authCode),
 *                   no por la password (claro y transformado dan el mismo
 *                   resultado contra el gate).
 *
 * Campos comunes que el app inyecta en TODO body vía interceptor [zb/b/a()]:
 *   loginType, appLanguage, apkVersion, sysVersion, appId, hardwareInfo,
 *   model, product, reserve1, portalCode, deviceToken, sn, drmId, sdkVer.
 * El port declara los que puede identificar y deja el resto como hueco de
 * attestation documentado (causa del gating de clientes crudos, D1).
 *
 * Request/Response structures are based exclusively on evidence extracted
 * from the reference APK (classes.dex data-class toString() signatures):
 *
 *   TerminalAuthBean(authVersion=, deviceId=, mac=, sn=, platform=, appVersion=)
 *   TerminalAuthResult(returnCode=, token=, snToken=)
 *
 *   LoginBean(accountType=, userName=, password=, type=, macAddr=, areaCode=,
 *             verificationCode=, verificationToken=, matadata=, signdata=,
 *             userToken=, channel=)
 *   LoginResult(returnCode=)
 *   LoginResultData(userId=, userToken=, userInfo=)
 *   UserInfo(userId=, userName=, loginTime=, loginIp=, loginCountry=, remainingDays=)
 *
 *   Session validation: implicit via authenticated portal request (/playinfo).
 *   Logout: remote /api/portalCore/v5/loginOut exists (D3) + local purge.
 *
 * TLS: HTTPS enforced — plain HTTP is rejected.
 * Logging: passwords are never logged; tokens are masked.
 */
class PortalClientClass {
    constructor() {
        this._baseUrl = PORTAL_CONFIG.API_BASE_URL || '';
        this.timeout  = PORTAL_CONFIG.REQUEST_TIMEOUT || 10000;
        this._S       = null; // sesión 3DES (derivada perezosamente de PORTAL_KEY)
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
            if (parsed.user_password_new !== undefined) parsed.user_password_new = '******';
            return JSON.stringify(parsed);
        } catch (_) {
            return '[body]';
        }
    }

    // ── Session key (D1) ──────────────────────────────────────────────────────

    /**
     * Clave de sesión S del protocolo: derivada del metadata PORTAL_KEY del
     * APK vía la cadena hex → Base64-custom → 3DES-descifrar → unpad
     * (k2/b/g.java + jb/b/a.java). Ver docs/AUTH_PROTOCOL.md sección D1.
     */
    _sessionKey() {
        if (!this._S) {
            this._S = deriveSessionKey(PORTAL_CONFIG.PORTAL_KEY_HEX);
            console.log('[AUTH-CLIENT] Session key S derived from PORTAL_KEY.');
        }
        return this._S;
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

    // ── Wire layer (D1): cifrado de body + headers de identidad ──────────────

    /**
     * Campos comunes que el app inyecta en TODO request body vía el
     * interceptor zb/b/a(). El port declara los que puede identificar;
     * portalCode/deviceToken/drmId/sn reales dependen de la attestation
     * del dispositivo (hueco documentado, causa del gating D1).
     */
    _commonBodyFields() {
        return {
            // loginType real del app: "1" o "2" (zb/b.java j(): c() ? "2" : "1")
            loginType:   '1',
            appLanguage: 'es',
            apkVersion:  PORTAL_CONFIG.APK_IDENTITY.apkVer,
            sysVersion:  '33',
            appId:       PORTAL_CONFIG.APK_IDENTITY.pkg,
            hardwareInfo: 'tizen-web',
            model:       'XuperSamsung-Port',
            product:     'tizen',
            reserve1:    '',
            portalCode:  '',
            deviceToken: '',
            sn:          '',
            drmId:       '',
            sdkVer:      1
        };
    }

    /**
     * Real wire POST: body = hex(Base64(3DES-ECB/PKCS5(JSON))), headers
     * apk/apkVer/spkgVer, y descifrado del envelope de respuesta.
     */
    async _wireRequest(endpointPath, bodyObj, extraHeaders = {}) {
        const S       = this._sessionKey();
        const merged  = { ...this._commonBodyFields(), ...bodyObj };
        const payload = encryptBody(JSON.stringify(merged), S);

        const headers = {
            'Content-Type': 'application/json;charset=utf-8',
            'apk':          PORTAL_CONFIG.APK_IDENTITY.pkg,
            'apkVer':       PORTAL_CONFIG.APK_IDENTITY.apkVer,
            'spkgVer':      PORTAL_CONFIG.APK_IDENTITY.spkgVer,
            ...extraHeaders
        };

        const envelope = await this._request(endpointPath, {
            method: 'POST',
            headers,
            body: payload
        });

        return this._unwrapEnvelope(envelope, S);
    }

    /**
     * Envelope de respuesta del portal: {returnCode, errorMessage, data}.
     * `data` viaja cifrado (hex-Base64-3DES) y se descifra con la misma
     * clave de sesión S. Si el data descifrado es un objeto JSON plano, se
     * mescla en el nivel superior (AuthManager consume .userToken/.token
     * directamente, como haría Gson con el POJO deserializado).
     */
    _unwrapEnvelope(envelope, S) {
        if (!envelope || typeof envelope !== 'object') return envelope;

        const out = { ...envelope };
        if (typeof out.data === 'string' && out.data.length > 0 &&
            /^[0-9a-fA-F]+$/.test(out.data)) {
            try {
                const plain = decryptDataField(out.data, S);
                try {
                    const parsed = JSON.parse(plain);
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                        Object.assign(out, parsed); // POJO-style merge
                    } else {
                        out.data = parsed;
                    }
                } catch (_) {
                    out.data = plain; // data plano no-JSON
                }
            } catch (err) {
                console.warn('[AUTH-CLIENT] No se pudo descifrar el campo data:', err.message);
            }
        }
        return out;
    }

    // ── Authentication endpoints (D1: rutas reales del APK) ──────────────────

    /**
     * Terminal Authentication — Phase 1 of the login flow.
     * Validates device hardware identity against the portal.
     * Ruta real: POST /api/portalCore/terminalAuth (sb/b.java).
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

        return this._wireRequest(PORTAL_CONFIG.ENDPOINTS.terminalAuth, bean);
    }

    /**
     * User Login — Phase 2 of the login flow.
     * Ruta real: POST /api/portalCore/v8/login (sb/b.java I0()).
     *
     * LoginBean (Gson serializa con los nombres de campo Java):
     *   accountType, userName, password, type, macAddr, areaCode,
     *   verificationCode, verificationToken, matadata, signdata,
     *   userToken, channel
     *
     * La password se envía transformada (k2/b/c.java c()):
     *   md5hex(pwd + salt) + AES-ECB-b64(pwd)   [transformPassword()]
     * Medido en D1: claro y transformado reciben el mismo gate de
     * attestation — el gate NO depende de la password.
     *
     * @param {string} username
     * @param {string} password  — discarded immediately after call by AuthManager
     * @param {string} [termToken] — optional terminal auth token (body userToken)
     */
    async login(username, password, termToken) {
        const bean = {
            accountType: '1',
            userName:    username,
            password:    transformPassword(password),
            type:        'account',
            macAddr:     '',
            areaCode:    '',
            userToken:   termToken || ''
        };

        return this._wireRequest(PORTAL_CONFIG.ENDPOINTS.login, bean);
    }

    /**
     * Remote logout — POST /api/portalCore/v5/loginOut (D3).
     * Best-effort: el purge local de AuthManager es la fuente de verdad;
     * un fallo remoto no debe bloquear el logout local.
     */
    async loginOut(userToken) {
        try {
            return await this._wireRequest(PORTAL_CONFIG.ENDPOINTS.loginOut, {
                userToken: userToken || ''
            });
        } catch (err) {
            console.warn('[AUTH-CLIENT] Remote loginOut failed (local purge still proceeds):', err.message);
            return { ok: false, error: err.message };
        }
    }

    /**
     * SN token — POST /api/portalCore/v3/snToken.
     * SnTokenBean se construye a partir de la identidad del dispositivo
     * (bc/f.java: SnTokenBean(j, y, p, w, l, u, v, q, k, ...)).
     */
    async snToken(deviceParams) {
        const bean = {
            sn:       deviceParams ? deviceParams.sn       : '',
            deviceId: deviceParams ? deviceParams.deviceId : '',
            mac:      deviceParams ? deviceParams.mac      : ''
        };
        return this._wireRequest(PORTAL_CONFIG.ENDPOINTS.snToken, bean);
    }

    /**
     * Device activation — POST /api/portalCore/v8/active.
     * ActiveBean(snToken=...). El portalCode lo emite el servidor en este
     * flujo (LoginResultData.portalCodeList) — D1: es parte de la cadena
     * de attestation que desbloquea login desde clientes que lo reproducen.
     */
    async active(snToken) {
        return this._wireRequest(PORTAL_CONFIG.ENDPOINTS.active, {
            snToken: snToken || ''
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
     * Logout — remoto best-effort (/v5/loginOut, D3) + purge local.
     * AuthManager.clearLocalSession() es la fuente de verdad del estado.
     */
    async logout(userToken) {
        console.log('[AUTH-CLIENT] Logout: remote loginOut best-effort + local purge.');
        return this.loginOut(userToken);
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