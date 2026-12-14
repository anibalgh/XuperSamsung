# Inventario de Telemetría y Publicación de Datos del Sistema — Xuper Samsung

> Entregable del **Lote 0** del plan de trabajo (`docs/PLAN_DE_TRABAJO.md`).
> Análisis estático completo del repo (3.886 líneas de código, 34 archivos) y del APK de
> referencia (`Xuper.Hydra.HDR.4KP.apk`, 3 DEX). Fecha: diciembre 2026.
>
> **Conclusión principal:** el port NO contiene telemetría oculta. Los únicos canales de
> publicación externos son (1) el protocolo de portal heredado del APK original (documentado),
> (2) la carga de Google Fonts (innecesaria — **ya auto-hospedada con B1**) y (3) los streams de video
> (contenido, no telemetría). Todo lo que el APK original publica vía Umeng/Firebase/Crashlytics
> **no fue heredado** por el port.

---

## 1. Canales de publicación externa en el código del port (tareas 0.1 y 0.2)

### Canal P1 — Resolución de portal: `https://yumao.puata.info/cc_info`

| Aspecto | Detalle |
|---|---|
| Código | `src/api/PortalResolver.js:33,115` (`fetch` GET con cabecera `appkey`) |
| Datos que ENVÍA | Cabecera `appkey` (identificador estático de aplicación extraído del manifest del APK original; no varía por dispositivo). **No envía identificadores del sistema.** |
| Datos que RECIBE | Mapa de dominios (`portal_main`, `portal_backup`) que determina la base URL del portal. Se cachea 24 h en localStorage. |
| Origen del dato recolectado | Ninguno del dispositivo; el appkey es constante por versión de app. |
| ¿Documentado? | Sí — `docs/AUTH_PROTOCOL.md` (sección Backend). |
| Veredicto | **Necesario** (protocolo del producto). Mantener. |

### Canal P2 — Portal dinámico `PORTAL_MAIN`: credenciales e identificadores de dispositivo

| Aspecto | Detalle |
|---|---|
| Código | `src/api/PortalClient.js` (`_request`, `terminalAuth`, `login`, `validateSession`) → host decidido por P1 |
| Datos que ENVÍA | `terminalAuth` POST `/login`: `deviceId` (**DUID real en Tizen** vía `webapis.productinfo.getDuid()`, UUID sintético en web), `mac` y `sn` **sintéticos** derivados del DUID (`src/device/DeviceManager.js:112-125`), `platform`, `appVersion`. `login` POST `/login`: `username`, `password` en claro sobre HTTPS. `validateSession` GET `/playinfo`: Bearer token. |
| Origen del dato | `webapis.productinfo` (hardware Tizen), entrada del usuario, servidor. |
| ¿Documentado? | Sí — `docs/AUTH_PROTOCOL.md` y `docs/DEVICE_PROTOCOL_MAPPING.md` (decisión de privacidad de no leer MAC/SN reales). |
| Veredicto | **Necesario** (protocolo de licencia del IPTV; el port es fiel al original). Mantener. Nota para el owner: el DUID real viaja al portal en Tizen; es inherente al diseño del producto, no hay opt-out posible sin romper la licencia. |

### Canal P3 — Google Fonts (CSS + fuentes binarias)

| Aspecto | Detalle |
|---|---|
| Código | ~~`index.html:8-10`~~ — **ELIMINADO (B1, dic 2026)** |
| Datos que ENVÍA | Nada a nivel de app; a nivel de red, la IP del dispositivo llega a Google como todo CDN (logging estándar) + huella del navegador por los headers. |
| ¿Documentado? | **No** como telemetría. |
| Veredicto | **Innecesario** y no revelado. En una TV con red restringida además es punto de fallo. → **Resuelto con B1**: fuentes auto-hospedadas en `assets/fonts/outfit/` (Outfit, SIL OFL 1.1, variable font, subsets latin + latin-ext), enlazadas vía `css/fonts.css`. Cero peticiones a Google Fonts. |

### Canal P4 — Streams de video (contenido, no telemetría)

| Aspecto | Detalle |
|---|---|
| Código | `src/player/MockPlayer.js:90` (`videoEl.src = url`), `AvplayManager.js` (AVPlay nativo) |
| Datos | URLs de stream decididas por el portal (o stubs de demo en `PortalClient.js:226-288`, código muerto — tarea A5). El reproductor no añade identificadores. |
| Veredicto | **Necesario** (función del producto). Los stubs `http://commondatastorage.googleapis.com` son placeholders sin cablear. |

### Almacén local (no es publicación, se incluye por completitud)

- `src/storage/StorageManager.js`: tokens de sesión y perfil del usuario en **localStorage** (web) o `tizen.keymanager` (TV, privilegio declarado en `config.xml:18`). Sin salida externa propia; solo se transmiten vía P2 cuando el protocolo lo exige.
- `console.log` en todo el código: salida local, sin analytics ni reportería.
- `server.cjs`: servidor de desarrollo ligado a `127.0.0.1` (corregido en esta sesión), sin capacidad de subida.
- `scripts/*.js`: herramientas de desarrollo locales (leen el APK y ficheros del proyecto); **ninguna realiza llamadas de red** (verificado por grep de `http|fetch|net|dns|upload|post`).
- `views/*.html`: fragmentos estáticos sin scripts ni recursos remotos (verificado).
- `css/*.css`: sin `url()` ni `@import` remotos (verificado).

### Primitivas de red presentes / ausentes

| Primitiva | ¿Presente en el port? |
|---|---|
| `fetch` | Sí — solo P1 (`PortalResolver.js:115`), P2 (`PortalClient.js:109`), rutas locales (`Router.js:57`) |
| `XMLHttpRequest` / `WebSocket` / `sendBeacon` / `EventSource` | **No** |
| `navigator.geolocation` | **No** |
| Lectura de MAC/SN reales del hardware | **No** (decisión documentada; se usan valores sintéticos) |
| SDKs de analítica (Umeng, Firebase, Adjust, etc.) | **No** |

---

## 2. Comparación con el APK de referencia (tarea 0.3)

El APK original (`com.uyumao.nns.zmd`, paquete `XupSamsung`) **sí contiene telemetría extensa**
que el port deliberadamente no heredó:

| SDK / canal del original | Endpoints (extraídos de los DEX) | ¿Heredado por el port? |
|---|---|---|
| **Umeng** (analytics chino) | `msg.umengcloud.com` (push publicitario, alias, tags), `cnlogs.umeng.com` (logs de eventos), `errnewlog(-os).umeng.com` / `errlog(-os).umeng.com` (crash logs), `audid.umeng.com` (ID de dispositivo), `utoken.umeng.com`, `ccs.umeng.com`, `sss.umeng.com`, `ulogs(-cloud).umeng.com`, `ucc.umeng.com`, `pslog.umeng.com`, `resolve.umeng.com`, `aspect-upush.umeng.com` (push), `alogus/alogsus.umeng.com` | **No** |
| **Firebase Analytics / Crashlytics** | `app-measurement.com/a`, `firebase-settings.crashlytics.com`, `pagead2.googlesyndication.com/pagead/gen_204`, `googleadservices.com/pagead/conversion` (properties de 14 libs Firebase en la raíz del APK) | **No** |
| **yumao.puata.info** | `/cc_info` (heredado como P1) y **`/anti_logs`** (presente en el DEX, **no usado por el port**) | Parcial (solo cc_info) |
| Otros | `dns.google.com/resolve` (DoH), `www.tvmagis.net/download`, `www.baidu.com`, `www.magelang.com` (atribución ANTLR) | **No** |

**Diferencia relevante:** el port elimina 100% del stack de analítica del original (Umeng,
Firebase, Crashlytics, Google Ads, anti_logs, Baidu). La superficie de publicación del port se
reduce al protocolo mínimo de licencia (P1+P2). Las fuentes de Google (P3) **ya fueron
auto-hospedadas (B1 completado)**.

---

## 3. Evaluación y recomendaciones (tarea 0.4)

| Canal | Veredicto | Recomendación |
|---|---|---|
| P1 cc_info | Necesario, documentado | Mantener. Sin cambios. |
| P2 portal (credenciales + DUID) | Necesario, documentado | Mantener. El envío del DUID real en Tizen es inherente al protocolo del producto; no hay opt-out sin romper la licencia. El owner debe ser consciente de que las credenciales viajan en claro sobre HTTPS al host que decide P1 (ver auditoría: F-abed93ff30 refutado como diseño intencional). |
| P3 Google Fonts | Innecesario, no revelado | **Resuelto (B1)** — fuentes auto-hospedadas; cero peticiones externas de fuentes. |
| P4 streams | Necesario | Mantener; limpiar stubs muertos con A5. |
| Telemetría del APK original | No heredada | Ninguna acción. Si en el futuro se quisiera analítica de uso, debe ser opt-in explícito y documentada, no heredada. |

**No se encontró ningún canal de telemetría no revelado en el código del port.** La única
acción correctiva derivada de este inventario era B1 (fuentes locales) — **ya ejecutado**.

---

## 4. Métodos del análisis (trazabilidad)

- Búsqueda de primitivas de red (`fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`,
  `EventSource`, `geolocation`, asignaciones `.src`) en `src/`, `scripts/`, `views/`,
  `index.html`, `server.cjs`, `config/`, `tests/`.
- Inventario de URLs `http(s)://` en todo el repo (código, HTML, XML, JSON).
- Verificación de recolección de identificadores: `webapis.productinfo.*`, `tizen.keymanager`,
  `localStorage`, `Math.random` (identidad web sintética).
- APK de referencia: extracción de `classes.dex`, `classes2.dex`, `classes3.dex` y de las
  properties de Firebase; volcado de cadenas (`strings -n 6`) y filtrado de dominios y
  keywords de telemetría (`umeng|firebase|analytics|crashlytics|track|telemetry`).
- Verificación cruzada con los hallazgos de la auditoría de seguridad (baseline F-*/X-*).

<sub>Análisis estático; no se ejecutó código del APK ni se contactó ningún endpoint.</sub>