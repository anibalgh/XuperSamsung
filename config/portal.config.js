/**
 * config/portal.config.js
 *
 * Constantes del protocolo del portal Xuper, verificadas en vivo (D1) contra
 * el servicio real desde el emulador Android — ver docs/AUTH_PROTOCOL.md,
 * sección "D1 — Verificación en vivo con credenciales reales".
 *
 * Ningún valor de este fichero es una credencial de usuario: son constantes
 * públicas del protocolo extraídas del APK de referencia (manifest, DEX).
 */

export const PORTAL_CONFIG = {
    // Override manual del base URL HTTPS del portal (vacío = usar hosts fallback).
    API_BASE_URL: "",
    API_VERSION: "v8",
    REQUEST_TIMEOUT: 10000, // 10 seconds
    ENVIRONMENT: "development",

    /**
     * Metadata PORTAL_KEY del AndroidManifest del APK de referencia (112 chars
     * hex). Cadena de derivación de la clave de sesión S (k2/b/g.java +
     * jb/b/a): hex → ASCII(Base64) → appB64Decode → 3DES-descifrar con
     * e(K1)[:24] → unpad → S (UUID 36 chars). Ver docs/AUTH_PROTOCOL.md.
     */
    PORTAL_KEY_HEX: "346f53476b586674612b4b66324e497a6f726863434832554f6c37597433615275667a582f6e556b634f4b3538304f2b3748567573673d3d",

    /**
     * Hosts fallback 3DES de los string resources del APK (decodificados en el
     * Lote A). El app real despacha hosts vía push Alibaba accs (DomainCache); estos
     * son el último recurso estático. Observados además en vivo (D1):
     * nxiqj.jgrqyxupl.com (dispatch) y zerif.qwcjdungi.com (adserver).
     */
    FALLBACK_HOSTS: {
        portal_main:    "fuxok.nguvmqhpk.com",
        portal_backup:  "mptec.dhkrxuzcy.com",
        epg_main:       "vgwbm.uwfyobivh.com",
        epg_backup:     "rokbd.ysrkwctjg.com",
        ad_main:        "yvhcn.hxjebagrv.com",
        bigbee_main:    "eskna.ucpjdhivl.com",
        bigbee_backup:  "ernsm.prxmnvhcy.com",
        notice_main:    "zxiws.tcgwhnvym.com",
        scan_qr_login:  "dfcsq.divqohamz.com",
        upgrade_main:   "jetsb.hgwtqrpmo.com"
    },

    /**
     * Endpoints del portal (Retrofit sb/b.java del APK). Todos bajo el host
     * del portal; el body viaja cifrado hex(Base64(3DES-ECB/PKCS5(JSON))).
     */
    ENDPOINTS: {
        terminalAuth: "/api/portalCore/terminalAuth",
        login:        "/api/portalCore/v8/login",
        snToken:      "/api/portalCore/v3/snToken",
        active:       "/api/portalCore/v8/active",
        slbInfo:      "/api/portalCore/v14/getSlbInfo",
        loginOut:     "/api/portalCore/v5/loginOut"
    },

    /**
     * Identidad de APK que el app declara en los headers HTTP (zb/a.java:
     * interceptor okhttp añade apk/apkVer/spkgVer a cada petición).
     * spkgVer del app real es "{Build.TIME}_{SDK_INT}_{RELEASE}_{kernel}";
     * aquí se usa una constante documentada (el portal no la valida fuerte).
     */
    APK_IDENTITY: {
        pkg:    "com.android.msandroid",
        apkVer: "43404",
        spkgVer: "4.34.4_33_13_port"
    }
};