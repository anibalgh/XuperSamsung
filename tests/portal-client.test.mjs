/**
 * tests/portal-client.test.mjs
 *
 * Regression tests for PortalClient._request (plan item A2).
 *
 * Bug: the abort timer was cleared as soon as response headers arrived, so a
 * peer that sends headers and then stalls the body left response.json()
 * pending forever. The timeout must now cover body reads too.
 *
 * Run with: node tests/portal-client.test.mjs
 */

import assert from 'assert';
import { PortalClient } from '../src/api/PortalClient.js';

// Suppress console noise unless TEST_VERBOSE is set
if (!process.env.TEST_VERBOSE) {
    console.log  = () => {};
    console.warn = () => {};
    console.error = () => {};
}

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

// ── Fixtures ──────────────────────────────────────────────────────────────────

const realFetch = globalThis.fetch;
const realTimeout = PortalClient.timeout;

function abortError() {
    const e = new Error('The operation was aborted.');
    e.name = 'AbortError';
    return e;
}

/** Fake fetch that resolves headers immediately; body stalls until abort. */
function stallingBodyFetch(url, opts) {
    return new Promise((resolve, reject) => {
        const signal = opts.signal;
        if (signal.aborted) return reject(abortError());
        signal.addEventListener('abort', () => reject(abortError()), { once: true });
        resolve({
            ok: true,
            status: 200,
            json: () => new Promise((_, rej) => {
                if (signal.aborted) return rej(abortError());
                // Never resolves on its own — only an abort can end it.
                signal.addEventListener('abort', () => rej(abortError()), { once: true });
            })
        });
    });
}

/** Fake fetch that never resolves headers (peer stalls before responding). */
function stallingHeadersFetch(url, opts) {
    return new Promise((_, reject) => {
        opts.signal.addEventListener('abort', () => reject(abortError()), { once: true });
    });
}

// ── Setup ─────────────────────────────────────────────────────────────────────

PortalClient.setBaseUrl('https://mock.portal.test');
PortalClient.timeout = 150; // short timeout so tests run fast

process.stdout.write('\nPortalClient Tests\n────────────────────\n');

// ── Tests ─────────────────────────────────────────────────────────────────────

await test('A2 regression: stalled body is aborted by the timeout', async () => {
    globalThis.fetch = stallingBodyFetch;
    const start = Date.now();

    await assert.rejects(
        () => PortalClient.validateSession('token'),
        (err) => /demasiado en responder|Timeout/i.test(err.message),
        'must reject with the timeout message'
    );

    assert.ok(Date.now() - start < 3000, 'must not hang forever');
});

await test('A2 regression: stalled headers are aborted by the timeout', async () => {
    globalThis.fetch = stallingHeadersFetch;

    await assert.rejects(
        () => PortalClient.validateSession('token'),
        (err) => /demasiado en responder|Timeout/i.test(err.message)
    );
});

await test('Successful JSON response resolves normally', async () => {
    globalThis.fetch = async (url, opts) => ({
        ok: true,
        status: 200,
        json: async () => ({ data: [1, 2, 3] })
    });

    const result = await PortalClient.validateSession('token');
    assert.deepStrictEqual(result, { data: [1, 2, 3] });
});

await test('401 maps to the friendly credentials error', async () => {
    globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });

    await assert.rejects(
        () => PortalClient.validateSession('token'),
        (err) => err.message.includes('Credenciales inválidas')
    );
});

await test('Plain-HTTP base URL is rejected (HTTPS enforcement intact)', () => {
    assert.throws(
        () => PortalClient.setBaseUrl('http://insecure.test'),
        (err) => err.message.includes('HTTPS')
    );
    // Restore the valid base URL for any later use
    PortalClient.setBaseUrl('https://mock.portal.test');
});

// ── Teardown ──────────────────────────────────────────────────────────────────

globalThis.fetch = realFetch;
PortalClient.timeout = realTimeout;

process.stdout.write(`\n────────────────────\n`);
if (failures.length === 0) {
    process.stdout.write(`✅ All ${passCount}/${testCount} tests passed.\n\n`);
    process.exit(0);
} else {
    process.stdout.write(`❌ ${failures.length} test(s) failed.\n\n`);
    process.exit(1);
}