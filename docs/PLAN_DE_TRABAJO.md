# Plan de Trabajo — Mejoras del Proyecto Xuper Samsung

> Documento de planificación generado tras la auditoría de seguridad (dic 2026) y el
> análisis de mejoras posterior. Sirve como backlog accionable: cada tarea tiene
> criterio de aceptación y esfuerzo estimado (XS < 0.5 h, S ≈ 1 h, M ≈ 2-4 h).

## Contexto

- Auditoría de seguridad completada con el workflow *unit review* (4 unidades, 34 archivos):
  - **2 hallazgos confirmados (medium)** — path traversal en el servidor de desarrollo
    (`server.cjs` / duplicado `server.js`): **corregidos** (contención de ruta, bind loopback,
    test de regresión `tests/server.test.mjs`).
  - **2 hallazgos refutados/no-security** — allow-list de host del portal (diseño intencional
    del protocolo heredado) y tokens en localStorage (sin efecto de seguridad demostrable).
- Bugs funcionales corregidos durante la auditoría:
  - `scripts/build-tizen.js` no copiaba la carpeta `config/` al `.buildResult`.
  - Los 7 scripts de `scripts/` eran incompatibles con `"type": "module"` del root
    (arreglado con `scripts/package.json` scoped a CommonJS).
  - Nuevo mecanismo `BUILD_PROFILE=prod|dev` para elegir el perfil en tiempo de build.

---

## 🎯 Tarea Principal (Lote 0) — Análisis de telemetría y publicación/extracción de datos del sistema

**Objetivo:** analizar la totalidad del código para detectar toda implementación de telemetría
que recoja información del sistema y la publique/suba a un servidor externo, y determinar si
cada punto de transmisión es conocido, documentado y necesario. Es la tarea principal del plan:
sus resultados pueden reordenar o ampliar los lotes siguientes.

- [x] **0.1 Inventario de llamadas de red** — rastrear en todo el repo (`src/`, `scripts/`,
      `views/`, `index.html`, `server.cjs`, `config/`) todos los puntos de salida:
      `fetch`, `XMLHttpRequest`, `WebSocket`, `navigator.sendBeacon`, `<img>`/`<link>` con URL
      remota, y cargas CSS/JS externas.
      - Conocidos hasta ahora: `https://yumao.puata.info/cc_info` (resolución de portal,
        `PortalResolver.js`), `PORTAL_MAIN` dinámico (login, `PortalClient.js`), Google Fonts
        (`index.html`, ver B1). Verificar que no exista ninguno más.
      - Criterio de aceptación: lista exhaustiva endpoint → archivo:línea → propósito → datos que envía.

- [x] **0.2 Inventario de recolección de información del sistema** — mapear cada dato que el
      app recoge del dispositivo y a dónde va:
      - DUID real (`webapis.productinfo.getDuid()`), modelo, firmware (`DeviceManager.js`).
      - MAC y número de serie **sintéticos** derivados del DUID (decisión de privacidad ya
        documentada en `docs/DEVICE_PROTOCOL_MAPPING.md`; verificar que se cumpla).
      - Credenciales de usuario y tokens (`AuthManager.js`, `StorageManager.js`).
      - Dirección IP, identificadores del navegador/simulador, cualquier otro dato del entorno.
      - Criterio de aceptación: tabla dato → origen → destino (endpoint) → si viaja o no,
        y si está documentada la decisión.

- [x] **0.3 Comparación con el APK de referencia** — el APK original
      (`Xuper.Hydra.HDR.4KP.apk`, 35 MB, en la raíz del repo) puede contener telemetría adicional
      (SDKs de analítica, reporte de uso, identificadores adicionales). `docs/AUTH_PROTOCOL.md` ya
      documentó parte de su protocolo de red.
      - Criterio de aceptación: determinación de si el port hereda, elimina o ignora algún canal
        de telemetría del original; documentar cualquier diferencia relevante.

- [x] **0.4 Evaluación de cada punto de transmisión** — para cada hallazgo de 0.1–0.3 responder:
      ¿está revelado al usuario? ¿es necesario para la funcionalidad del producto? ¿hay
      consentimiento/aviso? ¿se puede desactivar por configuración?
      - Criterio de aceptación: veredicto por punto (necesario / dudoso / innecesario) con
        recomendación (mantener, documentar, eliminar, o añadir toggle de opt-out).

- [x] **0.5 Entregable: `docs/TELEMETRY_INVENTORY.md`** — consolidar 0.1–0.4 en un documento
      de inventario: cada canal de telemetría con su ruta completa (recolección → transporte →
      destino), su estado de documentación y su veredicto.
      - Criterio de aceptación: el documento cubre el 100% de las llamadas de red del repo;
      cualquier canal no revelado o innecesario queda registrado como hallazgo con plan de
      corrección (que puede dar lugar a nuevas tareas en los lotes siguientes).

---

## Lote A — Bugs y robustez de código (quick wins)

Cambios pequeños, de bajo riesgo, todos acompañados de test de regresión.

- [x] **A1. Corregir `AppState.subscribe()`** (`src/ui/AppState.js:74-79`)
  - El unsubscribe escribe la lista filtrada en `this.state[key]` en vez de
    `this.listeners`. Hoy está latente (ningún llamador), pero corrompería el estado
    en cuanto alguien use `subscribe`.
  - Criterio de aceptación: test nuevo (`tests/app-state.test.mjs`) que suscribe,
    se desuscribe y verifica que el callback deja de recibirse y que `AppState.get()`
    conserva el valor correcto.

- [x] **A2. Timeout de lectura del body en `PortalClient._request`** (`src/api/PortalClient.js:85,115`)
  - El `AbortController` se limpia al llegar las cabeceras; un servidor que envía headers
    y luego se queda colgado deja `response.json()` pendiente indefinidamente.
  - Criterio de aceptación: timeout adicional sobre la lectura del body; test con un
    servidor local que envía headers y no cierra el body.

- [x] **A3. Versión en fuente única de verdad**
  - Hoy la versión vive en 5+ sitios: `package.json` (0.2.0), `config.xml` (0.2.0),
    `config/app.config.js` (0.1.0), `WGT_FILENAME`/`buildInfo` en `build-tizen.js` (0.1.0)
    y el fallback `'0.2.0'` de `DeviceManager.getTerminalAuthParams`.
  - Criterio de aceptación: una sola fuente (p. ej. `package.json` o `config/app.config.js`);
    `build-tizen.js` inyecta la versión en la copia de `.buildResult` (mismo mecanismo que
    `BUILD_PROFILE`) y `validate-wgt.js` deja de hardcodear el nombre del WGT.

- [x] **A4. Eliminar el no-op `password = null`** (`src/auth/AuthManager.js:129,148`)
  - En JS las strings se pasan por valor: asignar `null` a la variable local no descarta
    nada. El código documenta una protección que no ocurre.
  - Criterio de aceptación: o se elimina el código engañoso con un comentario honesto,
    o se cumple de verdad (limpiar el campo DOM de contraseña tras el login en `Router.js`).

- [x] **A5. Marcar o eliminar stubs muertos de `PortalClient`** (`src/api/PortalClient.js:224-288`)
  - `getHome`, `getLiveData`, `startPlayLive`, `getColumnContents`, `startPlayVOD`,
    `getProgram`, `heartbeat` no tienen ningún llamador en el repo.
  - Criterio de aceptación: bloque claramente etiquetado "Phase 2 — sin cablear" o
    eliminados hasta su implementación.

- [x] **A6. Fallback de error del Router sin `innerHTML`** (`src/ui/Router.js:83-89`)
  - Hoy es seguro (rutas locales, verificado en auditoría), pero es frágil ante cambios
    futuros. Construir el nodo de error con `textContent`/API de DOM elimina la clase
    de riesgo de XSS por diseño.
  - Criterio de aceptación: el banner de error se renderiza sin `innerHTML` y los tests
    existentes de navegación siguen pasando.

**Verificación del lote A:** `node tests/auth.test.mjs && node tests/portal.test.mjs && node tests/server.test.mjs` + tests nuevos del lote.

---

## Lote B — Endurecimiento de seguridad

- [x] **B1. Fuentes auto-hospedadas** (`index.html:8-10`)
  - Hoy se cargan de Google Fonts: punto de fallo en TVs con red restringida y fuga de
    privacidad. Copiar `Outfit` a `assets/fonts/` y enlazar localmente.
  - Criterio de aceptación: la app renderiza correctamente sin acceso a internet
    (probable en el simulador web con red bloqueada).

- [x] **B2. Content-Security-Policy en el widget** (`index.html`)
  - Añadir `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; ...">`
    ajustado a los recursos reales (fuentes locales, sin scripts remotos).
  - Criterio de aceptación: la app funciona íntegra en navegador y en widget Tizen con la
    CSP activa; cualquier recurso externo queda bloqueado por diseño.

- [x] **B3. Threat model (`THREAT-MODEL.md`)**
  - Fijar por escrito el modelo de atacante (servidor portal/resolver malicioso, peer de
    red en la LAN, operador del widget) y las propiedades que el código debe mantener.
  - Criterio de aceptación: documento en la raíz con superficies, invariantes y entradas
    "Wanted / Not wanted", usado como guía por futuras auditorías.

- [x] **B4. CI con tests + auditoría**
  - Pipeline (GitHub Actions o GitLab CI) que ejecute los tests y la auditoría de seguridad
    conservando el baseline entre ejecutions (los examples del skill security-audit sirven
    de plantilla).
  - Criterio de aceptación: PR que introduzca un fallo de seguridad o un test roto falle en CI.

---

## Lote C — Proceso y calidad

- [x] **C1. Tests del núcleo UI**
  - `FocusManager` (geometría de foco: lógica pura, muy testeable), `Router` (navegación,
    caché de vistas, cleanup de listeners), `StorageManager` (fallback web/keymanager).
  - Criterio de aceptación: cobertura de los caminos felices y de al menos un caso borde
    por módulo, con el mismo estilo de los tests existentes (assert + runner propio).

- [x] **C2. Docs con rutas Windows rotas**
  - README y docs contenían enlaces absolutos `file:///d:/Github/...` inválidos en
    otros sistemas. Convertidos a rutas relativas del repo (README, DEVELOPMENT,
    TIZEN_SETUP).
  - Criterio de aceptación: ningún enlace `file:///` absoluto en el repo. ✅ (0 ocurrencias).

- [x] **C3. APK de referencia fuera del árbol de trabajo**
  - `Xuper.Hydra.HDR.4KP.apk` (35 MB) hincha clones. Mover a almacenamiento externo o
    git-lfs cuando exista control de versiones recuperado.
  - Criterio de aceptación: el repo de trabajo no incluye el binario; `docs/AUTH_PROTOCOL.md`
    documenta dónde vive.

- [x] **C4. Convenciones de formato**
  - `.editorconfig` + reglas mínimas (el proyecto es zero-dependencies; evitar la
    introducción de ESLint/Prettier salvo decisión explícita).
  - Criterio de aceptación: editorconfig presente y aplicado a los archivos existentes.

---

## Lote D — Roadmap de producto (depende del portal real)

- [~] **D1. Integración real del portal (Phase 2)** — protocolo wire validado
  contra el servicio vivo (D1, dic 2026): login REAL exitoso desde el app en el
  AVD con credenciales reales; cripto 3DES/AES/MD5 porteadas a JS puro con
  tests KAT (`src/crypto/`, `tests/crypto.test.mjs`); endpoints
  `/api/portalCore/...` + headers `apk`/`apkVer`/`spkgVer` en
  `PortalClient._wireRequest`; password transformada
  (`md5hex(pwd+salt)+AES_b64`); resolvers corregidos (cc_info = telemetría
  CCG, NO resolver de portales). Pendiente: un cliente crudo del port aún no
  obtiene sesión porque el portal **gatea por attestation** (cadena
  portalCode/sn/drmId/authCode que solo reproduce el app); documentado en
  `docs/AUTH_PROTOCOL.md` sección D1.
  - ✅ **Desbloqueado (parcial):** credenciales del usuario disponibles y
    validadas en vivo (2 logins exitosos). El gate de attestation de clientes
    crudos es el siguiente bloqueador de Phase 2 completa.
- [ ] **D2. DRM en `AvplayManager`** — Widevine/PlayReady vía AVPlay en hardware real.
  - ⏸ **Bloqueado por:** hardware Tizen real (el simulador web no expone AVPlay
    ni DRM). Preparado: nada posible sin dispositivo.
- [~] **D3. Revocación de sesión en logout** — el portal SÍ expone
    `/api/portalCore/v5/loginOut` (verificado por reversión del APK y smoke
    test del port). `AuthManager.logout()` ahora hace best-effort remoto +
    purge local (testeado: el purge local procede aunque el remoto falle).
    Pendiente: confirmar en vivo contra el portal real que la revocación surte
    efecto (requiere sesión activa).

---

## Orden sugerido

1. **🎯 Lote 0 — Análisis de telemetría (TAREA PRINCIPAL)**: ✅ completado —
   `docs/TELEMETRY_INVENTORY.md`. El port no tiene telemetría oculta y no heredó
   el stack Umeng/Firebase/Ads del APK original.
2. **Lote A completo** (quick wins verificables): ✅ completado (A1–A6).
3. **B1 + B2** (fuentes locales + CSP): ✅ completado — canal P3 eliminado.
4. **B3 + B4** (threat model + CI): ✅ completado — `THREAT-MODEL.md` + GitHub Actions.
5. **C1 + C2 + C4**: ✅ completados.
6. **C3**: ✅ completado — APK en `../xupertv-external/` (fuera del árbol).
7. **Lote D**: ⏸ en espera de dependencias externas (credenciales de portal,
   hardware Tizen). Ver bloqueadores en cada tarea D.

## Notas de verificación

- Tests: `npm test` (ejecuta las 10 suites: auth, crypto, portal, server,
  appstate, client, build, focus, router, storage). Individuales:
  `npm run test:auth`, `test:crypto`, `test:portal`, `test:server`,
  `test:appstate`, `test:client`, `test:build`, `test:focus`, `test:router`,
  `test:storage`.
- Build: `npm run build:tizen` (opcionalmente `BUILD_PROFILE=prod`).
- Compuertas de seguridad: `npm run check:security` (grep de invariantes del
  threat-model). Se ejecutan automáticamente en CI.
- CI: `.github/workflows/ci.yml` — matriz Node 22/24 (`npm test`) + job de
  compuertas de seguridad en cada push/PR a `main`.
- Baseline de la auditoría: versionado en `docs/audit/` (baseline, findings y
  FINAL-REPORT de diciembre 2026). La próxima auditoría debe conservar estos
  ficheros y añadir los nuevos con sufijo de fecha (ver `docs/audit/README.md`).
### Gate de attestation (estado dic 2026)

Investigado vía Frida 17 (hook de `fc.b` OK tras resolver el breaking change del bridge
Java). drmId descartado como gate (emulador sin HAL Widevine, app loguea con drmId="").
Gate estructural para cliente crudo: terminalAuth pasa, snToken/active exigen vínculo de
portal, login accountType 0/1/2 -> 500. Bloqueador externo, junto a D2 (DRM/hardware) y
D3 (revocación). Ver docs/AUTH_PROTOCOL.md §"Gate de attestation".

### Empaquetado Tizen (dic 2026)

`npm run build:tizen` produce siempre `XuperSamsung-<ver>.wgt`: vía CLI `tizen` si está
disponible, o mediante el empaquetador ZIP (store) integrado en `scripts/build-tizen.js`
si no (cero dependencias). `npm run validate:wgt` valida la estructura (config.xml,
index.html, src/, css/, assets/, sin secretos). El `.wgt` queda sin firmar; la firma para
TV física requiere Tizen Studio + certificado de autor (D2/hardware).
