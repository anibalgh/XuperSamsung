/**
 * AppState.js
 * Tracks central application state and notifies observers of changes.
 */
class ApplicationState {
    constructor() {
        this.state = {
            currentUser: null,
            currentView: 'splash',
            deviceInfo: {
                model: 'Unknown TV',
                uid: '0000000000000000',
                ip: '127.0.0.1'
            },
            playback: {
                status: 'IDLE', // IDLE, PREPARING, PLAYING, PAUSED, STOPPED
                currentUrl: '',
                duration: 0,
                currentTime: 0
            },
            favorites: [],
            settings: {
                debugMode: true,
                showSimulatorBadge: true
            }
        };

        this.listeners = new Map();
    }

    /**
     * Get the entire state or a specific key
     * @param {string} [key]
     */
    get(key) {
        if (key) {
            return this.state[key];
        }
        return this.state;
    }

    /**
     * Update state and notify listeners registered for that key
     * @param {string} key
     * @param {*} value
     */
    set(key, value) {
        const oldValue = this.state[key];
        this.state[key] = value;

        if (this.listeners.has(key)) {
            this.listeners.get(key).forEach(callback => {
                try {
                    callback(value, oldValue);
                } catch (e) {
                    console.error(`[AppState] Error in listener for key "${key}":`, e);
                }
            });
        }
    }

    /**
     * Subscribe to changes on a specific state key
     * @param {string} key
     * @param {Function} callback
     * @returns {Function} unsubscribe function
     */
    subscribe(key, callback) {
        if (!this.listeners.has(key)) {
            this.listeners.set(key, []);
        }
        this.listeners.get(key).push(callback);

        // Return unsubscribe function.
        // NOTE: the filtered list must replace the entry in this.listeners
        // (the listener registry), not in this.state (the data store).
        return () => {
            const list = this.listeners.get(key);
            if (list) {
                this.listeners.set(key, list.filter(cb => cb !== callback));
            }
        };
    }
}

export const AppState = new ApplicationState();
