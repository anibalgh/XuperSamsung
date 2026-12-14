/**
 * tests/build.test.mjs
 *
 * Regression tests for the build pipeline (plan items A3 and the earlier
 * build-tizen fixes):
 *   - The packaged artifacts must all carry the version from the single
 *     source of truth (config/app.config.js).
 *   - config/ must be present inside .buildResult (src modules import it).
 *   - BUILD_PROFILE=prod must switch the copied profile to tizenProd.
 *
 * Run with: node tests/build.test.mjs
 */

import assert from 'assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD_DIR = path.join(ROOT, '.buildResult');
const DIST_DIR = path.join(ROOT, 'dist');

const verbose = !!process.env.TEST_VERBOSE;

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

function runBuild(env = {}) {
    const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-tizen.js')], {
        cwd: ROOT,
        env: { ...process.env, ...env },
        encoding: 'utf8',
        stdio: verbose ? 'inherit' : ['ignore', 'pipe', 'pipe']
    });
    assert.strictEqual(res.status, 0, `build exited with ${res.status}: ${res.stderr || ''}`);
    return res;
}

function readBuildFile(relPath) {
    return fs.readFileSync(path.join(BUILD_DIR, relPath), 'utf8');
}

// ── Source of truth ───────────────────────────────────────────────────────────

const { APP_CONFIG } = await import('../config/app.config.js');
const canonicalVersion = APP_CONFIG.version;

process.stdout.write('\nBuild Pipeline Tests\n────────────────────\n');

await test(`Canonical version is well-formed (${canonicalVersion})`, () => {
    assert.match(canonicalVersion, /^\d+\.\d+\.\d+$/, 'version must be semver-like');
});

await test('Default build: dist/build-info.json carries the canonical version', () => {
    runBuild();
    const info = JSON.parse(fs.readFileSync(path.join(DIST_DIR, 'build-info.json'), 'utf8'));
    assert.strictEqual(info.appVersion, canonicalVersion, 'build-info appVersion must match config/app.config.js');
    assert.strictEqual(info.wgtFilename, `XuperSamsung-${canonicalVersion}.wgt`, 'WGT filename must match the version');
});

await test('Default build: copied config modules are present and version-synced', () => {
    runBuild();
    // config/ must ship inside the build (src modules import ../../config/*.js)
    assert.ok(fs.existsSync(path.join(BUILD_DIR, 'config', 'app.config.js')), 'config/app.config.js must be packaged');
    assert.ok(fs.existsSync(path.join(BUILD_DIR, 'config', 'portal.config.js')), 'config/portal.config.js must be packaged');

    const copiedConfig = readBuildFile(path.join('config', 'app.config.js'));
    assert.ok(copiedConfig.includes(`version: "${canonicalVersion}"`), 'copied app config must carry the canonical version');

    const copiedXml = readBuildFile('config.xml');
    assert.ok(copiedXml.includes(`version="${canonicalVersion}"`), 'widget config.xml must carry the canonical version');
});

await test('BUILD_PROFILE=prod switches the packaged profile to tizenProd', () => {
    runBuild({ BUILD_PROFILE: 'prod' });
    const copiedConfig = readBuildFile(path.join('config', 'app.config.js'));
    assert.ok(/const ACTIVE_PROFILE = PROFILES\.tizenProd;/.test(copiedConfig), 'prod build must use tizenProd');
});

await test('Default build produces a valid ZIP WGT artifact', () => {
    runBuild();
    const wgt = path.join(ROOT, `XuperSamsung-${canonicalVersion}.wgt`);
    assert.ok(fs.existsSync(wgt), 'WGT artifact must be produced by the build');
    const buf = fs.readFileSync(wgt);
    assert.strictEqual(buf[0], 0x50, 'WGT must be a ZIP (PK signature)');
});

await test('BUILD_PROFILE=bogus fails the build with a clear error', () => {
    const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-tizen.js')], {
        cwd: ROOT,
        env: { ...process.env, BUILD_PROFILE: 'bogus' },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
    });
    assert.strictEqual(res.status, 1, 'invalid profile must exit 1');
    assert.ok((res.stderr + res.stdout).includes('Unknown BUILD_PROFILE'), 'error must name the invalid profile');
});

process.stdout.write(`\n────────────────────\n`);
if (failures.length === 0) {
    process.stdout.write(`✅ All ${passCount}/${testCount} tests passed.\n\n`);
    process.exit(0);
} else {
    process.stdout.write(`❌ ${failures.length} test(s) failed.\n\n`);
    process.exit(1);
}