/**
 * src/crypto/des3.js
 *
 * 3DES-ECB/PKCS5 puro JS (zero-dependencies), necesario porque WebCrypto no
 * expone DESede y el wire del portal Xuper (ver docs/AUTH_PROTOCOL.md) es
 * hex(Base64(3DES-ECB/PKCS5(JSON))).
 *
 * Las tablas IP/FP/E/S/P/PC1/PC2 son las tablas estándar del FIPS 46 (datos
 * factuales del algoritmo; referencia pública: SymCrypt (MIT), FIPS 46,
 * Wikipedia DES). La implementación de clase (Feistel clásico con tablas) se
 * valida contra vectores FIPS en tests/crypto.test.mjs.
 */

// ── Tablas estándar DES ───────────────────────────────────────────────────────
const IP = [
    58, 50, 42, 34, 26, 18, 10, 2, 60, 52, 44, 36, 28, 20, 12, 4,
    62, 54, 46, 38, 30, 22, 14, 6, 64, 56, 48, 40, 32, 24, 16, 8,
    57, 49, 41, 33, 25, 17, 9, 1, 59, 51, 43, 35, 27, 19, 11, 3,
    61, 53, 45, 37, 29, 21, 13, 5, 63, 55, 47, 39, 31, 23, 15, 7
];
const FP = [
    40, 8, 48, 16, 56, 24, 64, 32, 39, 7, 47, 15, 55, 23, 63, 31,
    38, 6, 46, 14, 54, 22, 62, 30, 37, 5, 45, 13, 53, 21, 61, 29,
    36, 4, 44, 12, 52, 20, 60, 28, 35, 3, 43, 11, 51, 19, 59, 27,
    34, 2, 42, 10, 50, 18, 58, 26, 33, 1, 41, 9, 49, 17, 57, 25
];
const E = [
    32, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9, 8, 9, 10, 11, 12, 13,
    12, 13, 14, 15, 16, 17, 16, 17, 18, 19, 20, 21, 20, 21, 22, 23, 24, 25,
    24, 25, 26, 27, 28, 29, 28, 29, 30, 31, 32, 1
];
const SBOX = [
    // S1
    [14, 4, 13, 1, 2, 15, 11, 8, 3, 10, 6, 12, 5, 9, 0, 7,
     0, 15, 7, 4, 14, 2, 13, 1, 10, 6, 12, 11, 9, 5, 3, 8,
     4, 1, 14, 8, 13, 6, 2, 11, 15, 12, 9, 7, 3, 10, 5, 0,
     15, 12, 8, 2, 4, 9, 1, 7, 5, 11, 3, 14, 10, 0, 6, 13],
    // S2
    [15, 1, 8, 14, 6, 11, 3, 4, 9, 7, 2, 13, 12, 0, 5, 10,
     3, 13, 4, 7, 15, 2, 8, 14, 12, 0, 1, 10, 6, 9, 11, 5,
     0, 14, 7, 11, 10, 4, 13, 1, 5, 8, 12, 6, 9, 3, 2, 15,
     13, 8, 10, 1, 3, 15, 4, 2, 11, 6, 7, 12, 0, 5, 14, 9],
    // S3
    [10, 0, 9, 14, 6, 3, 15, 5, 1, 13, 12, 7, 11, 4, 2, 8,
     13, 7, 0, 9, 3, 4, 6, 10, 2, 8, 5, 14, 12, 11, 15, 1,
     13, 6, 4, 9, 8, 15, 3, 0, 11, 1, 2, 12, 5, 10, 14, 7,
     1, 10, 13, 0, 6, 9, 8, 7, 4, 15, 14, 3, 11, 5, 2, 12],
    // S4
    [7, 13, 14, 3, 0, 6, 9, 10, 1, 2, 8, 5, 11, 12, 4, 15,
     13, 8, 11, 5, 6, 15, 0, 3, 4, 7, 2, 12, 1, 10, 14, 9,
     10, 6, 9, 0, 12, 11, 7, 13, 15, 1, 3, 14, 5, 2, 8, 4,
     3, 15, 0, 6, 10, 1, 13, 8, 9, 4, 5, 11, 12, 7, 2, 14],
    // S5
    [2, 12, 4, 1, 7, 10, 11, 6, 8, 5, 3, 15, 13, 0, 14, 9,
     14, 11, 2, 12, 4, 7, 13, 1, 5, 0, 15, 10, 3, 9, 8, 6,
     4, 2, 1, 11, 10, 13, 7, 8, 15, 9, 12, 5, 6, 3, 0, 14,
     11, 8, 12, 7, 1, 14, 2, 13, 6, 15, 0, 9, 10, 4, 5, 3],
    // S6
    [12, 1, 10, 15, 9, 2, 6, 8, 0, 13, 3, 4, 14, 7, 5, 11,
     10, 15, 4, 2, 7, 12, 9, 5, 6, 1, 13, 14, 0, 11, 3, 8,
     9, 14, 15, 5, 2, 8, 12, 3, 7, 0, 4, 10, 1, 13, 11, 6,
     4, 3, 2, 12, 9, 5, 15, 10, 11, 14, 1, 7, 6, 0, 8, 13],
    // S7
    [4, 11, 2, 14, 15, 0, 8, 13, 3, 12, 9, 7, 5, 10, 6, 1,
     13, 0, 11, 7, 4, 9, 1, 10, 14, 3, 5, 12, 2, 15, 8, 6,
     1, 4, 11, 13, 12, 3, 7, 14, 10, 15, 6, 8, 0, 5, 9, 2,
     6, 11, 13, 8, 1, 4, 10, 7, 9, 5, 0, 15, 14, 2, 3, 12],
    // S8
    [13, 2, 8, 4, 6, 15, 11, 1, 10, 9, 3, 14, 5, 0, 12, 7,
     1, 15, 13, 8, 10, 3, 7, 4, 12, 5, 6, 11, 0, 14, 9, 2,
     7, 11, 4, 1, 9, 12, 14, 2, 0, 6, 10, 13, 15, 3, 5, 8,
     2, 1, 14, 7, 4, 10, 8, 13, 15, 12, 9, 0, 3, 5, 6, 11]
];
const P = [
    16, 7, 20, 21, 29, 12, 28, 17, 1, 15, 23, 26, 5, 18, 31, 10,
    2, 8, 24, 14, 32, 27, 3, 9, 19, 13, 30, 6, 22, 11, 4, 25
];
const PC1 = [
    57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18,
    10, 2, 59, 51, 43, 35, 27, 19, 11, 3, 60, 52, 44, 36,
    63, 55, 47, 39, 31, 23, 15, 7, 62, 54, 46, 38, 30, 22,
    14, 6, 61, 53, 45, 37, 29, 21, 13, 5, 28, 20, 12, 4
];
const PC2 = [
    14, 17, 11, 24, 1, 5, 3, 28, 15, 6, 21, 10,
    23, 19, 12, 4, 26, 8, 16, 7, 27, 20, 13, 2,
    41, 52, 31, 37, 47, 55, 30, 40, 51, 45, 33, 48,
    44, 49, 39, 56, 34, 53, 46, 42, 50, 36, 29, 32
];
const SHIFTS = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1];

// ── Utilidades de bits ─────────────────────────────────────────────────────────

/** Permuta los 64 bits de `input` (array de 64 bits) según `table` (1-based). */
function permute(input, table, outLen) {
    const out = new Array(outLen);
    for (let i = 0; i < outLen; i++) out[i] = input[table[i] - 1];
    return out;
}

function bytesToBits(bytes) {
    const bits = new Array(64);
    for (let i = 0; i < 8; i++) {
        for (let b = 0; b < 8; b++) bits[i * 8 + b] = (bytes[i] >> (7 - b)) & 1;
    }
    return bits;
}

function bitsToBytes(bits) {
    const bytes = new Array(8);
    for (let i = 0; i < 8; i++) {
        let v = 0;
        for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
        bytes[i] = v;
    }
    return bytes;
}

/** Genera los 16 round keys (48 bits c/u) para una clave DES de 8 bytes. */
function desKeySchedule(keyBytes) {
    const keyBits = bytesToBits(keyBytes);
    const k = permute(keyBits, PC1, 56);
    const C = k.slice(0, 28);
    const D = k.slice(28);
    const roundKeys = [];
    for (let r = 0; r < 16; r++) {
        const s = SHIFTS[r];
        for (let i = 0; i < s; i++) {
            C.push(C.shift());
            D.push(D.shift());
        }
        const cd = C.concat(D);
        roundKeys.push(permute(cd, PC2, 48));
    }
    return roundKeys;
}

/** Una operación DES de un solo block (8 bytes), sentido encrypt o decrypt. */
function desBlock(keyBytes, block, decrypt) {
    const roundKeys = desKeySchedule(keyBytes);
    if (decrypt) roundKeys.reverse();
    let bits = bytesToBits(block);
    bits = permute(bits, IP, 64);
    let L = bits.slice(0, 32);
    let R = bits.slice(32);
    for (let r = 0; r < 16; r++) {
        const rk = roundKeys[r];
        const expR = permute(R, E, 48);
        for (let i = 0; i < 48; i++) expR[i] ^= rk[i];
        const sOut = new Array(32);
        for (let i = 0; i < 8; i++) {
            const six = expR.slice(i * 6, i * 6 + 6);
            const row = ((six[0] << 1) | six[5]);
            const col = (six[1] << 3) | (six[2] << 2) | (six[3] << 1) | six[4];
            const v = SBOX[i][row * 16 + col];
            sOut[i * 4 + 0] = (v >> 3) & 1;
            sOut[i * 4 + 1] = (v >> 2) & 1;
            sOut[i * 4 + 2] = (v >> 1) & 1;
            sOut[i * 4 + 3] = v & 1;
        }
        const p = permute(sOut, P, 32);
        const newR = new Array(32);
        for (let i = 0; i < 32; i++) newR[i] = L[i] ^ p[i];
        L = R;
        R = newR;
    }
    // swap final tras el último round
    const combined = R.concat(L);
    bits = permute(combined, FP, 64);
    return bitsToBytes(bits);
}

function desEncryptBlock(key, block) { return desBlock(key, block, false); }
function desDecryptBlock(key, block) { return desBlock(key, block, true); }

/**
 * 3DES-ECB (EDE: E_k1, D_k2, E_k3; clave de 24 bytes; con 16 bytes usa K1,K2,K1).
 * Equivale a javax.crypto DESede/ECB y a pycryptodome DES3 ECB.
 */
export function des3EcbEncrypt(key24, data) {
    const k1 = key24.slice(0, 8);
    const k2 = key24.slice(8, 16);
    const k3 = key24.slice(16, 24);
    const out = new Array(data.length);
    for (let i = 0; i < data.length; i += 8) {
        let block = data.slice(i, i + 8);
        block = desEncryptBlock(k1, block);
        block = desDecryptBlock(k2, block);
        block = desEncryptBlock(k3, block);
        for (let j = 0; j < 8; j++) out[i + j] = block[j];
    }
    return out;
}

export function des3EcbDecrypt(key24, data) {
    const k1 = key24.slice(0, 8);
    const k2 = key24.slice(8, 16);
    const k3 = key24.slice(16, 24);
    const out = new Array(data.length);
    for (let i = 0; i < data.length; i += 8) {
        let block = data.slice(i, i + 8);
        block = desDecryptBlock(k3, block);
        block = desEncryptBlock(k2, block);
        block = desDecryptBlock(k1, block);
        for (let j = 0; j < 8; j++) out[i + j] = block[j];
    }
    return out;
}

/** PKCS5/PKCS7 padding (bloque 8). */
export function pkcs5Pad(bytes) {
    const pad = 8 - (bytes.length % 8);
    const out = bytes.slice();
    for (let i = 0; i < pad; i++) out.push(pad);
    return out;
}

export function pkcs5Unpad(bytes) {
    const pad = bytes[bytes.length - 1];
    if (pad >= 1 && pad <= 8 && bytes.length >= pad) {
        for (let i = bytes.length - pad; i < bytes.length; i++) {
            if (bytes[i] !== pad) return bytes;
        }
        return bytes.slice(0, bytes.length - pad);
    }
    return bytes;
}

export function utf8ToBytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.codePointAt(i);
        if (c > 0xFFFF) i++;
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
        else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
}

export function bytesToUtf8(bytes) {
    let str = '';
    for (let i = 0; i < bytes.length;) {
        const b = bytes[i++];
        if (b === undefined) break; // truncated tail
        if (b < 0x80) str += String.fromCharCode(b);
        else if ((b & 0xE0) === 0xC0) str += String.fromCharCode(((b & 0x1F) << 6) | (bytes[i++] & 63));
        else if ((b & 0xF0) === 0xE0) str += String.fromCharCode(((b & 0x0F) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63));
        else {
            const cp = ((b & 0x07) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
            // Java new String(bytes, UTF-8) nunca lanza: las secuencias malformadas
            // se reemplazan por U+FFFD. Espejar esa tolerancia (clave errónea →
            // basura binaria no debe explotar el decoder).
            str += (cp > 0x10FFFF) ? '\uFFFD' : String.fromCodePoint(cp);
        }
    }
    return str;
}