/**
 * StorageManager.js
 * Abstracts storage access for session, configurations, and user preferences.
 */
class StorageManagerClass {
    constructor() {
        this.prefix = 'xupersamsung_';
    }

    /**
     * Store a value under a key (objects are JSON-serialized)
     * @param {string} key 
     * @param {*} value 
     */
    save(key, value) {
        try {
            const serialized = JSON.stringify(value);
            localStorage.setItem(this.prefix + key, serialized);
            return true;
        } catch (e) {
            console.error(`[StorageManager] Failed to save key "${key}":`, e);
            return false;
        }
    }

    /**
     * Retrieve a value by key
     * @param {string} key 
     * @param {*} [defaultValue] 
     */
    get(key, defaultValue = null) {
        try {
            const item = localStorage.getItem(this.prefix + key);
            if (item === null) return defaultValue;
            return JSON.parse(item);
        } catch (e) {
            console.error(`[StorageManager] Failed to get key "${key}":`, e);
            return defaultValue;
        }
    }

    /**
     * Remove a stored key
     * @param {string} key 
     */
    remove(key) {
        try {
            localStorage.removeItem(this.prefix + key);
            return true;
        } catch (e) {
            console.error(`[StorageManager] Failed to remove key "${key}":`, e);
            return false;
        }
    }

    /**
     * Clear all application storage keys
     */
    clear() {
        try {
            // Only clear keys belonging to our prefix to avoid touching other widget data
            const keysToRemove = [];
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && key.startsWith(this.prefix)) {
                    keysToRemove.push(key);
                }
            }
            keysToRemove.forEach(k => localStorage.removeItem(k));
            return true;
        } catch (e) {
            console.error('[StorageManager] Failed to clear storage:', e);
            return false;
        }
    }
}

export const StorageManager = new StorageManagerClass();
