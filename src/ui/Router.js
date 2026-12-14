import { AppState } from './AppState.js';
import { FocusManager } from './FocusManager.js';
import { RemoteController } from './RemoteController.js';
import { APP_CONFIG } from '../../config/app.config.js';
import { AuthManager, AUTH_STATES } from '../auth/AuthManager.js';
import { PORTAL_CONFIG } from '../../config/portal.config.js';
import { PortalResolver } from '../api/PortalResolver.js';
import { PortalClient } from '../api/PortalClient.js';

class ViewRouter {
    constructor() {
        this.viewport = null;
        this.routes = {
            'splash': { url: 'views/splash.html', init: () => this.initSplash() },
            'login': { url: 'views/login.html', init: () => this.initLogin() },
            'home': { url: 'views/home.html', init: () => this.initHome() },
            'live': { url: 'views/live.html', init: () => this.initGeneric('LIVE TV') },
            'epg': { url: 'views/epg.html', init: () => this.initGeneric('EPG') },
            'vod': { url: 'views/vod.html', init: () => this.initGeneric('VOD') },
            'settings': { url: 'views/settings.html', init: () => this.initSettings() }
        };
        this.currentRoute = null;
        this.viewCache = {};
    }

    /**
     * Set the DOM element that will act as the viewport.
     * @param {HTMLElement} viewportElement 
     */
    setViewport(viewportElement) {
        this.viewport = viewportElement;
    }

    /**
     * Navigates to a specific screen
     * @param {string} routeName 
     */
    async navigate(routeName) {
        if (!this.routes[routeName]) {
            console.error(`[Router] Route not found: ${routeName}`);
            return;
        }

        console.log(`[Router] Navigating to: ${routeName}`);
        
        // Clean up previous view
        this.cleanupCurrentView();

        const route = this.routes[routeName];
        let htmlContent = '';

        try {
            // Check cache first to avoid redundant fetch requests
            if (this.viewCache[routeName]) {
                htmlContent = this.viewCache[routeName];
            } else {
                const response = await fetch(route.url);
                if (!response.ok) {
                    throw new Error(`Failed to load template: ${response.statusText}`);
                }
                htmlContent = await response.text();
                this.viewCache[routeName] = htmlContent;
            }

            // Inject HTML content into the viewport
            this.viewport.innerHTML = htmlContent;
            this.currentRoute = routeName;
            AppState.set('currentView', routeName);

            // Render Tizen/Simulator Debug Overlay if active
            this.renderDebugOverlay();

            // Execute view-specific controller setup
            if (route.init) {
                route.init();
            }

            // Initialize focus on the newly rendered elements
            FocusManager.initFocus();

        } catch (error) {
            console.error(`[Router] Navigation failed for route "${routeName}":`, error);
            this.renderNavigationError(error);
        }
    }

    /**
     * Render the navigation error box with the DOM API (textContent), never
     * innerHTML: error messages must not be parsed as HTML even while the
     * route table is package-local (defense in depth, plan item A6).
     */
    renderNavigationError(error) {
        this.viewport.textContent = '';

        const box = document.createElement('div');
        box.style.padding = '50px';
        box.style.textAlign = 'center';
        box.style.color = 'red';

        const title = document.createElement('h2');
        title.textContent = 'Internal Navigation Error';

        const message = document.createElement('p');
        message.textContent = (error && error.message) ? error.message : String(error);

        const reloadBtn = document.createElement('button');
        reloadBtn.textContent = 'Reload App';
        reloadBtn.style.cssText = 'padding: 10px 20px; background: #fff; color: #000; margin-top: 20px;';
        reloadBtn.addEventListener('click', () => window.location.reload());

        box.append(title, message, reloadBtn);
        this.viewport.append(box);
    }

    /**
     * Clean up listeners or properties on the current view before exiting
     */
    cleanupCurrentView() {
        FocusManager.disable();
        // Remove global back listener if registered
        RemoteController.off('BACK', this.globalBackHandler);
    }

    /**
     * Renders a floating box in the top right corner of the TV Screen with runtime information
     */
    renderDebugOverlay() {
        // Only show debug box if we are in debug mode AND not on splash screen
        if (!APP_CONFIG.debug || this.currentRoute === 'splash') {
            const existing = document.getElementById('tizen-debug-panel');
            if (existing) existing.remove();
            return;
        }

        let overlay = document.getElementById('tizen-debug-panel');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'tizen-debug-panel';
            overlay.className = 'tizen-debug-overlay';
            // Append directly to the active TV Screen container
            document.querySelector('.tv-screen').appendChild(overlay);
        }

        const tizenApiAvailable = (typeof tizen !== 'undefined' && typeof webapis !== 'undefined') ? 'available' : 'unavailable';
        const activePlayer = APP_CONFIG.runtimeMode === 'tizen' ? 'AVPLAY' : 'MOCK HTML5';
        const devInfo = AppState.get('deviceInfo') || { model: 'PC TV Simulator', firmware: 'Chrome/Edge Env', uid: 'UNKNOWN-DUID' };

        const authState = AuthManager.getState();
        const apiStatus = PortalResolver.isReady()
            ? `ONLINE [${PortalResolver.getState()}]`
            : PORTAL_CONFIG.API_BASE_URL ? 'STANDBY (static fallback)' : 'OFFLINE (INCOMPLETE)';

        overlay.innerHTML = `
            <div class="tizen-debug-header">XUPER SAMSUNG DEBUG</div>
            <div class="tizen-debug-row">
                <span class="tizen-debug-label">Runtime:</span>
                <span class="tizen-debug-value" style="color:var(--accent-color);">${APP_CONFIG.runtimeMode}</span>
            </div>
            <div class="tizen-debug-row">
                <span class="tizen-debug-label">App Version:</span>
                <span class="tizen-debug-value">${APP_CONFIG.version}</span>
            </div>
            <div class="tizen-debug-row">
                <span class="tizen-debug-label">Device Model:</span>
                <span class="tizen-debug-value">${devInfo.model}</span>
            </div>
            <div class="tizen-debug-row">
                <span class="tizen-debug-label">Firmware:</span>
                <span class="tizen-debug-value">${devInfo.firmware}</span>
            </div>
            <div class="tizen-debug-row">
                <span class="tizen-debug-label">DUID:</span>
                <span class="tizen-debug-value">${devInfo.uid}</span>
            </div>
            <div class="tizen-debug-row">
                <span class="tizen-debug-label">Tizen API:</span>
                <span class="tizen-debug-value" style="color: ${tizenApiAvailable === 'available' ? '#4caf50' : '#f44336'}">${tizenApiAvailable}</span>
            </div>
            <div class="tizen-debug-row">
                <span class="tizen-debug-label">Player:</span>
                <span class="tizen-debug-value">${activePlayer}</span>
            </div>
            <div class="tizen-debug-row">
                <span class="tizen-debug-label">Auth State:</span>
                <span class="tizen-debug-value" style="color:var(--accent-color);">${authState}</span>
            </div>
            <div class="tizen-debug-row">
                <span class="tizen-debug-label">API Status:</span>
                <span class="tizen-debug-value" style="color: ${apiStatus.startsWith('ONLINE') ? '#4caf50' : '#f44336'}">${apiStatus}</span>
            </div>
        `;
    }

    /**
     * SPLASH VIEW CONTROLLER
     */
    initSplash() {
        FocusManager.disable(); // No focusable elements on Splash

        // Boot sequence:
        //   1. PortalResolver.resolve() — obtain live portal base URL
        //   2. PortalClient.setBaseUrl() — inject resolved URL into HTTP client
        //   3. AuthManager.restoreSession() — implicit session validation
        //   4. Navigate to home (restored) or login (no session)
        setTimeout(async () => {
            try {
                console.log('[SPLASH] Starting boot sequence...');

                // Step 1 — Resolve portal configuration
                const { portalBaseUrl, source } = await PortalResolver.resolve();
                console.log(`[SPLASH] Portal resolved via: ${source} → ${portalBaseUrl}`);

                // Step 2 — Configure PortalClient with the resolved URL
                PortalClient.setBaseUrl(portalBaseUrl);

                // Step 3 — Attempt session restore
                const restored = await AuthManager.restoreSession();

                // Step 4 — Navigate
                if (restored) {
                    this.navigate('home');
                } else {
                    this.navigate('login');
                }

            } catch (err) {
                console.error('[SPLASH] Boot sequence failed:', err.message);
                // Portal resolution failed AND no fallback is available.
                // Show login anyway — user can attempt credentials
                // (login will fail with a clear network error message).
                this.navigate('login');
            }
        }, 1800);
    }

    /**
     * LOGIN VIEW CONTROLLER
     */
    initLogin() {
        FocusManager.enable();
        
        const loginBtn = document.getElementById('login-submit-btn');
        const formFields = document.getElementById('login-form-fields');
        const statusOverlay = document.getElementById('login-status-overlay');
        const statusText = document.getElementById('login-status-text');
        const errorBanner = document.getElementById('login-error-banner');
        
        const usernameInput = document.getElementById('login-username');
        const passwordInput = document.getElementById('login-password');

        if (loginBtn) {
            loginBtn.addEventListener('click', async () => {
                const username = usernameInput ? usernameInput.value.trim() : '';
                const password = passwordInput ? passwordInput.value : '';

                if (!username || !password) {
                    if (errorBanner) {
                        errorBanner.innerText = 'Por favor ingresa usuario y contraseña.';
                        errorBanner.style.display = 'block';
                    }
                    return;
                }

                // UI Loading state
                if (formFields) formFields.style.display = 'none';
                if (statusOverlay) {
                    statusOverlay.style.display = 'flex';
                    if (statusText) statusText.innerText = 'Autenticando...';
                }
                if (errorBanner) errorBanner.style.display = 'none';
                FocusManager.disable();

                try {
                    const result = await AuthManager.login(username, password);
                    if (result.success) {
                        this.showToast('Sesión iniciada con éxito');
                        this.navigate('home');
                    } else {
                        // Re-enable form
                        FocusManager.enable();
                        if (formFields) formFields.style.display = 'block';
                        if (statusOverlay) statusOverlay.style.display = 'none';
                        if (errorBanner) {
                            errorBanner.innerText = result.error || 'Credenciales incorrectas.';
                            errorBanner.style.display = 'block';
                        }
                    }
                } catch (err) {
                    FocusManager.enable();
                    if (formFields) formFields.style.display = 'block';
                    if (statusOverlay) statusOverlay.style.display = 'none';
                    if (errorBanner) {
                        errorBanner.innerText = 'Error de conexión con el servidor.';
                        errorBanner.style.display = 'block';
                    }
                }
            });
        }

        // Tizen guideline: back on login page exits the app
        this.globalBackHandler = () => {
            this.showModal('¿Desea salir de la aplicación?', () => {
                try {
                    if (typeof tizen !== 'undefined' && tizen.application) {
                        const app = tizen.application.getCurrentApplication();
                        app.exit();
                    } else {
                        this.showToast('Saliendo de la aplicación (Simulado)');
                    }
                } catch (e) {
                    console.log('App Exit command failed:', e);
                }
            });
        };
        RemoteController.on('BACK', this.globalBackHandler);
    }

    /**
     * HOME VIEW CONTROLLER
     */
    initHome() {
        FocusManager.enable();

        // Show the canonical app version (single source: config/app.config.js)
        const versionEl = document.getElementById('home-version');
        if (versionEl) versionEl.innerText = 'v' + APP_CONFIG.version;

        // Bind clicks to menu cards
        const cards = document.querySelectorAll('.home-menu-grid .menu-card');
        cards.forEach(card => {
            card.addEventListener('click', () => {
                const action = card.getAttribute('data-action');
                if (action) {
                    if (action === 'settings') {
                        this.navigate('settings');
                    } else if (action === 'login') {
                        this.navigate('login');
                    } else {
                        // Display a modern popup for unimplemented views
                        this.showModal(`La funcionalidad "${action.toUpperCase()}" está pendiente de implementación en la siguiente fase.`);
                    }
                }
            });
        });

        // Tizen guideline: pressing BACK on the Home screen should exit the application
        this.globalBackHandler = () => {
            this.showModal('¿Desea salir de la aplicación?', () => {
                try {
                    if (typeof tizen !== 'undefined' && tizen.application) {
                        const app = tizen.application.getCurrentApplication();
                        app.exit();
                    } else {
                        this.showToast('Saliendo de la aplicación (Simulado en navegador)');
                    }
                } catch (e) {
                    console.log('App Exit command failed:', e);
                }
            });
        };
        RemoteController.on('BACK', this.globalBackHandler);
    }

    /**
     * SETTINGS VIEW CONTROLLER
     */
    initSettings() {
        FocusManager.enable();

        // Update device info stubs on Settings layout
        const modelEl = document.getElementById('settings-model');
        const uidEl = document.getElementById('settings-uid');
        const modeEl = document.getElementById('settings-mode');
        const verEl = document.getElementById('settings-version');

        const devInfo = AppState.get('deviceInfo');
        if (modelEl) modelEl.innerText = devInfo.model;
        if (uidEl) uidEl.innerText = devInfo.uid;
        if (modeEl) modeEl.innerText = APP_CONFIG.runtimeMode === 'tizen' ? 'Tizen TV Native' : 'PC Web TV Simulator';
        if (verEl) verEl.innerText = 'v' + APP_CONFIG.version;

        const logoutBtn = document.getElementById('settings-logout-btn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                this.showModal('¿Desea cerrar la sesión actual?', async () => {
                    await AuthManager.logout();
                    this.showToast('Sesión cerrada');
                    this.navigate('login');
                });
            });
        }

        const backBtn = document.getElementById('settings-back-btn');
        if (backBtn) {
            backBtn.addEventListener('click', () => this.navigate('home'));
        }

        this.globalBackHandler = () => this.navigate('home');
        RemoteController.on('BACK', this.globalBackHandler);
    }

    /**
     * GENERIC UNIMPLEMENTED VIEW CONTROLLER (Live, VOD, EPG)
     */
    initGeneric(titleName) {
        FocusManager.enable();
        
        const titleEl = document.querySelector('.view-title');
        if (titleEl) {
            titleEl.innerText = titleName;
        }

        const backBtn = document.getElementById('generic-back-btn');
        if (backBtn) {
            backBtn.addEventListener('click', () => this.navigate('home'));
        }

        this.globalBackHandler = () => this.navigate('home');
        RemoteController.on('BACK', this.globalBackHandler);
    }

    /**
     * Displays a temporary notification popup on the screen
     * @param {string} message 
     */
    showToast(message) {
        let container = document.getElementById('toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toast-container';
            document.querySelector('.tv-screen').appendChild(container);
        }

        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.innerText = message;
        container.appendChild(toast);

        setTimeout(() => {
            toast.remove();
        }, 3000);
    }

    /**
     * Displays a blocking modal dialog with OK/Cancel options
     * @param {string} message 
     * @param {Function} [onConfirm]
     */
    showModal(message, onConfirm = null) {
        // Prevent FocusManager navigation while modal is active
        FocusManager.disable();

        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';
        overlay.innerHTML = `
            <div class="modal-box">
                <div class="modal-message">${message}</div>
                <div style="display: flex; gap: 20px; justify-content: center;">
                    <button class="focusable modal-button btn-confirm" data-default-focus="true">${onConfirm ? 'ACEPTAR' : 'CERRAR'}</button>
                    ${onConfirm ? '<button class="focusable modal-button btn-cancel" style="background:#5e5e7a;">CANCELAR</button>' : ''}
                </div>
            </div>
        `;

        document.querySelector('.tv-screen').appendChild(overlay);
        FocusManager.enable(); // Recompute focus targets to include modal buttons

        const closeBtn = overlay.querySelector('.btn-confirm');
        closeBtn.addEventListener('click', () => {
            overlay.remove();
            FocusManager.disable();
            overlay.innerHTML = '';
            if (onConfirm) onConfirm();
            FocusManager.enable();
        });

        if (onConfirm) {
            const cancelBtn = overlay.querySelector('.btn-cancel');
            cancelBtn.addEventListener('click', () => {
                overlay.remove();
                FocusManager.disable();
                overlay.innerHTML = '';
                FocusManager.enable();
            });
        }

        const handleBack = () => {
            overlay.remove();
            FocusManager.disable();
            overlay.innerHTML = '';
            RemoteController.off('BACK', handleBack);
            FocusManager.enable();
        };
        RemoteController.on('BACK', handleBack);
    }
}

export const Router = new ViewRouter();
