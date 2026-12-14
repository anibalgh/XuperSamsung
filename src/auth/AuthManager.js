import { PortalClient } from '../api/PortalClient.js';
import { StorageManager } from '../storage/StorageManager.js';
import { DeviceManager } from '../device/DeviceManager.js';
import { AppState } from '../ui/AppState.js';
import { APP_CONFIG } from '../../config/app.config.js';

export const AUTH_STATES = {
    LOGGED_OUT:     'LOGGED_OUT',
    AUTHENTICATING: 'AUTHENTICATING',
    AUTHENTICATED:  'AUTHENTICATED',
    SESSION_EXPIRED:'SESSION_EXPIRED',
    ERROR:          'ERROR'
};

/**
 * AuthManager.js
 *
 * Manages the full authentication lifecycle:
 *
 *   PHASE 1 — Terminal Auth (TerminalAuthBean → TerminalAuthResult)
 *   PHASE 2 — User Login    (LoginBean → LoginResultData)
 *   RESTORE — Implicit session validation via authenticated /playinfo request
 *   LOGOUT  — Remote best-effort /v5/loginOut (D3) + local purge
 *
 * Token security rules:
 *   - Passwords are never stored and never logged (JS strings cannot be
 *     erased from the caller; the login view is replaced on success).
 *   - Tokens are never logged in full — always masked.
 *   - Tokens are stored only in SecureStorage (Tizen Key Manager / localStorage fallback).
 *   - Tokens are never included in AppState visible fields, debug overlays, or error messages.
 */
class AuthManagerClass {
    constructor() {
        this.userTokenKey     = 'user_session_token';
        this.userInfoKey      = 'user_profile_data';
        this.terminalTokenKey = 'terminal_session_token';
        this.state            = AUTH_STATES.LOGGED_OUT;
    }

    _setState(newState) {
        this.state = newState;
        AppState.set('authState', newState);
        console.log(`[AUTH-MANAGER] State → ${newState}`);
    }

    getState()       { return this.state; }
    isAuthenticated(){ return this.state === AUTH_STATES.AUTHENTICATED; }

    getCurrentUser() { return AppState.get('currentUser'); }

    // ── Session restoration ───────────────────────────────────────────────────

    /**
     * Attempts to restore a previously saved session on app start.
     *
     * Validation strategy (implicit — evidence: no /validate endpoint in APK):
     *   Send an authenticated GET /playinfo with the cached userToken.
     *   HTTP 200 → session is valid → AUTHENTICATED.
     *   HTTP 401/403 / network error → session expired → SESSION_EXPIRED.
     */
    async restoreSession() {
        console.log('[AUTH-MANAGER] Attempting session restore...');
        const cachedToken = StorageManager.getSecure(this.userTokenKey);
        const cachedUser  = StorageManager.getSecure(this.userInfoKey);

        if (!cachedToken || !cachedUser) {
            console.log('[AUTH-MANAGER] No cached session found.');
            this._setState(AUTH_STATES.LOGGED_OUT);
            return false;
        }

        console.log('[AUTH-MANAGER] Cached session found. Validating...');
        this._setState(AUTH_STATES.AUTHENTICATING);

        try {
            // Implicit validation — uses /playinfo as lightweight authenticated probe.
            // A 401/403 response throws and triggers the SESSION_EXPIRED path.
            await PortalClient.validateSession(cachedToken);

            AppState.set('currentUser', cachedUser);
            this._setState(AUTH_STATES.AUTHENTICATED);
            console.log('[AUTH-MANAGER] Session restored successfully.');
            return true;

        } catch (err) {
            console.warn('[AUTH-MANAGER] Session expired or invalid:', err.message);
            this.clearLocalSession();
            this._setState(AUTH_STATES.SESSION_EXPIRED);
            return false;
        }
    }

    // ── Login ─────────────────────────────────────────────────────────────────

    /**
     * Full login flow (2-phase):
     *   1. TerminalAuth — validates device hardware identity.
     *   2. User Login   — authenticates user credentials.
     *
     * The password variable is nulled immediately after the HTTPS call.
     *
     * @param {string} username
     * @param {string} password — never stored, never logged (JS strings cannot
     *                          be erased from the caller; see note below)
     * @returns {Promise<{success: boolean, error?: string}>}
     */
    async login(username, password) {
        console.log('[AUTH-MANAGER] Login initiated.');
        this._setState(AUTH_STATES.AUTHENTICATING);

        try {
            // Phase 1 — Terminal Authentication
            console.log('[AUTH] Phase 1: Terminal authentication...');
            const deviceParams = DeviceManager.getTerminalAuthParams(APP_CONFIG.version);
            const termResult   = await PortalClient.terminalAuth(deviceParams);

            // TerminalAuthResult(returnCode=, token=, snToken=)
            const termToken = termResult && (termResult.token || termResult.snToken);
            if (termToken) {
                StorageManager.saveSecure(this.terminalTokenKey, termToken);
                console.log('[AUTH] Terminal auth token obtained.');
            } else {
                console.warn('[AUTH] Terminal auth response did not include a token. Continuing without it.');
            }

            // Phase 2 — User Login
            console.log('[AUTH] Phase 2: User login...');
            const loginResult = await PortalClient.login(username, password, termToken || null);

            // Note: JS strings are passed by value — assigning null to the local
            // `password` parameter cannot erase the caller's string nor the DOM
            // field (the Router replaces the login view on success anyway).
            // The real protections are: the password is never stored (only
            // tokens are) and never logged (request bodies are masked).

            // LoginResultData(userId=, userToken=, userInfo=)
            const userToken = loginResult && (loginResult.userToken || loginResult.token);
            const userInfo  = loginResult && (loginResult.userInfo  || loginResult.user || { userId: loginResult.userId });

            if (userToken) {
                StorageManager.saveSecure(this.userTokenKey, userToken);
                StorageManager.saveSecure(this.userInfoKey, userInfo);
                AppState.set('currentUser', userInfo);
                this._setState(AUTH_STATES.AUTHENTICATED);
                console.log('[AUTH-MANAGER] Login successful.');
                return { success: true };
            } else {
                throw new Error('El servidor no devolvió un userToken válido.');
            }

        } catch (err) {
            // JS strings are passed by value: there is nothing to discard here.
            // The password is never stored and never logged (see login()).
            console.error('[AUTH-MANAGER] Login failed:', err.message);
            this._setState(AUTH_STATES.ERROR);
            return { success: false, error: err.message };
        }
    }

    // ── Logout ────────────────────────────────────────────────────────────────

    /**
     * Logs out the user: remote best-effort + local purge.
     *
     * D3: el endpoint remoto /api/portalCore/v5/loginOut existe en el APK
     * (sb/b.java). Se llama best-effort — un fallo remoto NO bloquea el
     * purge local, que es la fuente de verdad del estado.
     */
    async logout() {
        console.log('[AUTH-MANAGER] Logging out...');
        const cachedToken = StorageManager.getSecure(this.userTokenKey);
        await PortalClient.logout(cachedToken || '');
        this.clearLocalSession();
        this._setState(AUTH_STATES.LOGGED_OUT);
        console.log('[AUTH-MANAGER] Logout complete (remote best-effort + local purge).');
    }

    // ── Session helpers ───────────────────────────────────────────────────────

    /**
     * Purges all session keys from secure storage and resets app state.
     */
    clearLocalSession() {
        StorageManager.removeSecure(this.userTokenKey);
        StorageManager.removeSecure(this.userInfoKey);
        StorageManager.removeSecure(this.terminalTokenKey);
        AppState.set('currentUser', null);
    }
}

export const AuthManager = new AuthManagerClass();
