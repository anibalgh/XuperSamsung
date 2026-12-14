/**
 * tests/portal.test.mjs
 *
 * Isolated unit tests for PortalResolver behavior.
 * Run with: node tests/portal.test.mjs
 *
 * These tests mock global dependencies (fetch, localStorage) so that
 * they can run in Node.js without a browser or Tizen environment.
 *
 * Covered scenarios:
 *   1. Falls back to static config when live fetch fails (CORS/network).
 *   2. Falls back to cache when live fetch fails and cache is valid.
 *   3. Rejects non-HTTPS URLs from cc_info.
 *   4. Rejects cache entries that have expired (> TTL).
 *   5. Throws when no source is available.
 *   6. Returns in-memory result on second call (no re-fetch).
 *   7. getTerminalAuthParams() returns all required TerminalAuthBean fields.
 */

// ── Node.js polyfills ─────────────────────────────────────────────────────────

import assert from 'assert';

// Minimal localStorage polyfill for Node.js
const localStorageStore = {};
globalThis.localStorage = {
    getItem:    (k) => localStorageStore[k] ?? null,
    setItem:    (k, v) => { localStorageStore[k] = v; },
    removeItem: (k) => { delete localStorageStore[k]; }
};

// Suppress console noise in tests unless TEST_VERBOSE is set
if (!process.env.TEST_VERBOSE) {
    globalThis._origLog = console.log;
    console.log  = () => {};
    console.warn = () => {};
    console.error = () => {};
}

// ── Helpers ───────────────────────────────────────────────────────────────────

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

// ── Module loading (after polyfills are in place) ────────────────────────────

// We use a small factory to re-create fresh instances for each test.
// The actual modules are singletons, so we isolate by resetting internal state.

async function loadFreshResolver() {
    // Clear all localStorage between tests
    for (const k of Object.keys(localStorageStore)) delete localStorageStore[k];

    // Dynamically import and reset module state via the exported singleton
    const mod = await import('../src/api/PortalResolver.js');
    const resolver = mod.PortalResolver;

    // Reset state machine for isolation
    resolver.state         = 'PORTAL_UNRESOLVED';
    resolver.portalBaseUrl = null;
    resolver.resolvedAt    = null;
    resolver.source        = null;

    return resolver;
}

async function loadDeviceManager() {
    const mod = await import('../src/device/DeviceManager.js');
    mod.DeviceManager.init();
    return mod.DeviceManager;
}

// ── Test suite ────────────────────────────────────────────────────────────────

process.stdout.write('\nPortalResolver Tests\n────────────────────\n');

// Test 1 — Fallback to static config when fetch fails
await test('Fallback to static config when live fetch throws (CORS/network)', async () => {
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };

    const resolver = await loadFreshResolver();

    // Inject a static fallback via the config module before resolving
    const cfgMod = await import('../config/portal.config.js');
    const original = cfgMod.PORTAL_CONFIG.API_BASE_URL;
    cfgMod.PORTAL_CONFIG.API_BASE_URL = 'https://test-fallback.example.com';

    const result = await resolver.resolve();
    assert.strictEqual(result.source, 'fallback');
    assert.ok(result.portalBaseUrl.startsWith('https://'));

    cfgMod.PORTAL_CONFIG.API_BASE_URL = original;
});

// Test 2 — Uses cache when live fetch fails and cache is valid
await test('Uses TTL cache when live fetch fails and cache is valid', async () => {
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };

    const resolver = await loadFreshResolver();

    // Manually seed a valid cache entry
    localStorageStore['xupersamsung_portal_config_cache'] = JSON.stringify({
        url: 'https://cached-portal.example.com',
        resolvedAt: Date.now() - 3600000  // 1 hour old — within TTL
    });

    // Clear static fallback
    const cfgMod = await import('../config/portal.config.js');
    const original = cfgMod.PORTAL_CONFIG.API_BASE_URL;
    cfgMod.PORTAL_CONFIG.API_BASE_URL = '';

    const result = await resolver.resolve();
    assert.strictEqual(result.source, 'cache');
    assert.strictEqual(result.portalBaseUrl, 'https://cached-portal.example.com');

    cfgMod.PORTAL_CONFIG.API_BASE_URL = original;
});

// Test 3 — Plain-HTTP override is never applied (HTTPS enforcement).
// D1: con los hosts fallback estáticos del APK disponibles, una API_BASE_URL
// insegura se ignora (con aviso) y la resolución continúa por la fuente
// estática HTTPS — nunca se aplica una URL en claro.
await test('Rejects plain HTTP URLs from static config (HTTPS enforcement)', async () => {
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };

    const resolver = await loadFreshResolver();

    const cfgMod = await import('../config/portal.config.js');
    const original = cfgMod.PORTAL_CONFIG.API_BASE_URL;
    cfgMod.PORTAL_CONFIG.API_BASE_URL = 'http://insecure.example.com';

    const result = await resolver.resolve();
    assert.ok(result.portalBaseUrl.startsWith('https://'),
        'a plain-HTTP override must never become the resolved base URL');
    assert.ok(!result.portalBaseUrl.includes('insecure.example.com'),
        'the insecure override host must not appear in the resolved URL');

    cfgMod.PORTAL_CONFIG.API_BASE_URL = original;
});

// Test 4 — Expired cache entries are discarded
await test('Expired cache is ignored and falls through to fallback', async () => {
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };

    const resolver = await loadFreshResolver();

    // Seed an expired cache entry (25 hours old > 24h TTL)
    localStorageStore['xupersamsung_portal_config_cache'] = JSON.stringify({
        url: 'https://expired-portal.example.com',
        resolvedAt: Date.now() - 25 * 3600000
    });

    const cfgMod = await import('../config/portal.config.js');
    const original = cfgMod.PORTAL_CONFIG.API_BASE_URL;
    cfgMod.PORTAL_CONFIG.API_BASE_URL = 'https://fresh-fallback.example.com';

    const result = await resolver.resolve();
    assert.strictEqual(result.source, 'fallback', 'Expected fallback, not expired cache');
    assert.ok(!result.portalBaseUrl.includes('expired'));

    cfgMod.PORTAL_CONFIG.API_BASE_URL = original;
});

// Test 5 — Throws when no source is available
await test('Throws PORTAL_RESOLUTION_FAILED when all sources exhausted', async () => {
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };

    const resolver = await loadFreshResolver();

    const cfgMod = await import('../config/portal.config.js');
    const original = cfgMod.PORTAL_CONFIG.API_BASE_URL;
    cfgMod.PORTAL_CONFIG.API_BASE_URL = '';

    // D1: los hosts fallback estáticos del APK son ahora una fuente más;
    // se agotan también para ejercitar el camino de error.
    const originalHosts = cfgMod.PORTAL_CONFIG.FALLBACK_HOSTS.portal_main;
    cfgMod.PORTAL_CONFIG.FALLBACK_HOSTS.portal_main = '';

    await assert.rejects(
        () => resolver.resolve(),
        (err) => err.message.includes('PORTAL_RESOLUTION_FAILED')
    );

    cfgMod.PORTAL_CONFIG.API_BASE_URL = original;
    cfgMod.PORTAL_CONFIG.FALLBACK_HOSTS.portal_main = originalHosts;
});

// Test 6 — Returns in-memory result on second call (no re-fetch)
await test('Returns in-memory cached result on second call without re-fetching', async () => {
    let fetchCallCount = 0;
    globalThis.fetch = async () => {
        fetchCallCount++;
        throw new TypeError('Failed to fetch');
    };

    const resolver = await loadFreshResolver();
    const cfgMod = await import('../config/portal.config.js');
    const original = cfgMod.PORTAL_CONFIG.API_BASE_URL;
    cfgMod.PORTAL_CONFIG.API_BASE_URL = 'https://mem-cache.example.com';

    await resolver.resolve();
    const callsAfterFirst = fetchCallCount;
    await resolver.resolve(); // second call should use in-memory

    assert.strictEqual(fetchCallCount, callsAfterFirst, 'fetch() should not be called on second resolve()');

    cfgMod.PORTAL_CONFIG.API_BASE_URL = original;
});

// Test 7 — DeviceManager.getTerminalAuthParams returns all required fields
await test('DeviceManager.getTerminalAuthParams() returns all TerminalAuthBean fields', async () => {
    const dm = await loadDeviceManager();
    const params = dm.getTerminalAuthParams('0.2.0');

    const required = ['deviceId', 'mac', 'sn', 'platform', 'appVersion'];
    for (const field of required) {
        assert.ok(params[field], `Missing TerminalAuthBean field: ${field}`);
    }
    assert.ok(params.mac.match(/^02:00:/), 'MAC must start with locally-administered prefix 02:00:');
    assert.ok(params.sn.startsWith('XUPER-'), 'SN must start with XUPER- prefix');
    assert.strictEqual(params.appVersion, '0.2.0');
});

// ── Summary ───────────────────────────────────────────────────────────────────

process.stdout.write(`\n────────────────────\n`);
if (failures.length === 0) {
    process.stdout.write(`✅ All ${passCount}/${testCount} tests passed.\n\n`);
    process.exit(0);
} else {
    process.stdout.write(`❌ ${failures.length} test(s) failed.\n\n`);
    process.exit(1);
}
