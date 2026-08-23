/**
 * AvplayManager.js
 * Samsung Tizen hardware video player module.
 * Wraps the native `webapis.avplay` API.
 */
export class AvplayManager {
    constructor() {
        this.avplay = null;
        this.listener = null;
        this.url = '';
    }

    /**
     * Initializer checking webapis presence
     */
    initialize() {
        console.log('[AvplayManager] Initializing native AVPlay controller stubs');
        try {
            if (typeof webapis !== 'undefined' && webapis.avplay) {
                this.avplay = webapis.avplay;
                console.log('[AvplayManager] Native webapis.avplay package located successfully');
            } else {
                console.warn('[AvplayManager] webapis.avplay not available on this platform (Expected on Tizen TV)');
            }
        } catch (e) {
            console.error('[AvplayManager] Error checks for webapis namespace:', e);
        }
    }

    /**
     * Set active video stream URL
     * @param {string} url 
     */
    open(url) {
        this.url = url;
        console.log('[AvplayManager] Open stream URL:', url);
        
        if (!this.avplay) {
            console.error('[AvplayManager] Cannot call open. webapis.avplay is missing.');
            return;
        }

        try {
            // Close any active player instance first to release buffers
            this.avplay.close();
            
            // Open the new URL. The third parameter can specify options like cookies or user-agents
            this.avplay.open(url);
            console.log('[AvplayManager] avplay.open completed');
        } catch (e) {
            console.error('[AvplayManager] avplay.open failed:', e);
        }
    }

    /**
     * Prepare play sources asynchronously
     */
    prepare() {
        console.log('[AvplayManager] Preparing stream sources (AVPlay Prepare)');
        if (!this.avplay) return;

        try {
            // Samsung Tizen guidelines strongly recommend using prepareAsync over synchronous prepare
            this.avplay.prepareAsync(() => {
                console.log('[AvplayManager] avplay.prepareAsync successful');
                if (this.listener && this.listener.onprepared) {
                    this.listener.onprepared();
                }
            }, (err) => {
                console.error('[AvplayManager] avplay.prepareAsync failed:', err);
                if (this.listener && this.listener.onerror) {
                    this.listener.onerror(err);
                }
            });
        } catch (e) {
            console.error('[AvplayManager] avplay.prepare exception:', e);
        }
    }

    /**
     * Start playing
     */
    play() {
        console.log('[AvplayManager] Play called');
        if (!this.avplay) return;

        try {
            this.avplay.play();
        } catch (e) {
            console.error('[AvplayManager] avplay.play failed:', e);
        }
    }

    /**
     * Pause playing
     */
    pause() {
        console.log('[AvplayManager] Pause called');
        if (!this.avplay) return;

        try {
            this.avplay.pause();
        } catch (e) {
            console.error('[AvplayManager] avplay.pause failed:', e);
        }
    }

    /**
     * Stop playing and release network descriptors
     */
    stop() {
        console.log('[AvplayManager] Stop called');
        if (!this.avplay) return;

        try {
            this.avplay.stop();
        } catch (e) {
            console.error('[AvplayManager] avplay.stop failed:', e);
        }
    }

    /**
     * Seek player head
     * @param {number} timeMs 
     */
    seek(timeMs) {
        console.log('[AvplayManager] Seek to (ms):', timeMs);
        if (!this.avplay) return;

        try {
            this.avplay.seekTo(timeMs, () => {
                console.log('[AvplayManager] seekTo success');
            }, (err) => {
                console.error('[AvplayManager] seekTo failed:', err);
            });
        } catch (e) {
            console.error('[AvplayManager] avplay.seekTo exception:', e);
        }
    }

    /**
     * Defines video viewport coordinate box
     * @param {number} x 
     * @param {number} y 
     * @param {number} w 
     * @param {number} h 
     */
    setDisplayArea(x, y, w, h) {
        if (!this.avplay) return;

        try {
            // Tizen native parameter layout
            this.avplay.setDisplayArea(x, y, w, h);
            console.log(`[AvplayManager] setDisplayArea applied: left=${x}, top=${y}, width=${w}, height=${h}`);
        } catch (e) {
            console.error('[AvplayManager] avplay.setDisplayArea failed:', e);
        }
    }

    /**
     * Setup progress and error callback hooks
     * @param {Object} listener 
     */
    setListener(listener) {
        this.listener = listener;
        if (!this.avplay) return;

        try {
            // Tizen avplay requires custom object mappings
            const mappedListener = {
                onbufferingstart: () => {
                    console.log('[AVPlay Event] Buffering start');
                    if (this.listener.onbufferingstart) this.listener.onbufferingstart();
                },
                onbufferingcomplete: () => {
                    console.log('[AVPlay Event] Buffering complete');
                    if (this.listener.onbufferingcomplete) this.listener.onbufferingcomplete();
                },
                oncurrentplaytime: (currentTimeMs) => {
                    if (this.listener.oncurrentplaytime) this.listener.oncurrentplaytime(currentTimeMs);
                },
                onstreamcompleted: () => {
                    console.log('[AVPlay Event] Stream completed');
                    if (this.listener.onstreamcompleted) this.listener.onstreamcompleted();
                },
                onerror: (eventType) => {
                    console.error('[AVPlay Event] Playback error:', eventType);
                    if (this.listener.onerror) this.listener.onerror(eventType);
                },
                ononevent: (eventType, eventData) => {
                    console.log(`[AVPlay Event] Event code ${eventType} received with info: ${eventData}`);
                }
            };
            
            this.avplay.setListener(mappedListener);
        } catch (e) {
            console.error('[AvplayManager] avplay.setListener failed:', e);
        }
    }

    /**
     * Stop and close player instances to avoid hardware leaks
     */
    destroy() {
        console.log('[AvplayManager] Destroying player context');
        if (!this.avplay) return;

        try {
            this.avplay.stop();
            this.avplay.close();
        } catch (e) {
            // ignore exceptions on destroy cleanup
        }
    }
}
