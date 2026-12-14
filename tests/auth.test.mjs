/**
 * tests/auth.test.mjs
 *
 * Unit tests for the AuthManager flow — actualizado con el wire D1 real
 * (docs/AUTH_PROTOCOL.md, sección D1):
 *
 *   - Endpoints reales: /api/portalCore/terminalAuth y /api/portalCore/v8/login.
 *   - Body de request cifrado: hex(Base64(3DES-ECB/PKCS5(JSON)) — el mock
 *     fetch DESCIFRA el body con el mismo módulo cripto del port (integración
 *     de ida y vuelta: PortalClient cifra, el mock descifra y viceversa).
 *   - Headers de identidad: apk / apkVer / spkgVer.
 *   - Password transformada: md5hex(pwd+salt)+AES_b64(pwd) — el mock verifica
 *     que la password del body es exactamente transformPassword().
 *   - Response envelope {returnCode, data(cifrado)} — el mock CIFRA el data.
 *   - Logout: remote best-effort /api/portalCore/v5/loginOut (D3) + purge local.
 */

import { AuthManager, AUTH_STATES } from '../src/auth/AuthManager.js';
import { PortalClient }              from '../src/api/PortalClient.js';
import { StorageManager }            from '../src/storage/StorageManager.js';
import { PORTAL_CONFIG }             from '../config/portal.config.js';
import {
    deriveSessionKey,
    encryptBody,
    decryptDataField,
    transformPassword
} from '../src/crypto/portal-crypto.js';

// ── Browser Global Polyfills ──────────────────────────────────────────────────

globalThis.localStorage = {
    store: {},
    getItem(key)        { return this.store[key] ?? null; },
    setItem(key, value) { this.store[key] = String(value); },
    removeItem(key)     { delete this.store[key]; },
    clear()             { this.store = {}; },
    get length()        { return Object.keys(this.store).length; },
    key(index)          { return Object.keys(this.store)[index] ?? null; }
};

globalThis.tizen   = undefined;
globalThis.webapis = undefined;

class MockAbortController {
    constructor() { this.signal = { aborted: false }; }
    abort()       { this.signal.aborted = true; }
}
globalThis.AbortController = MockAbortController;

// ── Mock fetch (wire-aware: descifra requests, cifra responses) ──────────────

const S = deriveSessionKey(PORTAL_CONFIG.PORTAL_KEY_HEX);

let mockFetchHandler = null;
globalThis.fetch = async (url, options) => {
    if (mockFetchHandler) return mockFetchHandler(url, options);
    return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
};

/** Descifra el body cifrado de un request del PortalClient. */
function decodeRequestBody(options) {
    return JSON.parse(decryptDataField(options.body, S));
}

/** Construye una response JSON con el campo `data` cifrado (envelope real). */
function wireResponse(dataObj) {
    return {
        ok:   true,
        status: 200,
        json: async () => ({
            returnCode: '0',
            errorMessage: '',
            data: encryptBody(JSON.stringify(dataObj), S)
        })
    };
}

// ── Test Helpers ──────────────────────────────────────────────────────────────

let testsPassed = 0;
let testsFailed = 0;

function assert(condition, message) {
    if (condition) {
        console.log(`  ✓ PASS: ${message}`);
        testsPassed++;
    } else {
        console.error(`  ✗ FAIL: ${message}`);
        testsFailed++;
    }
}

async function runTest(name, fn) {
    console.log(`\n[TEST] Running: ${name}`);
    // Reset localStorage and fetch mock before each test
    globalThis.localStorage.clear();
    mockFetchHandler = null;
    // Reset auth state
    AuthManager.state = AUTH_STATES.LOGGED_OUT;
    try {
        await fn();
    } catch (e) {
        console.error(`  ✗ ERROR during test execution: ${e.message}`, e.stack);
        testsFailed++;
    }
}

// ── Configure PortalClient base URL ───────────────────────────────────────────
PortalClient.setBaseUrl('https://api.mock-xuper.com');

// ── Test Suite ────────────────────────────────────────────────────────────────

async function main() {
    console.log('==========================================');
    console.log('  Xuper Samsung AuthManager Test Suite');
    console.log('==========================================');

    // ── Test 1: Successful Login (2-phase, wire D1) ──────────────────────────
    await runTest('Login Success (2-phase: terminal auth + user login, wire D1)', async () => {
        let terminalAuthCalled = false;
        let userLoginCalled    = false;
        let identityHeadersOk  = false;

        mockFetchHandler = (url, options) => {
            // Phase 1 — Terminal auth: /api/portalCore/terminalAuth
            if (url.includes('/api/portalCore/terminalAuth') && !terminalAuthCalled) {
                terminalAuthCalled = true;
                identityHeadersOk = options.headers['apk'] === PORTAL_CONFIG.APK_IDENTITY.pkg &&
                                    options.headers['apkVer'] === PORTAL_CONFIG.APK_IDENTITY.apkVer &&
                                    options.headers['spkgVer'] === PORTAL_CONFIG.APK_IDENTITY.spkgVer;
                const body = decodeRequestBody(options);
                // TerminalAuthBean must include all required fields
                assert(!!body.authVersion, 'TerminalAuthBean.authVersion present');
                assert(!!body.deviceId,   'TerminalAuthBean.deviceId present');
                assert(!!body.platform,   'TerminalAuthBean.platform present');
                return wireResponse({ token: 'mock_terminal_token', snToken: 'mock_sn_token' });
            }
            // Phase 2 — User login: /api/portalCore/v8/login
            if (url.includes('/api/portalCore/v8/login') && terminalAuthCalled) {
                userLoginCalled = true;
                const body = decodeRequestBody(options);
                assert(body.accountType !== undefined,  'LoginBean.accountType present');
                assert(body.loginType   === '1',             'common field loginType = 1 (zb/b.java j())');
                assert(body.userName    === 'test_user','LoginBean.userName sent correctly');
                assert(body.password    === transformPassword('secret'),
                       'Password enviada transformada md5hex+AES_b64 (nunca en claro ni logueada)');
                return wireResponse({
                    userToken: 'mock_user_session_token',
                    userInfo:  { userId: 123, userName: 'test_user', remainingDays: 30 }
                });
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };

        const result = await AuthManager.login('test_user', 'secret');
        assert(result.success === true,                              'AuthManager.login returns success = true');
        assert(AuthManager.isAuthenticated(),                          'AuthManager state is AUTHENTICATED');
        assert(terminalAuthCalled,                                      'Terminal auth phase was executed');
        assert(userLoginCalled,                                          'User login phase was executed');
        assert(identityHeadersOk,                                         'Identity headers apk/apkVer/spkgVer present');
        const savedToken = StorageManager.getSecure('user_session_token');
        assert(savedToken === 'mock_user_session_token',                  'userToken saved securely');
    });

    // ── Test 2: Login Failure (401) ───────────────────────────────────────────
    await runTest('Login Failure (Unauthorized 401)', async () => {
        let callCount = 0;
        mockFetchHandler = () => {
            callCount++;
            // Phase 1 succeeds
            if (callCount === 1) {
                return wireResponse({ token: 'term_token' });
            }
            // Phase 2 fails with 401
            return { ok: false, status: 401, json: async () => ({ error: 'Invalid credentials' }) };
        };

        const result = await AuthManager.login('wrong', 'bad');
        assert(result.success === false,                             'Login returns success = false');
        assert(AuthManager.isAuthenticated() === false,                 'State is not AUTHENTICATED');
        assert(result.error.includes('Credenciales inválidas'),         'User-friendly error message');
    });

    // ── Test 3: Network Failure ───────────────────────────────────────────────
    await runTest('Login Network Error', async () => {
        mockFetchHandler = () => { throw new TypeError('Failed to fetch'); };

        const result = await AuthManager.login('test_user', 'pass');
        assert(result.success === false,                             'Login fails on network issue');
        assert(AuthManager.getState() === AUTH_STATES.ERROR,            'Auth state changes to ERROR');
    });

    // ── Test 4: Session Restore — Success via /playinfo probe ─────────────────
    await runTest('Session Restore Success (implicit via /playinfo)', async () => {
        StorageManager.saveSecure('user_session_token', 'valid_token');
        StorageManager.saveSecure('user_profile_data',  { userId: 123, userName: 'restored_user' });

        mockFetchHandler = (url) => {
            // validateSession() probes /playinfo
            if (url.includes('/playinfo')) {
                return { ok: true, status: 200, json: async () => ({ data: [] }) };
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };

        const restored = await AuthManager.restoreSession();
        assert(restored === true,                                       'Session restore returns true');
        assert(AuthManager.isAuthenticated(),                             'User is authenticated after restore');
        const user = AuthManager.getCurrentUser();
        assert(user && user.userName === 'restored_user',                 'Profile retrieved correctly');
    });

    // ── Test 5: Session Restore — Expired (401 on /playinfo) ─────────────────
    await runTest('Session Restore Expired (401 on /playinfo)', async () => {
        StorageManager.saveSecure('user_session_token', 'expired_token');
        StorageManager.saveSecure('user_profile_data',  { userId: 123, userName: 'expired_user' });

        mockFetchHandler = (url) => {
            if (url.includes('/playinfo')) {
                return { ok: false, status: 401, json: async () => ({ error: 'Expired' }) };
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };

        const restored = await AuthManager.restoreSession();
        assert(restored === false,                                        'Session restore returns false');
        assert(AuthManager.isAuthenticated() === false,                      'User is not authenticated');
        assert(StorageManager.getSecure('user_session_token') === null,      'Expired tokens are cleared');
    });

    // ── Test 6: Logout — remote best-effort (D3) + local purge ───────────────
    await runTest('Logout — remote loginOut best-effort (D3) + local purge', async () => {
        StorageManager.saveSecure('user_session_token', 'valid_token');
        StorageManager.saveSecure('user_profile_data',  { userId: 123 });
        AuthManager.state = AUTH_STATES.AUTHENTICATED;

        let remoteLogoutCalled = false;
        mockFetchHandler = (url) => {
            if (url.includes('/api/portalCore/v5/loginOut')) {
                remoteLogoutCalled = true;
                return wireResponse({ ok: true });
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };

        await AuthManager.logout();
        // D3: /v5/loginOut existe en el APK → se llama best-effort; el purge
        // local es la fuente de verdad y siempre ocurre.
        assert(remoteLogoutCalled === true,                                 'Remote loginOut called (best-effort)');
        assert(AuthManager.isAuthenticated() === false,                        'State set to LOGGED_OUT');
        assert(StorageManager.getSecure('user_session_token') === null,         'Local tokens cleared');
    });

    // ── Test 7: Logout — purge local aunque el remoto falle ───────────────────
    await runTest('Logout — local purge proceeds when remote loginOut fails', async () => {
        StorageManager.saveSecure('user_session_token', 'valid_token');
        AuthManager.state = AUTH_STATES.AUTHENTICATED;

        // Todo remoto falla (404) — el logout local debe completarse igual.
        mockFetchHandler = () => ({ ok: false, status: 404, json: async () => ({}) });

        await AuthManager.logout();
        assert(AuthManager.isAuthenticated() === false,                        'State LOGGED_OUT despite remote failure');
        assert(StorageManager.getSecure('user_session_token') === null,         'Local tokens cleared despite remote failure');
    });

    // ── Summary ───────────────────────────────────────────────────────────────
    console.log('\n==========================================');
    console.log(`  TEST RESULTS: ${testsPassed} passed, ${testsFailed} failed`);
    console.log('==========================================\n');
    process.exit(testsFailed > 0 ? 1 : 0);
}

main();