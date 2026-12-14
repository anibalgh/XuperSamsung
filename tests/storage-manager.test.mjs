/**
 * tests/storage-manager.test.mjs
 *
 * Unit tests for StorageManager (plan item C1): localStorage fallback on web,
 * Tizen keymanager path on TV, prefix isolation and corrupted-data edge cases.
 *
 * Run with: node tests/storage-manager.test.mjs
 */

import assert from 'assert';
import { installDom } from './dom-helpers.mjs';

installDom();

// Suppress console noise unless TEST_VERBOSE is set
if (!process.env.TEST_VERBOSE) {
    console.log  = () => {};
    console.warn = () => {};
    console.error = () => {};
}

const { StorageManager } = await import('../src/storage/StorageManager.js');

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

/** Minimal Tizen keymanager mock recording calls. */
function installTizenMock({ throwOnGet = false } = {}) {
    const saved = new Map();
    const calls = { saveData: 0, getData: 0, removeData: 0, getDataAliasList: 0 };
    globalThis.tizen = {
        keymanager: {
            saveData(alias, data)  { calls.saveData++;      saved.set(alias, data); },
            getData(alias) {
                calls.getData++;
                if (throwOnGet) throw new Error('NotFoundError');
                return saved.has(alias) ? saved.get(alias) : null;
            },
            removeData(alias)      { calls.removeData++;     saved.delete(alias); },
            getDataAliasList()     { calls.getDataAliasList++; return Array.from(saved.keys()); }
        }
    };
    return { saved, calls };
}

function uninstallTizen() {
    delete globalThis.tizen;
}

process.stdout.write('\nStorageManager Tests\n────────────────────\n');

// ── Web fallback (localStorage) ───────────────────────────────────────────────

await test('save/get round-trip serializes objects under the prefixed key', () => {
    StorageManager.clear();
    const ok = StorageManager.save('user', { userId: 42, name: 'ana' });
    assert.strictEqual(ok, true);
    assert.deepStrictEqual(StorageManager.get('user'), { userId: 42, name: 'ana' });
    // The raw localStorage key must carry the manager prefix
    assert.ok(globalThis.localStorage.getItem('xupersamsung_user') !== null, 'raw key must be prefixed');
});

await test('get returns the default for missing keys', () => {
    StorageManager.clear();
    assert.strictEqual(StorageManager.get('missing'), null);
    assert.deepStrictEqual(StorageManager.get('missing', { fallback: true }), { fallback: true });
});

await test('remove deletes the key', () => {
    StorageManager.save('temp', 'value');
    assert.strictEqual(StorageManager.remove('temp'), true);
    assert.strictEqual(StorageManager.get('temp'), null);
});

await test('corrupted JSON in storage degrades to the default (edge)', () => {
    globalThis.localStorage.setItem('xupersamsung_broken', '{not valid json');
    assert.strictEqual(StorageManager.get('broken'), null, 'corrupted payload must not throw');
    assert.strictEqual(StorageManager.get('broken', 'safe-default'), 'safe-default');
    globalThis.localStorage.removeItem('xupersamsung_broken');
});

await test('saveSecure falls back to localStorage when tizen is absent (web path)', () => {
    uninstallTizen();
    StorageManager.clear();
    assert.strictEqual(StorageManager.saveSecure('session', { token: 'abc' }), true);
    assert.deepStrictEqual(StorageManager.getSecure('session'), { token: 'abc' });
    assert.strictEqual(globalThis.localStorage.getItem('xupersamsung_session') !== null, true);
});

// ── Tizen keymanager path ─────────────────────────────────────────────────────

await test('saveSecure/getSecure/removeSecure use the keymanager on TV', () => {
    const mock = installTizenMock();
    StorageManager.clear();

    assert.strictEqual(StorageManager.saveSecure('token', { userToken: 't0k' }), true);
    assert.strictEqual(mock.calls.saveData, 1);
    assert.ok(mock.saved.has('xupersamsung_token'), 'keymanager alias must be prefixed');

    assert.deepStrictEqual(StorageManager.getSecure('token'), { userToken: 't0k' });
    assert.strictEqual(mock.calls.getData, 1);

    assert.strictEqual(StorageManager.removeSecure('token'), true);
    assert.strictEqual(mock.calls.removeData, 1);
    assert.strictEqual(StorageManager.getSecure('token'), null);

    uninstallTizen();
});

await test('getSecure tolerates keymanager NotFoundError (edge)', () => {
    installTizenMock({ throwOnGet: true });
    assert.strictEqual(StorageManager.getSecure('anything', 'fallback'), 'fallback',
        'a throwing keymanager must degrade to the default, not crash');
    uninstallTizen();
});

// ── Isolation ─────────────────────────────────────────────────────────────────

await test('clear() only removes prefixed keys (foreign data survives)', () => {
    uninstallTizen();
    globalThis.localStorage.setItem('some_other_app_key', 'keep-me');
    StorageManager.save('mine', 1);

    assert.strictEqual(StorageManager.clear(), true);
    assert.strictEqual(StorageManager.get('mine'), null);
    assert.strictEqual(globalThis.localStorage.getItem('some_other_app_key'), 'keep-me',
        'foreign storage must not be touched');

    globalThis.localStorage.removeItem('some_other_app_key');
});

await test('clear() wipes keymanager aliases belonging to the prefix on TV', () => {
    const mock = installTizenMock();
    StorageManager.saveSecure('a', 1);
    StorageManager.saveSecure('b', 2);
    assert.strictEqual(mock.saved.size, 2);

    assert.strictEqual(StorageManager.clear(), true);
    assert.strictEqual(mock.saved.size, 0, 'all prefixed aliases must be removed');

    uninstallTizen();
});

process.stdout.write(`\n────────────────────\n`);
if (failures.length === 0) {
    process.stdout.write(`✅ All ${passCount}/${testCount} tests passed.\n\n`);
    process.exit(0);
} else {
    process.stdout.write(`❌ ${failures.length} test(s) failed.\n\n`);
    process.exit(1);
}
