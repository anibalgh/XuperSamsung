/**
 * src/crypto/aes.js — AES-ECB (PKCS5) puro JS, solo cifrado, clave 16 bytes.
 * Usado por la transformación de password del portal Xuper
 * (k2/a.java: AES/ECB/PKCS5Padding → Base64; ver docs/AUTH_PROTOCOL.md).
 * El S-box se genera algebraicamente (inverso en GF(2^8) + transformación
 * afín), sin tablas mágicas.
 */

function buildSbox() {
    // GF(2^8) con polinomio 0x11B
    const inv = new Array(256);
    let x = 1;
    const mul = (a, b) => {
        let r = 0;
        for (let i = 0; i < 8; i++) {
            if (b & 1) r ^= a;
            const hi = a & 0x80;
            a = (a << 1) & 0xFF;
            if (hi) a ^= 0x1B;
            b >>= 1;
        }
        return r;
    };
    // construir tabla de inversos por enumeración
    const logT = new Array(256).fill(-1);
    const expT = new Array(256);
    x = 1;
    for (let i = 0; i < 255; i++) {
        expT[i] = x;
        logT[x] = i;
        x = mul(x, 3); // 3 es generador
    }
    expT[255] = expT[0];
    for (let i = 0; i < 256; i++) {
        if (i === 0) { inv[i] = 0; continue; }
        inv[i] = expT[(255 - (logT[i] % 255)) % 255];
    }
    const sbox = new Array(256);
    const rot = (v, n) => ((v << n) | (v >>> (8 - n))) & 0xFF;
    for (let i = 0; i < 256; i++) {
        const b = inv[i];
        // transformación afín FIPS-197 §5.1.1: b ^ rotl(b,1..4) ^ 0x63
        sbox[i] = (b ^ rot(b, 1) ^ rot(b, 2) ^ rot(b, 3) ^ rot(b, 4) ^ 0x63) & 0xFF;
    }
    return sbox;
}

const SBOX = buildSbox();
const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1B, 0x36, 0x6C];

function xtime(a) { return ((a << 1) ^ ((a >>> 7) * 0x1B)) & 0xFF; }

/** Expansion de clave AES-128 → 11 round keys de 16 bytes. */
function expandKey(key) {
    const w = [];
    for (let i = 0; i < 4; i++) w.push([key[i * 4], key[i * 4 + 1], key[i * 4 + 2], key[i * 4 + 3]]);
    for (let i = 4; i < 44; i++) {
        let t = w[i - 1].slice();
        if (i % 4 === 0) {
            t = t.slice(1).concat(t.slice(0, 1)); // RotWord
            t = t.map((b) => SBOX[b]);             // SubWord
            t[0] ^= RCON[i / 4 - 1];
        }
        w.push(w[i - 4].map((b, j) => b ^ t[j]));
    }
    return w;
}

/** Cifra un bloque de 16 bytes (state column-major como en FIPS-197). */
function encryptBlock(keyWords, block) {
    const s = new Array(16);
    for (let i = 0; i < 16; i++) s[i] = block[i];
    const addRoundKey = (rnd) => {
        for (let c = 0; c < 4; c++) {
            for (let r = 0; r < 4; r++) s[c * 4 + r] ^= keyWords[rnd * 4 + c][r];
        }
    };
    // FIPS-197 state indexing: s[row + 4*col]; our flat index = c*4+r (col-major)
    addRoundKey(0);
    for (let rnd = 1; rnd <= 10; rnd++) {
        // SubBytes
        for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
        // ShiftRows: fila r se rota r posiciones (state index = col*4 + row)
        for (let r = 1; r < 4; r++) {
            const row = [s[r], s[4 + r], s[8 + r], s[12 + r]];
            const shifted = row.map((_, c) => row[(c + r) % 4]);
            for (let c = 0; c < 4; c++) s[c * 4 + r] = shifted[c];
        }
        // MixColumns
        if (rnd !== 10) {
            for (let c = 0; c < 4; c++) {
                const a0 = s[c * 4], a1 = s[c * 4 + 1], a2 = s[c * 4 + 2], a3 = s[c * 4 + 3];
                s[c * 4 + 0] = xtime(a0) ^ (xtime(a1) ^ a1) ^ a2 ^ a3;
                s[c * 4 + 1] = a0 ^ xtime(a1) ^ (xtime(a2) ^ a2) ^ a3;
                s[c * 4 + 2] = a0 ^ a1 ^ xtime(a2) ^ (xtime(a3) ^ a3);
                s[c * 4 + 3] = (xtime(a0) ^ a0) ^ a1 ^ a2 ^ xtime(a3);
            }
        }
        addRoundKey(rnd);
    }
    return s;
}

/**
 * AES-ECB/PKCS5 encrypt de `data` con clave de 16 bytes. Devuelve bytes.
 */
export function aesEcbEncrypt(key16, data) {
    const w = expandKey(key16);
    const out = [];
    for (let i = 0; i < data.length; i += 16) {
        const block = data.slice(i, i + 16);
        const enc = encryptBlock(w, block);
        for (let j = 0; j < 16; j++) out.push(enc[j]);
    }
    return out;
}