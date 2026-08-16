/**
 * RemoteController.js
 * Centralizes input management for PC Keyboard Simulation and Tizen Remote Controllers.
 * Decouples layout interaction from physical code definitions.
 */
class RemoteControllerManager {
    constructor() {
        this.listeners = {};
        
        // PC Keyboard Mappings (Standard DOM Keys)
        this.keyboardMap = {
            'ArrowUp': 'UP',
            'ArrowDown': 'DOWN',
            'ArrowLeft': 'LEFT',
            'ArrowRight': 'RIGHT',
            'Enter': 'ENTER',
            'Escape': 'BACK',     // Map Escape to Back for dev comfort
            'p': 'PLAY',
            's': 'PAUSE',
            ' ': 'PLAY_PAUSE',
            'm': 'MENU'
        };

        // Samsung Tizen Remote Control Keycode Mappings (Physical Key Codes)
        this.tizenKeyMap = {
            '38': 'UP',
            '40': 'DOWN',
            '37': 'LEFT',
            '39': 'RIGHT',
            '13': 'ENTER',
            '10009': 'BACK',      // Native Tizen Return button
            '415': 'PLAY',        // Media Play
            '19': 'PAUSE',        // Media Pause
            '413': 'STOP',         // Media Stop
            '412': 'RW',           // Media Rewind
            '417': 'FF',           // Media Fast Forward
            '458': 'GUIDE',        // Native Guide / EPG button
            '10140': 'INFO'       // Info button
        };

        this.init();
    }

    init() {
        // Universal keydown event listener
        window.addEventListener('keydown', (event) => {
            this.handleKeyEvent(event);
        });

        // Register keys with Samsung Tizen API if available
        this.registerTizenTVKeys();
    }

    /**
     * Translates keydown inputs and triggers matching logical actions.
     * Separates Tizen Remote code resolution from standard Browser Keyboard.
     * @param {KeyboardEvent} event 
     */
    handleKeyEvent(event) {
        let action = null;
        const keyCodeStr = String(event.keyCode);

        // Check if executing under Tizen context or if key code fits Samsung remote map
        if (window.tizen && window.webapis) {
            action = this.tizenKeyMap[keyCodeStr];
            if (action) {
                console.log(`[RemoteController] Tizen Key Detected: ${event.keyCode} -> Action: ${action}`);
            }
        } 
        
        // Fallback to PC Keyboard mappings if Tizen action wasn't resolved
        if (!action) {
            action = this.keyboardMap[event.key] || this.tizenKeyMap[keyCodeStr];
            if (action) {
                console.log(`[RemoteController] Keyboard Key Detected: "${event.key}" (Code: ${event.keyCode}) -> Action: ${action}`);
            }
        }

        if (action) {
            // Prevent default action (scrolling, page exit, text entries)
            if (['UP', 'DOWN', 'LEFT', 'RIGHT', 'ENTER', 'BACK'].includes(action)) {
                event.preventDefault();
            }
            this.trigger(action);
        }
    }

    /**
     * Binds media keys on native Tizen devices using tvinputkey API.
     */
    registerTizenTVKeys() {
        try {
            if (window.tizen && window.tizen.tvinputkey) {
                console.log('[RemoteController] Native Tizen environment located. Registering TV input keys...');
                const TV_KEYS = [
                    'MediaPlay',
                    'MediaPause',
                    'MediaStop',
                    'MediaFastForward',
                    'MediaRewind',
                    'Info'
                ];
                
                TV_KEYS.forEach(key => {
                    try {
                        window.tizen.tvinputkey.registerKey(key);
                    } catch (e) {
                        console.warn(`[RemoteController] Failed to register TV key: ${key}`, e);
                    }
                });
            }
        } catch (err) {
            console.log('[RemoteController] Skipping Tizen key registration (running on browser/PC)');
        }
    }

    /**
     * Subscribes a listener to an abstract action event.
     * @param {string} action - UP, DOWN, LEFT, RIGHT, ENTER, BACK, PLAY, PAUSE, STOP
     * @param {Function} callback 
     */
    on(action, callback) {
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
