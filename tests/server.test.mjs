/**
 * tests/server.test.mjs
 *
 * Regression tests for the dev static server (server.cjs).
 * Run with: node tests/server.test.mjs
 *
 * Security regression (audit findings F-9c615e1a16 / X-cdbfff31c9):
 *   The dev server must contain every request path inside the project
 *   root and must bind to the loopback interface only.
 *
 * Covered scenarios:
 *   1. Serves index.html at '/' and at '/index.html'.
 *   2. Serves a project file (css/variables.css).
 *   3. Blocks raw dot-segment traversal ('/../../../../etc/passwd') with 403.
 *   4. Blocks percent-encoded traversal ('/%2e%2e%2f...') — never 200.
 *   5. Blocks traversal that stays inside the root but targets a parent
 *      ('/views/../../server.cjs' style) — never serves outside ROOT.
 *   6. The listener is bound to 127.0.0.1, not to all interfaces.
 */

import assert from 'assert';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Suppress console noise in tests unless TEST_VERBOSE is set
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

// ── Server fixture ────────────────────────────────────────────────────────────

function getFreePort() {
    return new Promise((resolve, reject) => {
        const probe = http.createServer();
        probe.unref();
        probe.on('error', reject);
        probe.listen(0, '127.0.0.1', () => {
            const { port } = probe.address();
            probe.close(() => resolve(port));
        });
    });
}

function startServer(port) {
    const child = spawn(process.execPath, [path.join(ROOT, 'server.cjs')], {
        env: { ...process.env, PORT: String(port) },
        stdio: 'ignore'
    });
    child.unref();
    return child;
}

function waitForServer(port, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    return new Promise((resolve, reject) => {
        const attempt = () => {
            const req = http.get({ host: '127.0.0.1', port, path: '/index.html', timeout: 500 }, (res) => {
                res.resume();
                res.on('end', () => resolve(port));
            });
            req.on('error', () => {
                if (Date.now() > deadline) reject(new Error('Server did not start in time'));
                else setTimeout(attempt, 100);
            });
            req.on('timeout', () => req.destroy());
        };
        attempt();
    });
}

/** Raw request that does NOT normalize the path (unlike fetch/URL). */
function rawGet(port, rawPath) {
    return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET' }, (res) => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', (chunk) => { body += chunk; });
            res.on('end', () => resolve({ status: res.statusCode, body }));
        });
        req.on('error', reject);
        req.end();
    });
}

// ── Test suite ────────────────────────────────────────────────────────────────

process.stdout.write('\nDev Server Tests\n────────────────────\n');

const port = await getFreePort();
const child = startServer(port);
let serverUp = true;

try {
    await waitForServer(port);
} catch (err) {
    serverUp = false;
    failures.push({ name: 'server startup', err });
    process.stdout.write(`  ✗ server startup\n    → ${err.message}\n`);
    testCount++;
}

if (serverUp) {
    await test('Serves index.html at / and /index.html', async () => {
        const root = await rawGet(port, '/');
        const explicit = await rawGet(port, '/index.html');
        assert.strictEqual(root.status, 200);
        assert.strictEqual(explicit.status, 200);
        assert.ok(root.body.includes('<html'), 'index.html should be served');
    });

    await test('Serves a project file inside the root', async () => {
        const res = await rawGet(port, '/css/variables.css');
        assert.strictEqual(res.status, 200);
    });

    await test('Blocks raw dot-segment traversal (/../../../../etc/passwd)', async () => {
        const res = await rawGet(port, '/../../../../etc/passwd');
        assert.strictEqual(res.status, 403, 'traversal must be rejected with 403');
        assert.ok(!res.body.includes('root:'), 'no file content may leak');
    });

    await test('Blocks percent-encoded traversal', async () => {
        const res = await rawGet(port, '/%2e%2e%2f%2e%2e%2f%2e%2e%2fetc%2fpasswd');
        assert.notStrictEqual(res.status, 200, 'encoded traversal must not serve files');
        assert.ok(!res.body.includes('root:'), 'no file content may leak');
    });

    await test('Blocks traversal that would escape the root via parent segments', async () => {
        const res = await rawGet(port, '/views/../../../server.cjs');
        assert.notStrictEqual(res.status, 200, 'path escaping ROOT must not be served');
    });

    await test('Listener is bound to the loopback interface only', async () => {
        // If the machine has a non-loopback IPv4, connecting to it must fail.
        const interfaces = os.networkInterfaces();
        const lanAddress = Object.values(interfaces)
            .flat()
            .find((iface) => iface && iface.family === 'IPv4' && !iface.internal);

        if (!lanAddress) {
            // No LAN interface: loopback-only binding is still the configured
            // behavior; assert the server answers on 127.0.0.1 (already proven
            // by the previous tests) and skip the negative check.
            return;
        }

        const refused = await new Promise((resolve) => {
            const req = http.get({ host: lanAddress.address, port, path: '/index.html', timeout: 1500 }, (res) => {
                res.resume();
                res.on('end', () => resolve(false));
            });
            req.on('error', () => resolve(true));
            req.on('timeout', () => { req.destroy(); resolve(true); });
        });

        assert.ok(refused, `server must not be reachable on the LAN address ${lanAddress.address}`);
    });
}

// ── Summary ───────────────────────────────────────────────────────────────────

child.kill();

process.stdout.write(`\n────────────────────\n`);
if (failures.length === 0) {
    process.stdout.write(`✅ All ${passCount}/${testCount} tests passed.\n\n`);
    process.exit(0);
} else {
    process.stdout.write(`❌ ${failures.length} test(s) failed.\n\n`);
    process.exit(1);
}