/**
 * RemoteController.js
 * Centralizes input management for PC Keyboard Simulation and Tizen Remote Controllers.
 * Decouples layout interaction from physical code definitions.
 */

class KeyboardAdapter {
    constructor(onAction) {
        this.onAction = onAction;
        this.keyboardMap = {
            'ArrowUp': 'UP',
            'ArrowDown': 'DOWN',
            'ArrowLeft': 'LEFT',
            'ArrowRight': 'RIGHT',
            'Enter': 'ENTER',
            'Escape': 'BACK',     // Map Escape to Back for dev comfort
            'p': 'PLAY',
            's': 'PAUSE',
            ' ': 'PLAY',          // Map Space to PLAY
            'Backspace': 'BACK'
        };
    }

    handleEvent(event) {
        const action = this.keyboardMap[event.key];
        if (action) {
            this.onAction(action);
            return true;
        }
        return false;
    }
}

class TizenRemoteAdapter {
    constructor(onAction) {
        this.onAction = onAction;
        // Samsung Tizen Remote Control Keycode Mappings (Physical Key Codes)
        this.tizenKeyMap = {
            '38': 'UP',          // Arrow Up
            '40': 'DOWN',        // Arrow Down
            '37': 'LEFT',        // Arrow Left
            '39': 'RIGHT',       // Arrow Right
            '13': 'ENTER',       // Enter
            '10009': 'BACK',     // Native Tizen Return button
            '415': 'PLAY',       // Media Play
            '19': 'PAUSE',       // Media Pause
            '413': 'STOP'        // Media Stop
        };
    }

    handleEvent(event) {
        const keyCodeStr = String(event.keyCode);
        const action = this.tizenKeyMap[keyCodeStr];
        if (action) {
            this.onAction(action);
            return true;
        }
        return false;
    }

    registerKeys() {
        try {
            if (typeof tizen !== 'undefined' && tizen.tvinputkey) {
                console.log('[RemoteController] Native Tizen environment located. Registering TV input keys...');
                const TV_KEYS = [
                    'MediaPlay',
                    'MediaPause',
                    'MediaStop'
                ];
                TV_KEYS.forEach(key => {
                    try {
                        tizen.tvinputkey.registerKey(key);
                    } catch (e) {
                        console.warn(`[RemoteController] Failed to register TV key: ${key}`, e);
                    }
                });
            }
        } catch (err) {
            console.warn('[RemoteController] Skipping Tizen key registration:', err);
        }
    }
}

class RemoteControllerManager {
    constructor() {
        this.listeners = {};
        
        // Instantiate adapters, passing a unified event router
        const handleAction = (action) => this.trigger(action);
        this.keyboardAdapter = new KeyboardAdapter(handleAction);
        this.tizenAdapter = new TizenRemoteAdapter(handleAction);

        // Allowed Virtual Actions list to strictly filter UI events
        this.allowedActions = new Set([
            'UP', 'DOWN', 'LEFT', 'RIGHT', 'ENTER', 'BACK', 'PLAY', 'PAUSE', 'STOP'
        ]);

        this.init();
    }

    init() {
        // Universal keydown event listener
        window.addEventListener('keydown', (event) => {
            this.handleKeyEvent(event);
        });

        // Register keys with Samsung Tizen API if available
        this.tizenAdapter.registerKeys();
    }

    /**
     * Router that decides which adapter should handle the physical event.
     * Prevents default behaviors for standard TV controls.
     * @param {KeyboardEvent} event 
     */
    handleKeyEvent(event) {
        let handled = false;

        // 1. Check if it's a Tizen context key (or matches the remote map keycodes)
        if (typeof tizen !== 'undefined' && typeof webapis !== 'undefined') {
            handled = this.tizenAdapter.handleEvent(event);
        }

        // 2. If not handled by Tizen adapter (or on browser/PC fallback), use Keyboard adapter
        if (!handled) {
            handled = this.keyboardAdapter.handleEvent(event);
        }

        // 3. Fallback check for keyCodes in case event.key maps fail
        if (!handled) {
            handled = this.tizenAdapter.handleEvent(event);
        }

        // Prevent default browser behavior (like page scroll or history back) for mapping actions
        if (handled) {
            const keyCodeStr = String(event.keyCode);
            const action = this.tizenAdapter.tizenKeyMap[keyCodeStr] || this.keyboardAdapter.keyboardMap[event.key];
            if (action && ['UP', 'DOWN', 'LEFT', 'RIGHT', 'ENTER', 'BACK'].includes(action)) {
                event.preventDefault();
            }
        }
    }

    /**
     * Subscribes a listener to an abstract action event.
     * @param {string} action - UP, DOWN, LEFT, RIGHT, ENTER, BACK, PLAY, PAUSE, STOP
     * @param {Function} callback 
     */
    on(action, callback) {
        if (!this.allowedActions.has(action)) {
            console.warn(`[RemoteController] Blocked subscription to unsupported virtual action: "${action}"`);
            return;
        }
        if (!this.listeners[action]) {
            this.listeners[action] = [];
        }
        this.listeners[action].push(callback);
    }

    /**
     * Unsubscribes a listener.
     * @param {string} action 
     * @param {Function} callback 
     */
    off(action, callback) {
        if (!this.listeners[action]) return;
        this.listeners[action] = this.listeners[action].filter(cb => cb !== callback);
    }

    /**
     * Triggers event callbacks. Can be called by simulator panel buttons.
     * @param {string} action 
     */
    trigger(action) {
        if (!this.allowedActions.has(action)) {
            console.warn(`[RemoteController] Rejected trigger for unsupported virtual action: "${action}"`);
            return;
        }
        if (this.listeners[action]) {
            this.listeners[action].forEach(callback => {
                try {
                    callback();
                } catch (e) {
                    console.error(`[RemoteController] Error in listener for "${action}":`, e);
                }
            });
        }
    }
}

export const RemoteController = new RemoteControllerManager();
