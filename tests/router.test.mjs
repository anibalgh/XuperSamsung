/**
 * tests/router.test.mjs
 *
 * Unit tests for the SPA Router (plan item C1): navigation, view caching,
 * BACK listener cleanup, error fallback and debug overlay rendering.
 *
 * The Router is a singleton and imports DOM-coupled singletons (FocusManager,
 * RemoteController), so the shim must be installed BEFORE the dynamic import.
 *
 * Run with: node tests/router.test.mjs
 */

import assert from 'assert';
import { installDom, FakeEl } from './dom-helpers.mjs';

const dom = installDom();

// Suppress console noise unless TEST_VERBOSE is set
if (!process.env.TEST_VERBOSE) {
    console.log  = () => {};
    console.warn = () => {};
    console.error = () => {};
}

// Controllable fetch mock: records every URL and can be failed per test.
const fetchCalls = [];
let fetchOk = true;
globalThis.fetch = async (url) => {
    fetchCalls.push(String(url));
    if (!fetchOk) return { ok: false, status: 404, statusText: 'Not Found' };
    return { ok: true, status: 200, text: async () => `<div data-view="${url}">VIEW:${url}</div>` };
};

const { Router }          = await import('../src/ui/Router.js');
const { AppState }        = await import('../src/ui/AppState.js');
const { RemoteController } = await import('../src/ui/RemoteController.js');
const { APP_CONFIG }      = await import('../config/app.config.js');

let testCount  = 0;
let passCount  = 0;
const failures = [];

async function test(name, fn) {
    testCount++;
    try {
        await fn();
        passCount++;
        process.stdout.write(`  ✓ ${name}\n`);
    } catch (err) {
        failures.push({ name, err });
        process.stdout.write(`  ✗ ${name}\n    → ${err.message}\n`);
    }
}

const viewport = new FakeEl('DIV');
Router.setViewport(viewport);

process.stdout.write('\nRouter Tests\n────────────────────\n');

// ── Navigation ────────────────────────────────────────────────────────────────

await test('navigate to an unknown route is a safe no-op (edge)', async () => {
    Router.currentRoute = null;
    await Router.navigate('route-that-does-not-exist');
    assert.strictEqual(Router.currentRoute, null, 'unknown route must not change state');
    assert.strictEqual(viewport.innerHTML, '', 'viewport must stay untouched');
});

await test('navigate to a known route renders the view and updates state', async () => {
    fetchCalls.length = 0;
    await Router.navigate('home');
    assert.strictEqual(Router.currentRoute, 'home');
    assert.strictEqual(AppState.get('currentView'), 'home');
    assert.ok(viewport.innerHTML.includes('VIEW:views/home.html'), 'view HTML must land in the viewport');
    assert.ok(fetchCalls.includes('views/home.html'), 'view template must be fetched');
});

await test('view cache avoids redundant fetches on re-navigation', async () => {
    // home was already cached by the previous test: measure the delta instead.
    const before = fetchCalls.filter(u => u === 'views/home.html').length;
    await Router.navigate('home');
    await Router.navigate('home');
    await Router.navigate('home');
    const after = fetchCalls.filter(u => u === 'views/home.html').length;
    assert.strictEqual(after, before,
        're-navigation must be served from cache (no new fetches)');
});

await test('failed template load falls back to the DOM-API error box (edge)', async () => {
    fetchOk = false;
    viewport.textContent = 'STALE';
    viewport.children.length = 0;

    await Router.navigate('live'); // fetch will report 404

    assert.strictEqual(viewport.textContent, '', 'error fallback must clear the viewport first');
    assert.strictEqual(viewport.children.length, 1, 'error fallback must append exactly one box');
    const box = viewport.children[0];
    assert.ok(box.children.some(c => c.textContent === 'Internal Navigation Error'),
        'error box must contain the title');
    assert.ok(box.children.some(c => String(c.textContent).includes('Failed to load template')),
        'error box must surface the underlying failure message');

    fetchOk = true;
});

// ── Listener cleanup ──────────────────────────────────────────────────────────

await test('BACK listener is replaced (not accumulated) across navigations', async () => {
    fetchOk = true;
    await Router.navigate('home');
    const afterHome = (RemoteController.listeners['BACK'] || []).length;
    assert.strictEqual(afterHome, 1, 'home view must register exactly one BACK handler');

    await Router.navigate('settings');
    const afterSettings = (RemoteController.listeners['BACK'] || []).length;
    assert.strictEqual(afterSettings, 1, 'cleanup must remove the previous BACK handler');
});

// ── View controllers ──────────────────────────────────────────────────────────

await test('initHome injects the canonical app version (A3 wiring)', async () => {
    const versionEl = new FakeEl('SPAN');
    dom.byId.set('home-version', versionEl);

    await Router.navigate('home');
    assert.strictEqual(versionEl.innerText, 'v' + APP_CONFIG.version,
        'home footer version must come from the single source of truth');

    dom.byId.delete('home-version');
});

await test('debug overlay renders runtime info when debug is enabled', async () => {
    assert.ok(APP_CONFIG.debug, 'test expects the tizenDev profile (debug=true)');
    const tvScreen = dom.document.querySelector('.tv-screen');
    const before = tvScreen.children.length;

    await Router.navigate('settings');

    const overlay = tvScreen.children[tvScreen.children.length - 1];
    assert.ok(tvScreen.children.length > before, 'debug overlay must be appended to .tv-screen');
    assert.ok(overlay.innerHTML.includes('XUPER SAMSUNG DEBUG'), 'overlay must carry the debug header');
    assert.ok(overlay.innerHTML.includes(APP_CONFIG.version), 'overlay must show the canonical version');
});

process.stdout.write(`\n────────────────────\n`);
if (failures.length === 0) {
    process.stdout.write(`✅ All ${passCount}/${testCount} tests passed.\n\n`);
    process.exit(0);
} else {
    process.stdout.write(`❌ ${failures.length} test(s) failed.\n\n`);
    process.exit(1);
}
