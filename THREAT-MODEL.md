# Threat Model — Xuper Samsung (port Tizen)

> Documento vivo del modelo de seguridad. Criterio de aceptación B3 del
> `docs/PLAN_DE_TRABAJO.md`: superficies, invariantes y entradas
> "Wanted / Not wanted" que guían auditorías futuras.
>
> Contexto: app TV (Tizen WebApp / simulador web) zero-dependencies que
> autentica contra un portal IPTV dinámico heredado del APK original
> (`Xuper.Hydra.HDR.4KP.apk`). Protocolo documentado en
> `docs/AUTH_PROTOCOL.md`; canales de red en `docs/TELEMETRY_INVENTORY.md`;
> decisiones de hardware en `docs/DEVICE_PROTOCOL_MAPPING.md`.

---

## 1. Activos a proteger

| Activo | Dónde vive | Criticidad |
|---|---|---|
| Credenciales del usuario IPTV | Solo en memoria durante el login (nunca se persisten) | Alta |
| Tokens de sesión (`userToken`, token de terminal) | `tizen.keymanager` en TV; `localStorage` en web (fallback) | Alta |
| Identificador de dispositivo (DUID real en Tizen) | Hardware Tizen; se envía al portal por diseño del protocolo | Media (inherente al producto) |
| Integridad del widget (qué código ejecuta la TV) | Firma del autor Tizen + sideload vía Apps2Samsung | Alta |
| Disponibilidad del simulador de desarrollo | `server.cjs` (solo localhost) | Baja |

## 2. Modelo de atacante

### T1 — Portal o resolver malicioso/comprometido (amenaza principal)

El atacante controla `yumao.puata.info` (o es un MITM con CA válida en la
ruta) y decide a qué host apuntan `PORTAL_MAIN`/`PORTAL_SECOND`.

- **Capacidad:** redirigir credenciales (formulario de login), entregar
  streams/imágenes maliciosas, sesionar tokens, bloquear el servicio.
- **Límites del atacante sobre la app:** no obtiene ejecución de código en
  la TV salvo que el contenido entregado lo permita; la CSP del widget y la
  arquitectura de vistas package-local acotan la superficie.
- **Mitigaciones activas:** HTTPS obligatorio (I1), sin scripts remotos
  (I5), sin `object-src` (CSP), tokens nunca en logs (I3).
- **Riesgo aceptado:** sin certificate pinning (el APK original tampoco lo
  tenía — ver `docs/AUTH_PROTOCOL.md`). Añadir pinning en un webview Tizen
  no es trivial y rompería la paridad con el producto original; queda como
  riesgo residual documentado (§5).

### T2 — Peer de red en la LAN

Históricamente el dev server se binding a todas las interfaces, exponiendo
los ficheros del proyecto a la LAN (hallazgo de auditoría corregido).

- **Mitigaciones activas:** bind loopback-only (I4), rechazo de segmentos
  `..` con 403, tests de regresión (`tests/server.test.mjs`).
- **Riesgo residual:** el dev server sigue sirviendo ficheros sin autenticación
  a `127.0.0.1`; cualquier proceso local puede leer el proyecto. Aceptado
  (es un servidor de desarrollo).

### T3 — Autor malicioso del WGT (sideloading)

Un tercero cualquiera puede construir un WGT con más privilegios y
engañar al usuario para que lo instale vía Apps2Samsung.

- **Límites:** Tizen exige firma de autor válida; el usuario controla el
  sideload. La app **no** debe pedir más privilegios de los declarados en
  `config.xml` (invariante I8: almacenamiento prefijado; sin APIs nuevas
  sin revisar `config.xml`).

### T4 — Contenido de stream malicioso

Las URLs de video las decide el portal (T1). El reproductor usa AVPlay
nativo o `<video>`; el contenido entregado no se inyecta como HTML.

- **Mitigaciones activas:** las vistas son package-local; el contenido
  dinámico entra por `textContent` (I7); CSP sin `object-src`.

### T5 — Acceso físico al dispositivo / almacenamiento local

- **TV:** tokens en `tizen.keymanager` (almacén nativo protegido).
- **Web/simulador:** tokens en `localStorage` legible por cualquier script
  del origen. Aceptado: el simulador web es herramienta de desarrollo, no
  superficie de producción.

## 3. Superficies (entradas/salidas del código)

| Superficie | Código | Tratamiento |
|---|---|---|
| Fetch al resolver (`cc_info`, header `appkey`) | `src/api/PortalResolver.js` | HTTPS-only (I1); cache 24 h |
| Fetch al portal (`/login`, `/playinfo`) | `src/api/PortalClient.js` | HTTPS-only; timeout que cubre body; tokens en StorageManager seguro |
| `video.src` / AVPlay | `src/player/` | URLs del portal; sin inyección HTML |
| localStorage / keymanager | `src/storage/StorageManager.js` | Prefijo `xupersamsung_`; tokens solo vía `saveSecure`/`getSecure` |
| DOM de vistas | `views/*.html`, `src/ui/Router.js` | Package-local; dinámico vía `textContent` (I7) |
| Dev server | `server.cjs` | Loopback-only, contención de ruta (I4) |
| Scripts de build | `scripts/*.js` | Sin red (verificado en Lote 0); versión desde fuente única (I9) |
| CSP del widget | `index.html` | `script-src 'self'`, `object-src 'none'`, `connect-src 'self' https:` |

## 4. Invariantes (propiedades que el código debe mantener)

Cada invariante tiene un punto de imposición y, cuando existe, un test de
regresión. **Toda auditoría futura debe verificar estas invariantes primero.**

| # | Invariante | Imposición | Test |
|---|---|---|---|
| I1 | Todo tráfico a resolver/portal es HTTPS; nada plano-inseguro | `PortalClient.setBaseUrl` rechaza `http:`; CSP `connect-src ... https:` | `tests/portal-client.test.mjs` |
| I2 | No se leen MAC/SN reales del hardware; se usan valores sintéticos derivados del DUID | `src/device/DeviceManager.js` (decisión documentada) | — |
| I3 | Credenciales nunca se persisten; tokens nunca se loguean en claro | `AuthManager` (reglas de cabecera del módulo) | `tests/auth.test.mjs` |
| I4 | El dev server solo escucha en loopback y rechaza traversal (403) | `server.cjs` | `tests/server.test.mjs` |
| I5 | Cero scripts/estilos/fuentes remotos: CSP + fuentes auto-hospedadas | `index.html` (CSP), `css/fonts.css`, `assets/fonts/` | grep de auditoría; `tests/build.test.mjs` (contenido del build) |
| I6 | Ningún SDK de analítica/telemetría; todo canal de red está inventariado | `docs/TELEMETRY_INVENTORY.md` (Lote 0) | grep de `umeng\|firebase\|analytics` = 0 |
| I7 | Contenido dinámico al DOM solo vía `textContent`/DOM API, nunca `innerHTML` con datos externos | `Router.renderNavigationError` y patrón general | — |
| I8 | El widget no excede los privilegios declarados en `config.xml`; almacenamiento prefijado | `config.xml`, `StorageManager` (prefijo) | — |
| I9 | La versión tiene fuente única de verdad (`config/app.config.js`) | `scripts/read-version.cjs`, `build-tizen.js` | `tests/build.test.mjs` |

## 5. Riesgos residuales aceptados

1. **Resolver como único ancla de confianza:** quien controla
   `yumao.puata.info` decide el host del portal. Mitigado solo por HTTPS +
   CA del sistema. Paridad con el APK original (sin pinning).
2. **Credenciales del usuario viajan al host que decide el resolver.**
   Inherente al protocolo del producto (hallazgo de auditoría F-abed93ff30
   refutado como diseño intencional del protocolo heredado).
3. **Tokens en `localStorage` en el simulador web.** Aceptado: superficie de
   desarrollo, no de producción (hallazgo F-a71f501251 classificado
   not-security).
4. **DUID real viaja al portal en Tizen.** Inherente a la licencia del
   producto; sin opt-out posible sin romper el protocolo (ver inventario).
5. **Dev server sin autenticación en loopback.** Aceptado (T2).

## 6. Wanted / Not wanted

| Wanted | Not wanted |
|---|---|
| HTTPS a resolver y portal, sin excepciones | Endpoints HTTP en claro o nuevos esquemas `http:` |
| Tokens en storage seguro (`saveSecure`), logs enmascarados | Tokens o contraseñas en `console.*`, DOM o mensajes de error |
| Fuentes auto-hospedadas (`css/fonts.css`) | Referencias a CDN externos (fonts, scripts, iframes) |
| Dev server loopback-only con contención de ruta | Bind `0.0.0.0`, CORS wildcard, serving fuera de ROOT |
| MAC/SN sintéticos; solo DUID del hardware | Lectura de identificadores reales adicionales |
| Canales de red nuevos: inventariados y documentados antes de merge | Telemetría/analytics silenciosos o no inventariados |
| Contenido dinámico vía `textContent` | `innerHTML` con datos de red/servidor |
| Privilegios mínimos en `config.xml` | Ampliar privilegios sin revisar este documento |

## 7. Cómo usar este documento en auditorías futuras

1. Verificar las invariantes I1–I9 en el diff/cambio propuesto (sección 4).
2. Si el cambio añade una superficie de red o almacenamiento: actualizar
   §3 y el inventario (`docs/TELEMETRY_INVENTORY.md`) **en el mismo cambio**.
3. Si el cambio rompe un invariante: actualizar aquí la entrada
   "Wanted / Not wanted" con la decisión y su justificación, o revertir.
4. Baseline de auditoría: hallazgos F-*/X-* de la sesión de diciembre 2026
   (path traversal corregido; allow-list portal y tokens-web refutados como
   diseño intencional) — ver `docs/PLAN_DE_TRABAJO.md`.

<sub>Última actualización: diciembre 2026 (Lote B, tarea B3).</sub>
