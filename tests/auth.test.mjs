/**
 * tests/auth.test.mjs
 *
 * Unit tests for the AuthManager flow updated for Phase 4.6.
 *
 * Changes from previous version:
 *   - Base URL is now set via PortalClient.setBaseUrl() (not PORTAL_CONFIG).
 *   - Terminal auth endpoint is /login (not /api/v1/terminal/auth).
 *   - User login endpoint is /login (not /api/v1/user/login).
 *   - Response token field is userToken (not token) from LoginResultData.
 *   - Session validation endpoint is /playinfo (implicit, not /session/validate).
 *   - Logout is local-only (no remote endpoint in APK).
 */

import { AuthManager, AUTH_STATES } from '../src/auth/AuthManager.js';
import { PortalClient }              from '../src/api/PortalClient.js';
import { StorageManager }            from '../src/storage/StorageManager.js';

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

// ── Mock fetch ────────────────────────────────────────────────────────────────

let mockFetchHandler = null;
globalThis.fetch = async (url, options) => {
    if (mockFetchHandler) return mockFetchHandler(url, options);
    return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
};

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

// ── Configure PortalClient base URL (replaces PORTAL_CONFIG injection) ────────
PortalClient.setBaseUrl('https://api.mock-xuper.com');

// ── Test Suite ────────────────────────────────────────────────────────────────

async function main() {
    console.log('==========================================');
    console.log('  Xuper Samsung AuthManager Test Suite');
    console.log('==========================================');

    // ── Test 1: Successful Login (2-phase) ────────────────────────────────────
    await runTest('Login Success (2-phase: terminal auth + user login)', async () => {
        let terminalAuthCalled = false;
        let userLoginCalled    = false;

        mockFetchHandler = (url, options) => {
            // Phase 1 — Terminal auth (/login with TerminalAuthBean fields)
            if (url.includes('/login') && !terminalAuthCalled) {
                terminalAuthCalled = true;
                const body = JSON.parse(options.body);
                // TerminalAuthBean must include all required fields
                assert(!!body.authVersion, 'TerminalAuthBean.authVersion present');
                assert(!!body.deviceId,   'TerminalAuthBean.deviceId present');
                assert(!!body.platform,   'TerminalAuthBean.platform present');
                return {
                    ok:   true,
                    status: 200,
                    json: async () => ({ returnCode: 0, token: 'mock_terminal_token', snToken: 'mock_sn_token' })
                };
            }
            // Phase 2 — User login (/login with LoginBean fields)
            if (url.includes('/login') && terminalAuthCalled) {
                userLoginCalled = true;
                const body = JSON.parse(options.body);
                assert(body.accountType === 'subscriber', 'LoginBean.accountType = subscriber');
                assert(body.loginType   === 'account',    'LoginBean.loginType = account');
                assert(body.username    === 'test_user',  'Username sent correctly');
                assert(body.password    === 'secret',     'Password sent (never logged)');
                return {
                    ok:   true,
                    status: 200,
                    json: async () => ({
                        returnCode: 0,
                        userToken:  'mock_user_session_token',
                        userInfo:   { userId: 123, userName: 'test_user', remainingDays: 30 }
                    })
                };
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };

        const result = await AuthManager.login('test_user', 'secret');
        assert(result.success === true,                              'AuthManager.login returns success = true');
        assert(AuthManager.isAuthenticated(),                        'AuthManager state is AUTHENTICATED');
        assert(terminalAuthCalled,                                   'Terminal auth phase was executed');
        assert(userLoginCalled,                                      'User login phase was executed');
        const savedToken = StorageManager.getSecure('user_session_token');
        assert(savedToken === 'mock_user_session_token',             'userToken saved securely');
    });

    // ── Test 2: Login Failure (401) ───────────────────────────────────────────
    await runTest('Login Failure (Unauthorized 401)', async () => {
        let callCount = 0;
        mockFetchHandler = () => {
            callCount++;
            // Phase 1 succeeds
            if (callCount === 1) {
                return { ok: true, status: 200, json: async () => ({ token: 'term_token' }) };
            }
            // Phase 2 fails with 401
            return { ok: false, status: 401, json: async () => ({ error: 'Invalid credentials' }) };
        };

        const result = await AuthManager.login('wrong', 'bad');
        assert(result.success === false,                             'Login returns success = false');
        assert(AuthManager.isAuthenticated() === false,              'State is not AUTHENTICATED');
        assert(result.error.includes('Credenciales inválidas'),      'User-friendly error message');
    });

    // ── Test 3: Network Failure ───────────────────────────────────────────────
    await runTest('Login Network Error', async () => {
        mockFetchHandler = () => { throw new TypeError('Failed to fetch'); };

        const result = await AuthManager.login('test_user', 'pass');
        assert(result.success === false,                             'Login fails on network issue');
        assert(AuthManager.getState() === AUTH_STATES.ERROR,         'Auth state changes to ERROR');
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
        assert(restored === true,                                    'Session restore returns true');
        assert(AuthManager.isAuthenticated(),                        'User is authenticated after restore');
        const user = AuthManager.getCurrentUser();
        assert(user && user.userName === 'restored_user',            'Profile retrieved correctly');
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
        assert(AuthManager.isAuthenticated() === false,                   'User is not authenticated');
        assert(StorageManager.getSecure('user_session_token') === null,   'Expired tokens are cleared');
    });

    // ── Test 6: Logout — Local Only ───────────────────────────────────────────
    await runTest('Logout — Local only (no remote endpoint in APK)', async () => {
        StorageManager.saveSecure('user_session_token', 'valid_token');
        StorageManager.saveSecure('user_profile_data',  { userId: 123 });
        AuthManager.state = AUTH_STATES.AUTHENTICATED;

        let remoteLogoutCalled = false;
        mockFetchHandler = (url) => {
            if (url.includes('/logout')) {
                remoteLogoutCalled = true;
                return { ok: true, status: 200, json: async () => ({}) };
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };

        await AuthManager.logout();
        // Evidence: no /logout endpoint in APK string pool → must be local only
        assert(remoteLogoutCalled === false,                              'No remote /logout call (local-only)');
        assert(AuthManager.isAuthenticated() === false,                   'State set to LOGGED_OUT');
        assert(StorageManager.getSecure('user_session_token') === null,   'Local tokens cleared');
    });

    // ── Summary ───────────────────────────────────────────────────────────────
    console.log('\n==========================================');
    console.log(`  TEST RESULTS: ${testsPassed} passed, ${testsFailed} failed`);
    console.log('==========================================\n');
    process.exit(testsFailed > 0 ? 1 : 0);
}

main();
