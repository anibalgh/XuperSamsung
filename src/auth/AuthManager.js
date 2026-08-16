import { PortalClient } from '../api/PortalClient.js';
import { StorageManager } from '../storage/StorageManager.js';
import { AppState } from '../ui/AppState.js';

/**
 * AuthManager.js
 * Coordinates login states, token persistence, and logout pipelines.
 */
class AuthManagerClass {
    constructor() {
        this.userTokenKey = 'user_session_token';
        this.userInfoKey = 'user_profile_data';
    }

    /**
     * Check if there's an existing session on load
     */
    init() {
        const cachedToken = StorageManager.get(this.userTokenKey);
        const cachedUser = StorageManager.get(this.userInfoKey);

        if (cachedToken && cachedUser) {
            console.log('[AuthManager] Session restored for user:', cachedUser.username);
            AppState.set('currentUser', cachedUser);
        } else {
            AppState.set('currentUser', null);
        }
    }

    /**
     * Attempts a login through PortalClient
     * @param {string} username 
     * @param {string} password 
     */
    async login(username, password) {
        console.log('[AuthManager] Attempting login for:', username);
        
        try {
            const response = await PortalClient.login(username, password);
            if (response.success && response.token) {
                // Save to local persistence
                StorageManager.save(this.userTokenKey, response.token);
                StorageManager.save(this.userInfoKey, response.user);
                
                // Update Application State
                AppState.set('currentUser', response.user);
                console.log('[AuthManager] Login successful. Profile stored.');
                return { success: true };
            }
            return { success: false, error: 'Credenciales inválidas' };
        } catch (e) {
            console.error('[AuthManager] Login exception:', e);
            return { success: false, error: 'Error del servidor durante la conexión' };
        }
    }

    /**
     * Clear session token and log out the user
     */
    async logout() {
        console.log('[AuthManager] Logging out...');
        try {
            await PortalClient.logout();
        } catch (e) {
            // Proceed anyway even if server request fails to avoid locking UI
            console.warn('[AuthManager] Server logout failed, clearing local session anyway.', e);
        }

        // Clear local storage
        StorageManager.remove(this.userTokenKey);
        StorageManager.remove(this.userInfoKey);

        // Update application state
        AppState.set('currentUser', null);
    }

    /**
     * Checks check status helper
     */
    isAuthenticated() {
        return AppState.get('currentUser') !== null;
    }

    /**
     * Get active token
     */
    getAuthToken() {
        return StorageManager.get(this.userTokenKey);
    }
}

export const AuthManager = new AuthManagerClass();
