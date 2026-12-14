/**
 * src/crypto/md5.js — MD5 puro JS (RFC 1321), usado por la transformación de
 * password del portal Xuper: md5hex(pwd + salt) (ver docs/AUTH_PROTOCOL.md).
 */

function rotl(x, c) { return (x << c) | (x >>> (32 - c)); }

export function md5Hex(str) {
    // UTF-8 encode
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
        let c = str.codePointAt(i);
        if (c > 0xFFFF) i++;
        if (c < 0x80) bytes.push(c);
        else if (c < 0x800) bytes.push(0xC0 | (c >> 6), 0x80 | (c & 63));
        else if (c < 0x10000) bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        else bytes.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    // pad
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    // LSB-first 64-bit length (JS shifts son mod 32: split en dos words 32-bit)
    const lo = bitLen >>> 0;
    const hi = Math.floor(bitLen / 0x100000000) >>> 0;
    for (let i = 0; i < 4; i++) bytes.push((lo >>> (8 * i)) & 0xFF);
    for (let i = 0; i < 4; i++) bytes.push((hi >>> (8 * i)) & 0xFF);

    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
               5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
               4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
               6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    const K = new Array(64);
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;

    for (let chunk = 0; chunk < bytes.length; chunk += 64) {
        const M = new Array(16);
        for (let i = 0; i < 16; i++) {
            M[i] = bytes[chunk + i * 4] | (bytes[chunk + i * 4 + 1] << 8) |
                    (bytes[chunk + i * 4 + 2] << 16) | (bytes[chunk + i * 4 + 3] << 24);
        }
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
            let F, g;
            if (i < 16) { F = (B & C) | (~B & D); g = i; }
            else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
            else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
            else { F = C ^ (B | ~D); g = (7 * i) % 16; }
            const tmp = D;
            D = C; C = B;
            B = (B + rotl((A + F + K[i] + M[g]) >>> 0, S[i])) >>> 0;
            A = tmp;
        }
        a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    const out = [a0, b0, c0, d0];
    let hex = '';
    for (const w of out) {
        for (let i = 0; i < 4; i++) hex += ((w >>> (8 * i)) & 0xFF).toString(16).padStart(2, '0');
    }
    return hex;
}