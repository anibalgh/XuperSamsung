import { RemoteController } from './RemoteController.js';

/**
 * FocusManager.js
 * Implements spatial navigation for TV UI elements using bounding box geometries.
 */
class FocusManagerClass {
    constructor() {
        this.currentFocused = null;
        this.isEnabled = true;
        this.init();
    }

    init() {
        // Subscribe to navigation events
        RemoteController.on('UP', () => this.navigate('UP'));
        RemoteController.on('DOWN', () => this.navigate('DOWN'));
        RemoteController.on('LEFT', () => this.navigate('LEFT'));
        RemoteController.on('RIGHT', () => this.navigate('RIGHT'));
        
        // Handle ENTER by simulating a DOM click
        RemoteController.on('ENTER', () => {
            if (this.currentFocused && this.isEnabled) {
                console.log('[FocusManager] Click triggered on:', this.currentFocused);
                this.currentFocused.click();
            }
        });
    }

    /**
     * Disable focus manager interactions (e.g. during splash screen or full screen video)
     */
    disable() {
        this.isEnabled = false;
        if (this.currentFocused) {
            this.currentFocused.classList.remove('focused');
        }
    }

    /**
     * Re-enable focus manager
     */
    enable() {
        this.isEnabled = true;
        this.initFocus();
    }

    /**
     * Sets focus to the first visible focusable element on the screen
     */
    initFocus() {
        if (!this.isEnabled) return;

        const focusables = this.getFocusableElements();
        if (focusables.length > 0) {
            // Prefer an element with 'data-default-focus' attribute, otherwise fallback to first element
            const defaultFocus = focusables.find(el => el.hasAttribute('data-default-focus')) || focusables[0];
            this.focus(defaultFocus);
        } else {
            this.currentFocused = null;
        }
    }

    /**
     * Get all visible and focusable DOM elements
     * @returns {HTMLElement[]}
     */
    getFocusableElements() {
        const candidates = Array.from(document.querySelectorAll('.focusable'));
        return candidates.filter(el => {
            // Verify if the element is visible
            const rect = el.getBoundingClientRect();
            const isVisible = rect.width > 0 && rect.height > 0 && 
                              window.getComputedStyle(el).display !== 'none' &&
                              window.getComputedStyle(el).visibility !== 'hidden';
            return isVisible;
        });
    }

    /**
     * Set focus to a specific element
     * @param {HTMLElement} element 
     */
    focus(element) {
        if (!this.isEnabled || !element) return;

        if (this.currentFocused) {
            this.currentFocused.classList.remove('focused');
            this.currentFocused.blur();
        }

        this.currentFocused = element;
        this.currentFocused.classList.add('focused');
        this.currentFocused.focus();
        
        // Ensure the element is scrolled into view (useful for long grids/lists)
        this.currentFocused.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        
        console.log('[FocusManager] Element focused:', element.className, element.innerText || element.placeholder || '');
        
        // Notify virtual simulator badge about the currently focused element text
        this.updateSimulatorDebug();
    }

    /**
     * Navigates in the specified direction using spatial layout calculations
     * @param {string} direction - UP, DOWN, LEFT, RIGHT
     */
    navigate(direction) {
        if (!this.isEnabled) return;
        
        const focusables = this.getFocusableElements();
        
        // If nothing is focused, start by focusing the first element
        if (!this.currentFocused) {
            this.initFocus();
            return;
        }

        const currentRect = this.currentFocused.getBoundingClientRect();
        const currentCenter = {
            x: currentRect.left + currentRect.width / 2,
            y: currentRect.top + currentRect.height / 2
        };

        let bestCandidate = null;
        let minDistance = Infinity;

        focusables.forEach(candidate => {
            if (candidate === this.currentFocused) return;

            const rect = candidate.getBoundingClientRect();
            const center = {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2
            };

            const dx = center.x - currentCenter.x;
            const dy = center.y - currentCenter.y;

            // Step 1: Filter out candidates that are not in the correct directional half-plane
            let isValidDirection = false;
            switch (direction) {
                case 'UP':
                    isValidDirection = dy < -2; // center is above current center
                    break;
                case 'DOWN':
                    isValidDirection = dy > 2;  // center is below current center
                    break;
                case 'LEFT':
                    isValidDirection = dx < -2; // center is to the left of current center
                    break;
                case 'RIGHT':
                    isValidDirection = dx > 2;  // center is to the right of current center
                    break;
            }

            if (!isValidDirection) return;

            // Step 2: Calculate spatial navigation weighted distance
            // We apply a penalty multiplier to the orthogonal axis to favor straight horizontal/vertical jumps over diagonal ones
            let distance = 0;
            if (direction === 'LEFT' || direction === 'RIGHT') {
                distance = Math.abs(dx) + 4 * Math.abs(dy);
            } else {
                distance = 4 * Math.abs(dx) + Math.abs(dy);
            }

            if (distance < minDistance) {
                minDistance = distance;
                bestCandidate = candidate;
            }
        });

        if (bestCandidate) {
            this.focus(bestCandidate);
        } else {
            console.log(`[FocusManager] No focusable candidate found in direction: ${direction}`);
        }
    }

    /**
     * Updates details on the simulator UI overlay (if elements are present)
     */
    updateSimulatorDebug() {
        const badge = document.querySelector('.focused-debug-info');
        if (badge && this.currentFocused) {
            const tagName = this.currentFocused.tagName.toLowerCase();
            const textContent = (this.currentFocused.innerText || this.currentFocused.placeholder || tagName).trim().substring(0, 30);
            badge.innerText = `Focused: <${tagName}> "${textContent}"`;
        }
    }
}

export const FocusManager = new FocusManagerClass();
