/**
 * tests/app-state.test.mjs
 *
 * Regression test for AppState.subscribe() (plan item A1).
 *
 * Bug: the unsubscribe function returned by subscribe() wrote the filtered
 * listener list into this.state[key] (the data store) instead of
 * this.listeners (the registry), corrupting application state and never
 * removing the callback.
 *
 * Run with: node tests/app-state.test.mjs
 */

import assert from 'assert';
import { AppState } from '../src/ui/AppState.js';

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

process.stdout.write('\nAppState Tests\n────────────────────\n');

await test('Listener receives updates after subscribe()', () => {
    const received = [];
    const unsub = AppState.subscribe('test_key_a', (value) => received.push(value));

    AppState.set('test_key_a', 1);
    AppState.set('test_key_a', 2);

    assert.deepStrictEqual(received, [1, 2], 'listener must receive every update');
    unsub();
});

await test('Unsubscribed listener stops receiving updates (A1 regression)', () => {
    const received = [];
    const unsub = AppState.subscribe('test_key_b', (value) => received.push(value));

    AppState.set('test_key_b', 'x');
    unsub();
    AppState.set('test_key_b', 'y');

    assert.deepStrictEqual(received, ['x'], 'listener must NOT fire after unsubscribe');
    // The data store must keep the real value (the old bug wrote the
    // filtered listener array into AppState state).
    assert.strictEqual(AppState.get('test_key_b'), 'y', 'state must hold the data value, not a listener array');
});

await test('Unsubscribe removes only the target callback', () => {
    const callsA = [];
    const callsB = [];
    const unsubA = AppState.subscribe('test_key_c', (v) => callsA.push(v));
    AppState.subscribe('test_key_c', (v) => callsB.push(v));

    AppState.set('test_key_c', 1);
    unsubA();
    AppState.set('test_key_c', 2);

    assert.deepStrictEqual(callsA, [1], 'unsubscribed listener fired only before unsubscribe');
    assert.deepStrictEqual(callsB, [1, 2], 'other listener must keep receiving');
});

await test('Double unsubscribe is safe and idempotent', () => {
    const received = [];
    const unsub = AppState.subscribe('test_key_d', (v) => received.push(v));

    unsub();
    unsub(); // must not throw and must not corrupt the registry
    AppState.set('test_key_d', 'z');

    assert.deepStrictEqual(received, [], 'no callback after unsubscribe');
    assert.strictEqual(AppState.get('test_key_d'), 'z', 'state intact');
});

await test('Listener error does not break other listeners (existing behavior preserved)', () => {
    const received = [];
    AppState.subscribe('test_key_e', () => { throw new Error('boom'); });
    const unsub = AppState.subscribe('test_key_e', (v) => received.push(v));

    if (!process.env.TEST_VERBOSE) {
        const origError = console.error;
        console.error = () => {};
        AppState.set('test_key_e', 1);
        console.error = origError;
    } else {
        AppState.set('test_key_e', 1);
    }

    assert.deepStrictEqual(received, [1], 'healthy listener still notified after another throws');
    unsub();
});

process.stdout.write(`\n────────────────────\n`);
if (failures.length === 0) {
    process.stdout.write(`✅ All ${passCount}/${testCount} tests passed.\n\n`);
    process.exit(0);
} else {
    process.stdout.write(`❌ ${failures.length} test(s) failed.\n\n`);
    process.exit(1);
}