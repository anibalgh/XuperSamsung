/**
 * tests/dom-helpers.mjs
 *
 * Minimal, zero-dependency DOM shim for testing UI modules in Node.
 * Provides just enough of window/document/localStorage for the singletons
 * in src/ui/ (RemoteController, FocusManager) and src/ui/Router.js to be
 * imported and exercised off-browser.
 *
 * Used by: focus-manager.test.mjs, router.test.mjs, storage-manager.test.mjs
 */

export class FakeEl {
    constructor(tagName = 'DIV') {
        this.tagName = String(tagName).toUpperCase();
        this.className = '';
        this.id = '';
        this.textContent = '';
        this.innerHTML = '';
        this.value = '';
        this.placeholder = '';
        this.innerText = '';
        this.style = {};
        this.computedStyle = { display: 'block', visibility: 'visible' };
        this._rect = { left: 0, top: 0, width: 100, height: 40 };
        this._classes = new Set();
        this._attrs = new Map();
        this._listeners = {};
        this.children = [];
        this.focused = false;
        this.removed = false;

        const self = this;
        this.classList = {
            add: (c) => self._classes.add(c),
            remove: (c) => self._classes.delete(c),
            contains: (c) => self._classes.has(c)
        };
    }

    setAttribute(name, value) {
        this._attrs.set(name, String(value));
        if (name === 'id') this.id = String(value);
        if (name === 'class') this.className = String(value);
    }
    getAttribute(name) { return this._attrs.has(name) ? this._attrs.get(name) : null; }
    hasAttribute(name) { return this._attrs.has(name); }

    addEventListener(type, fn) {
        (this._listeners[type] = this._listeners[type] || []).push(fn);
    }
    removeEventListener(type, fn) {
        if (this._listeners[type]) {
            this._listeners[type] = this._listeners[type].filter(f => f !== fn);
        }
    }
    /** Test helper: fire listeners registered for `type`. */
    dispatch(type, event = {}) {
        (this._listeners[type] || []).forEach(fn => fn(event));
    }
    /** DOM-ish click: fires 'click' listeners (used by FocusManager ENTER). */
    click() { this.dispatch('click'); }

    append(...els) { this.children.push(...els); }
    appendChild(el) { this.children.push(el); return el; }
    remove() { this.removed = true; }
    focus() { this.focused = true; }
    blur() { this.focused = false; }
    scrollIntoView() { /* no-op */ }
    getBoundingClientRect() { return this._rect; }
    querySelector() { return new FakeEl('DIV'); }
}

/** Assign a bounding box to a fake element. */
export function setRect(el, { left, top, width = 100, height = 40 }) {
    el._rect = { left, top, width, height };
    return el;
}

/**
 * Install global window/document/localStorage shims.
 * Returns handles so tests can drive the shim:
 *   - focusables: the array backing document.querySelectorAll('.focusable')
 *   - byId:       the map backing document.getElementById(id)
 *   - qsCache:    stable per-selector results for document.querySelector(sel)
 */
export function installDom() {
    const focusables = [];
    const byId = new Map();
    const qsCache = new Map();

    const documentShim = {
        querySelectorAll(sel) {
            if (sel === '.focusable') return focusables.slice();
            return [];
        },
        querySelector(sel) {
            if (!qsCache.has(sel)) qsCache.set(sel, new FakeEl('DIV'));
            return qsCache.get(sel);
        },
        getElementById(id) { return byId.get(id) || null; },
        createElement(tag) { return new FakeEl(tag); }
    };

    const windowShim = {
        addEventListener() { /* RemoteController binds keydown; tests drive it directly */ },
        removeEventListener() { },
        getComputedStyle(el) { return el.computedStyle; },
        location: { reload() { /* recorded by tests that need it */ } }
    };

    const store = new Map();
    const localStorageShim = {
        getItem: (k) => (store.has(String(k)) ? store.get(String(k)) : null),
        setItem: (k, v) => { store.set(String(k), String(v)); },
        removeItem: (k) => { store.delete(String(k)); },
        clear: () => { store.clear(); },
        key: (i) => Array.from(store.keys())[i] ?? null,
        get length() { return store.size; }
    };

    globalThis.window = windowShim;
    globalThis.document = documentShim;
    globalThis.localStorage = localStorageShim;

    return { focusables, byId, qsCache, document: documentShim, window: windowShim, localStorage: localStorageShim };
}

/** Build a focusable element with a given geometry and visibility. */
export function makeFocusable(className, { left, top, width = 100, height = 40, defaultFocus = false, display = 'block', visibility = 'visible' } = {}) {
    const el = new FakeEl('BUTTON');
    el.className = className;
    el.innerText = className;
    setRect(el, { left, top, width, height });
    el.computedStyle = { display, visibility };
    if (defaultFocus) el.setAttribute('data-default-focus', 'true');
    return el;
}
