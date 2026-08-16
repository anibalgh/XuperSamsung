import { APP_CONFIG } from '../../config/app.config.js';
import { AvplayManager } from './AvplayManager.js';
import { MockPlayer } from './MockPlayer.js';

/**
 * Player.js
 * Unified Player Facade acting as an adapter interface.
 * Isolates the rest of the application from native Tizen AVPlay details.
 */
class PlayerFacade {
    constructor() {
        this.activePlayer = null;
    }

    /**
     * Initializes the player based on the current execution environment
     */
    initialize() {
        if (APP_CONFIG.runtimeMode === 'tizen') {
            console.log('[PlayerFacade] Selecting native Samsung AVPlay Player');
            this.activePlayer = new AvplayManager();
        } else {
            console.log('[PlayerFacade] Selecting PC Mock HTML5 Player');
            this.activePlayer = new MockPlayer();
        }
        
        this.activePlayer.initialize();
    }

    /**
     * Loads a stream URL into the player pipeline
     * @param {string} url 
     */
    open(url) {
        console.log('[PlayerFacade] Opening stream URL:', url);
        this.activePlayer.open(url);
    }

    /**
     * Prepare playback resources
     */
    prepare() {
        this.activePlayer.prepare();
    }

    /**
     * Begin playback
     */
    play() {
        this.activePlayer.play();
    }

    /**
     * Pause playback
     */
    pause() {
        this.activePlayer.pause();
    }

    /**
     * Stops playback and releases network connections
     */
    stop() {
        this.activePlayer.stop();
    }

    /**
     * Seek to a position
     * @param {number} timeMs 
     */
    seek(timeMs) {
        this.activePlayer.seek(timeMs);
    }

    /**
     * Sets the coordinate window for video rendering (vital for picture-in-picture or resizing)
     * @param {number} x 
     * @param {number} y 
     * @param {number} w 
     * @param {number} h 
     */
    setDisplayArea(x, y, w, h) {
        console.log(`[PlayerFacade] Setting video position: x=${x}, y=${y}, w=${w}, h=${h}`);
        this.activePlayer.setDisplayArea(x, y, w, h);
    }

    /**
     * Binds progress, buffering and error listeners
     * @param {Object} listener 
     */
    setListener(listener) {
        this.activePlayer.setListener(listener);
    }

    /**
     * Clears buffers and destroys player instances
     */
    destroy() {
        if (this.activePlayer) {
            this.activePlayer.destroy();
            this.activePlayer = null;
        }
    }
}

export const Player = new PlayerFacade();
