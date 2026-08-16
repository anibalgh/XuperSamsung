/**
 * MockPlayer.js
 * Implements a standard HTML5 <video> wrapper for PC web environment.
 * Maps DOM video events to Samsung Tizen AVPlay-compatible callback schemes.
 */
export class MockPlayer {
    constructor() {
        this.videoEl = null;
        this.listener = null;
        this.url = '';
        this.isPrepared = false;
    }

    initialize() {
        console.log('[MockPlayer] Initializing HTML5 Video Player');
        this.createVideoElement();
    }

    createVideoElement() {
        // Ensure no leftover video element is lying around
        this.destroy();

        this.videoEl = document.createElement('video');
        this.videoEl.id = 'xuper-mock-player';
        this.videoEl.style.position = 'absolute';
        this.videoEl.style.top = '0';
        this.videoEl.style.left = '0';
        this.videoEl.style.width = '100%';
        this.videoEl.style.height = '100%';
        this.videoEl.style.backgroundColor = '#000000';
        this.videoEl.style.zIndex = '1';
        this.videoEl.style.display = 'none'; // Hide by default until opened/played
        
        // Setup standard HTML5 listeners and translate them to Tizen AVPlay API signatures
        this.videoEl.addEventListener('loadstart', () => {
            console.log('[MockPlayer] Loading stream...');
            if (this.listener && this.listener.onbufferingstart) {
                this.listener.onbufferingstart();
            }
        });

        this.videoEl.addEventListener('canplay', () => {
            console.log('[MockPlayer] Stream ready');
            this.isPrepared = true;
            if (this.listener && this.listener.onbufferingcomplete) {
                this.listener.onbufferingcomplete();
            }
            // Auto prepare callback (equivalent to AVPlay onprepared)
            if (this.listener && this.listener.onprepared) {
                this.listener.onprepared();
            }
        });

        this.videoEl.addEventListener('timeupdate', () => {
            if (this.videoEl && this.listener && this.listener.oncurrentplaytime) {
                // Convert seconds to milliseconds to match AVPlay
                const ms = Math.floor(this.videoEl.currentTime * 1000);
                this.listener.oncurrentplaytime(ms);
            }
        });

        this.videoEl.addEventListener('ended', () => {
            console.log('[MockPlayer] Playback completed');
            if (this.listener && this.listener.onstreamcompleted) {
                this.listener.onstreamcompleted();
            }
        });

        this.videoEl.addEventListener('error', (e) => {
            console.error('[MockPlayer] Playback error event:', e);
            if (this.listener && this.listener.onerror) {
                this.listener.onerror('PLAYER_ERROR_GENERIC');
            }
        });
    }

    open(url) {
        this.url = url;
        this.isPrepared = false;
        if (!this.videoEl) {
            this.createVideoElement();
        }
        
        // Append video element to the player container in the viewport if it exists
        const viewport = document.getElementById('app-viewport');
        if (viewport && !document.getElementById('xuper-mock-player')) {
            viewport.appendChild(this.videoEl);
        }

        this.videoEl.src = url;
        this.videoEl.style.display = 'block';
        this.videoEl.load();
    }

    prepare() {
        console.log('[MockPlayer] Preparing stream sources (HTML5 Load)');
        if (this.videoEl) {
            this.videoEl.load();
        }
    }

    play() {
        console.log('[MockPlayer] Play');
        if (this.videoEl) {
            this.videoEl.play().catch(e => {
                console.warn('[MockPlayer] Play request interrupted or blocked by browser policy:', e);
            });
        }
    }

    pause() {
        console.log('[MockPlayer] Pause');
        if (this.videoEl) {
            this.videoEl.pause();
        }
    }

    stop() {
        console.log('[MockPlayer] Stop');
        if (this.videoEl) {
            this.videoEl.pause();
            this.videoEl.currentTime = 0;
            this.videoEl.style.display = 'none';
        }
        this.isPrepared = false;
    }

    seek(timeMs) {
        console.log('[MockPlayer] Seek to (ms):', timeMs);
        if (this.videoEl) {
            this.videoEl.currentTime = timeMs / 1000;
        }
    }

    setDisplayArea(x, y, w, h) {
        // In PC browser we just apply these dimensions directly as style properties
        if (this.videoEl) {
            // If full screen, default styles will be applied
            if (w === 1920 && h === 1080) {
                this.videoEl.style.left = '0px';
                this.videoEl.style.top = '0px';
                this.videoEl.style.width = '100%';
                this.videoEl.style.height = '100%';
            } else {
                this.videoEl.style.left = `${x}px`;
                this.videoEl.style.top = `${y}px`;
                this.videoEl.style.width = `${w}px`;
                this.videoEl.style.height = `${h}px`;
            }
        }
    }

    setListener(listener) {
        this.listener = listener;
    }

    destroy() {
        if (this.videoEl) {
            if (this.videoEl.parentNode) {
                this.videoEl.parentNode.removeChild(this.videoEl);
            }
            this.videoEl = null;
        }
        this.isPrepared = false;
    }
}
