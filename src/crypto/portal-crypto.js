/**
 * src/crypto/portal-crypto.js
 *
 * Capa de protocolo del portal Xuper (zero-dependencies). Espeja el wire
 * verificado en vivo contra el servicio real (docs/AUTH_PROTOCOL.md, sección
 * D1): cuerpo = hex(Base64(3DES-ECB/PKCS5(JSON UTF-8))), clave de body =
 * e(S)[:24], y transformación de password md5hex(pwd+salt)+AES_b64(pwd).
 *
 * Cadena de clave (revertida del APK):
 *   PORTAL_KEY (112 hex) → hex-decode (56 bytes ASCII) → appB64Decode (40 B)
 *   → 3DES-descifrar con e(k1)[:24] (k1 literal) → unpad → S (UUID 36 chars).
 */

import { des3EcbEncrypt, des3EcbDecrypt, pkcs5Pad, pkcs5Unpad, utf8ToBytes, bytesToUtf8 } from './des3.js';
import { md5Hex } from './md5.js';
import { aesEcbEncrypt } from './aes.js';

// Alfabeto Base64 estándar (el decoder "custom" del app usa el mismo orden).
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_TABLE = {};
for (let i = 0; i < B64.length; i++) B64_TABLE[B64.charCodeAt(i)] = i;

/**
 * dc/a.java e(): decoder Base64 con semántica sun.misc (chars desconocidos →
 * -1, maneja '=' como padding). Espeja probe_login_lib.app_b64_decode.
 */
export function appB64Decode(str) {
    const data = utf8ToBytes(str);
    const out = [];
    const n = data.length;
    let i = 0;
    while (i < n) {
        const v = [];
        for (let j = 0; j < 4; j++) v.push(i + j < n ? (B64_TABLE[data[i + j]] ?? -1) : -1);
        let eq = 0;
        for (let j = 0; j < 4; j++) if (i + j < n && data[i + j] === 61) eq++;
        if (eq === 2) {
            out.push(((v[0] << 2) | ((v[1] & 0x30) >> 4)) & 0xFF);
            i += 4;
            continue;
        }
        if (eq === 1) {
            out.push(((v[0] << 2) | ((v[1] & 0x30) >> 4)) & 0xFF);
            out.push((((v[1] & 0x0F) << 4) | ((v[2] & 0x3C) >> 2)) & 0xFF);
            i += 4;
            continue;
        }
        out.push(((v[0] << 2) | ((v[1] & 0x30) >> 4)) & 0xFF);
        out.push((((v[1] & 0x0F) << 4) | ((v[2] & 0x3C) >> 2)) & 0xFF);
        out.push((((v[2] & 0x03) << 6) | (v[3] & 0x3F)) & 0xFF);
        i += 4;
    }
    return out;
}

/** fc/a.java c(): hex por char (Integer.toHexString por carácter). */
export function hexEncodeChars(str) {
    let out = '';
    for (let i = 0; i < str.length; i++) out += str.charCodeAt(i).toString(16).padStart(2, '0');
    return out;
}

export function hexDecode(hex) {
    const out = [];
    for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.substr(i, 2), 16));
    return out;
}

/** Base64 estándar con padding (para el wire del body). */
export function base64Encode(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
        out += B64[b0 >> 2];
        out += B64[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
        out += b1 !== undefined ? B64[((b1 & 0x0F) << 2) | ((b2 ?? 0) >> 6)] : '=';
        out += b2 !== undefined ? B64[b2 & 0x3F] : '=';
    }
    return out;
}

// ── Claves del protocolo ──────────────────────────────────────────────────────

export const K1 = '*&@!6d5d-c483-4720-bb29-785b8f321c^%';
export const PWD_SALT = 'ntFT65w6itH!lHCPw7D=@qnsFC5adD28';
export const PWD_AES_KEY = 'ntFT65w6itH!lHCP';

/** e(S)[:24] — clave 3DES del body a partir de la clave de sesión S. */
export function bodyKey(S) {
    return appB64Decode(S).slice(0, 24);
}

/** Clave 3DES para descifrar el material de PORTAL_KEY. */
export function k1Key() {
    return appB64Decode(K1).slice(0, 24);
}

/**
 * Deriva S a partir del metadata PORTAL_KEY del manifest del APK.
 * Cadena: hex → ASCII(base64) → appB64Decode → 3DES-decrypt(k1Key) → unpad.
 */
export function deriveSessionKey(portalKeyHex) {
    const ascii = bytesToUtf8(hexDecode(portalKeyHex));
    const ct = appB64Decode(ascii);
    const pt = pkcs5Unpad(des3EcbDecrypt(k1Key(), ct));
    return bytesToUtf8(pt);
}

/**
 * fc/b.java b(): hex(Base64(3DES-ECB/PKCS5(utf8(json)))).
 */
export function encryptBody(jsonStr, S) {
    const ct = des3EcbEncrypt(bodyKey(S), pkcs5Pad(utf8ToBytes(jsonStr)));
    return hexEncodeChars(base64Encode(ct));
}

/**
 * fc/b.java a(): hex → Base64 → 3DES-decrypt → unpad → utf8.
 */
export function decryptDataField(hexStr, S) {
    const raw = hexDecode(hexStr);
    const ct = appB64Decode(bytesToUtf8(raw));
    const pt = pkcs5Unpad(des3EcbDecrypt(bodyKey(S), ct));
    return bytesToUtf8(pt);
}

/**
 * k2/b/c.java c(): transformación de password del app:
 * md5hex(pwd + salt) + AES-ECB-b64(pwd).
 */
export function transformPassword(pwd) {
    const md5Part = md5Hex(pwd + PWD_SALT);
    const aesPart = base64Encode(aesEcbEncrypt(utf8ToBytes(PWD_AES_KEY), pkcs5Pad(utf8ToBytes(pwd))));
    return (md5Part + aesPart).trim();
}