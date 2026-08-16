import { APP_CONFIG } from '../config/app.config.js';
import { AppState } from './ui/AppState.js';
import { Router } from './ui/Router.js';
import { FocusManager } from './ui/FocusManager.js';
import { RemoteController } from './ui/RemoteController.js';
import { DeviceManager } from './device/DeviceManager.js';
import { Player } from './player/Player.js';

// Setup Application bootstrap
document.addEventListener('DOMContentLoaded', () => {
    console.log('==================================================');
    console.log(`  Xuper Samsung Booting | Version: ${APP_CONFIG.version}`);
    console.log(`  Environment: ${APP_CONFIG.environment} | Mode: ${APP_CONFIG.runtimeMode}`);
    console.log('==================================================');

    // 1. Initialize abstract services
    DeviceManager.init();
    AppState.set('deviceInfo', DeviceManager.getDeviceInfo());
    Player.initialize();

    // 2. Adjust layouts based on environment configuration
    const rootContainer = document.getElementById('simulator-root-container');
    const isTizenMode = APP_CONFIG.runtimeMode === 'tizen' || !APP_CONFIG.showSimulator;

    if (isTizenMode) {
        rootContainer.classList.add('tizen-mode');
        console.log('[Bootstrap] Layout configured for native TV full screen');
    } else {
        console.log('[Bootstrap] Layout configured for PC Web TV Simulator');
        setupVirtualRemoteEvents();
    }

    // 3. Initialize Router Viewport
    const viewport = document.getElementById('app-viewport');
    Router.setViewport(viewport);

    // 4. Start clocks and UI background processes
    startLiveClock();

    // 5. Navigate to initial splash screen
    Router.navigate('splash');
});

/**
 * Binds virtual remote control clicks on the PC simulator sidebar
 * to the centralized RemoteController event dispatcher
 */
function setupVirtualRemoteEvents() {
    const remoteButtons = document.querySelectorAll('.remote-sidebar .remote-btn');
    remoteButtons.forEach(btn => {
        const action = btn.getAttribute('data-action');
        if (action) {
            btn.addEventListener('click', () => {
                console.log(`[Virtual Remote] Button clicked: ${action}`);
                RemoteController.trigger(action);
            });
        }
    });
}

/**
 * Standard utility to update clock elements in home screens
 */
function startLiveClock() {
    const updateTime = () => {
        const clockEl = document.getElementById('live-clock');
        if (clockEl) {
            const now = new Date();
            const pad = (n) => String(n).padStart(2, '0');
            clockEl.innerText = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
        }
    };
    
    updateTime();
    setInterval(updateTime, 1000);
}
