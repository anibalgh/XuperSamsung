/**
 * tests/crypto.test.mjs
 *
 * Known-answer tests for the zero-dependency crypto chain used by the portal
 * wire protocol (D1 batch — docs/AUTH_PROTOCOL.md):
 *
 *   - MD5 (RFC 1321) — cross-checked against node:crypto.
 *   - AES-128-ECB (FIPS-197) — cross-checked against node:crypto.
 *   - 3DES-ECB (FIPS SP800-67 KAT + roundtrip).
 *   - portal-crypto: S derivation from PORTAL_KEY, password transform
 *     (md5hex(pwd+salt)+AES_b64), body encrypt/decrypt roundtrip.
 *
 * KATs with synthetic values only — the user's real credentials are NEVER
 * written to repository files (see docs/AUTH_PROTOCOL.md, sección D1).
 *
 * Run with: node tests/crypto.test.mjs
 */

import assert from 'assert';
import { createHash, createCipheriv, randomBytes } from 'node:crypto';

import { md5Hex }                      from '../src/crypto/md5.js';
import { aesEcbEncrypt }                from '../src/crypto/aes.js';
import { des3EcbEncrypt, des3EcbDecrypt, pkcs5Pad, pkcs5Unpad,
         utf8ToBytes, bytesToUtf8 }     from '../src/crypto/des3.js';
import {
    appB64Decode, base64Encode, hexEncodeChars, hexDecode,
    deriveSessionKey, bodyKey, transformPassword,
    encryptBody, decryptDataField,
    K1, PWD_SALT, PWD_AES_KEY,
} from '../src/crypto/portal-crypto.js';
import { PORTAL_CONFIG }                from '../config/portal.config.js';

// Suppress console noise unless TEST_VERBOSE is set
if (!process.env.TEST_VERBOSE) {
    console.log  = () => {};
    console.warn = () => {};
    console.error = () => {};
}

let testCount = 0;
let passCount = 0;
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

const hex = (bytes) => Buffer.from(bytes).toString('hex');

process.stdout.write('\nCrypto Chain Tests (D1 wire protocol)\n────────────────────────────────────────\n');

// ── MD5 ───────────────────────────────────────────────────────────────────────

await test('MD5: RFC 1321 A.5 test suite', () => {
    assert.strictEqual(md5Hex(''), 'd41d8cd98f00b204e9800998ecf8427e');
    assert.strictEqual(md5Hex('a'), '0cc175b9c0f1b6a831c399e269772661');
    assert.strictEqual(md5Hex('abc'), '900150983cd24fb0d6963f7d28e17f72');
    assert.strictEqual(md5Hex('message digest'), 'f96b697d7cb7938d525a2f31aaf161d0');
    assert.strictEqual(md5Hex('abcdefghijklmnopqrstuvwxyz'), 'c3fcd3d76192e4007dfb496cca67e13b');
});

await test('MD5: matches node:crypto for lengths 0..200 (latin+UTF-8)', () => {
    for (let n = 0; n <= 200; n++) {
        const s = 'a'.repeat(n);
        assert.strictEqual(md5Hex(s), createHash('md5').update(s).digest('hex'), `len=${n}`);
        if (n % 40 === 0) {
            const u = 'ñç€漢'.repeat(Math.max(1, Math.ceil(n / 4)));
            assert.strictEqual(md5Hex(u), createHash('md5').update(u).digest('hex'), `utf8 len=${n}`);
        }
    }
});

// ── AES-128-ECB ──────────────────────────────────────────────────────────────

await test('AES: FIPS-197 C.1 known-answer vector', () => {
    const key = Array.from({ length: 16 }, (_, i) => i);
    const pt  = [0x00,0x11,0x22,0x33,0x44,0x55,0x66,0x77,0x88,0x99,0xaa,0xbb,0xcc,0xdd,0xee,0xff];
    assert.strictEqual(hex(aesEcbEncrypt(key, pt)), '69c4e0d86a7b0430d8cdb78070b4c55a');
});

await test('AES: matches node:crypto for 200 random 16-byte blobs', () => {
    for (let t = 0; t < 200; t++) {
        const k = randomBytes(16);
        const p = randomBytes(16);
        const c = createCipheriv('aes-128-ecb', k, null);
        c.setAutoPadding(false);
        const expect = Buffer.concat([c.update(p), c.final()]);
        assert.strictEqual(hex(aesEcbEncrypt([...k], [...p])), expect.toString('hex'), `blob ${t}`);
    }
});

// ── 3DES-ECB ─────────────────────────────────────────────────────────────────

await test('3DES: SP800-67 KAT (Now is t → 314f8327fa7a09a8)', () => {
    const k = [0x01,0x23,0x45,0x67,0x89,0xab,0xcd,0xef,0x23,0x45,0x67,0x89,0xab,0xcd,0xef,0x01,0x45,0x67,0x89,0xab,0xcd,0xef,0x01,0x23];
    assert.strictEqual(hex(des3EcbEncrypt(k, utf8ToBytes('Now is t'))), '314f8327fa7a09a8');
    assert.strictEqual(hex(des3EcbDecrypt(k, [0x31,0x4f,0x83,0x27,0xfa,0x7a,0x09,0xa8])), '4e6f772069732074');
});

await test('3DES: roundtrip multi-block UTF-8 + PKCS5 padding', () => {
    const k = randomBytes(24);
    for (const s of ['', 'x', 'hello world', 'ñç€漢'.repeat(20), JSON.stringify({ a: 1, lista: [1, 2, 3] })]) {
        const pt = utf8ToBytes(s);
        const ct = des3EcbEncrypt(k, pkcs5Pad(pt));
        assert.strictEqual(ct.length % 8, 0, 'ciphertext must be block-aligned');
        assert.strictEqual(bytesToUtf8(pkcs5Unpad(des3EcbDecrypt(k, ct))), s, `roundtrip "${s.slice(0, 20)}"`);
    }
});

// ── portal-crypto ─────────────────────────────────────────────────────────────

await test('appB64Decode/base64Encode roundtrip for random blobs', () => {
    for (let t = 0; t < 100; t++) {
        const blob = randomBytes(1 + Math.floor(Math.random() * 40));
        const b64 = base64Encode(blob);
        assert.deepStrictEqual(appB64Decode(b64), [...blob], `blob ${t}`);
    }
});

await test('hexEncodeChars/hexDecode roundtrip (latin1 chars)', () => {
    for (let t = 0; t < 50; t++) {
        const chars = Array.from({ length: 1 + Math.floor(Math.random() * 30) },
            () => Math.floor(Math.random() * 256));
        const s = chars.map((c) => String.fromCharCode(c)).join('');
        assert.deepStrictEqual(hexDecode(hexEncodeChars(s)), chars, `hex roundtrip ${t}`);
    }
});

await test('S derivation: PORTAL_KEY → 568e194f-d170-4369-96e8-4a457f641880', () => {
    const S = deriveSessionKey(PORTAL_CONFIG.PORTAL_KEY_HEX);
    assert.strictEqual(S, '568e194f-d170-4369-96e8-4a457f641880');
    assert.strictEqual(bodyKey(S).length, 24, 'body key must be 24 bytes for DESedeKeySpec');
});

await test('transformPassword: KAT md5hex(pwd+salt)+AES_b64 (synthetic pwd)', () => {
    // KAT computed with pycryptodome from the synthetic password only.
    const expected = '8773366cf8428e54783324b751e666abadYPXuf+bckWF7covIfRpQ==';
    assert.strictEqual(transformPassword('S3cr3t-test!'), expected);
    // Structural invariants: 32 hex chars + Base64 part
    const t = transformPassword('anything');
    assert.ok(/^[0-9a-f]{32}[A-Za-z0-9+/=]+$/.test(t), 'transform shape');
    // Constants match the APK evidence
    assert.strictEqual(PWD_SALT, 'ntFT65w6itH!lHCPw7D=@qnsFC5adD28');
    assert.strictEqual(PWD_AES_KEY, 'ntFT65w6itH!lHCP');
    assert.strictEqual(K1, '*&@!6d5d-c483-4720-bb29-785b8f321c^%');
});

await test('encryptBody/decryptDataField roundtrip (wire format)', () => {
    const S = deriveSessionKey(PORTAL_CONFIG.PORTAL_KEY_HEX);
    const payloads = [
        '{}',
        JSON.stringify({ user_name: 'test@example.com', account_type: 1 }),
        JSON.stringify({ texto: 'ñç€漢 emoji-free', num: 42, bool: true }),
    ];
    for (const p of payloads) {
        const wire = encryptBody(p, S);
        assert.ok(/^[0-9a-f]+$/.test(wire), 'wire body must be lowercase hex');
        assert.strictEqual(wire.length % 2, 0, 'hex length must be even');
        assert.strictEqual(decryptDataField(wire, S), p, 'roundtrip');
    }
    // Cross-key decryption must NOT yield the original plaintext (key sensitivity).
    // Ojo: mutar PORTAL_KEY no sirve como clave "errónea" — la diferencia cae
    // fuera de los primeros 24 bytes de bodyKey y la clave efectivo coincide.
    // Se usa una clave de sesión genuinamente distinta.
    const S2 = '00000000-0000-0000-0000-000000000000';
    let wrongKeyOut = null;
    try { wrongKeyOut = decryptDataField(encryptBody(payloads[1], S), S2); } catch (_) { /* también válido */ }
    assert.ok(wrongKeyOut !== payloads[1], 'different key must not decrypt to the same plaintext');
});

// ── Summary ───────────────────────────────────────────────────────────────────
process.stdout.write(`\n────────────────────────────────────────\n`);
if (failures.length === 0) {
    process.stdout.write(`✅ All ${passCount}/${testCount} tests passed.\n\n`);
    process.exit(0);
} else {
    process.stdout.write(`❌ ${failures.length} test(s) failed.\n\n`);
    process.exit(1);
}