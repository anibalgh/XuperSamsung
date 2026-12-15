# Estado de sesión / checkpoint (continuar aquí)

Fecha: 2026-12-14/15. Rama `main`. `origin` = anibalgh/XuperSamsung, `upstream` = DrEditxon/XuperSamsung.

## Objetivo general
Auditar y estabilizar **XuperSamsung** (port de app Android TV/IPTV → Samsung Tizen) por lotes
(0 telemetría, A bugs, B hardening, C proceso, D roadmap). Lote D1 cerrado; actualmente en **D2:
despliegue en TV física Samsung**.

## Cerrado en esta sesión
- **Lote D1** (previo): wire del portal en JS puro + validación en vivo (`f10aa62`).
- **Gate de attestation documentado como estructural** (`d8c9e9a`):
  - `drmId` **refutado** como gate: el AVD no tiene HAL Widevine (`UnsupportedSchemeException`),
    el app manda `drmId=""` y aun así loguea → el servidor no gatea por drmId en ese path.
  - **Frida 17** `Java is undefined` resuelto: no es anti-tamper/SELinux; el bridge Java se
    desacopló del runtime en v17. El CLI de frida-tools lo empaqueta → el hook de `fc.b` engancha.
  - Forma del gate: login crudo at 0/1/2→500; 3/5/6→usuario no existe; 4→params. `terminalAuth`
    pasa; `snToken`/`active` exigen vínculo de portal. Estructural para cliente crudo.
- **Empaquetado Tizen operativo** (`8e69174`): `build-tizen.js` produce siempre el `.wgt`
  (fallback ZIP store puro en Node cuando no hay CLI `tizen`); test de regresión; `validate:wgt` PASS.
- **Doc despliegue Linux/sdb** (`b15c751`).
- **[en este commit]** `TIZEN_PUBLIC_ONLY=1` en `build-tizen.js` (filtra privilegios a nivel public).

## EN PROGRESO — continuar aquí (D2: TV física)
Canal con el TV ya abierto y verificado:
- **TV**: `192.168.0.205`, modelo `QN43QN90BAPXPA`, Developer Mode ON apuntando a `192.168.0.250`.
- **sdb en el host**: extraído a `/tmp/opencode/tz/sdb` (conectado; `sdb install <wgt>` disponible).
  `/tmp` puede no persistir → re-extraer del contenedor si falta (comando abajo).
- **Contenedor tooling**: `ghcr.io/georift/install-jellyfin-tizen:latest` trae
  `/tizen-studio/tools/sdb` y `/tizen-studio/tools/ide/bin/tizen`, con perfil `dev`
  (`profiles.xml`) que incluye el cert genérico `tizen-distributor-signer.p12`.
- **Restricción del TV**: acepta el cert genérico de desarrollo (sin cuenta Samsung/DUID) **solo si
  el `.wgt` pide privilegios de nivel public** → usar `TIZEN_PUBLIC_ONLY=1` (deja solo `internet`).
- Build public-only ya verificado: `.buildResult/config.xml` solo tiene `.../privilege/internet`.

### Pasos exactos para retomar
1. (si falta) re-extraer sdb:
   `podman run --rm -v /tmp/opencode/tz:/out:Z --entrypoint /bin/sh ghcr.io/georift/install-jellyfin-tizen:latest -c 'cp /tizen-studio/tools/sdb /out/sdb && chmod 755 /out/sdb'`
2. Build public-only: `TIZEN_PUBLIC_ONLY=1 npm run build:tizen`
3. Firmar con el tizen del contenedor (perfil `dev`):
   `podman run --rm -v "$PWD":/work --entrypoint /bin/sh ghcr.io/georift/install-jellyfin-tizen:latest -c '/tizen-studio/tools/ide/bin/tizen package -t wgt -s dev -- /work/.buildResult'`
   (luego mover el `.wgt` firmado a la raíz; verificar nombre con `ls .buildResult/*.wgt`)
4. Conectar e instalar:
   `/tmp/opencode/tz/sdb connect 192.168.0.205 && /tmp/opencode/tz/sdb devices`
   `/tmp/opencode/tz/sdb install XuperSamsung-0.2.0.wgt`
5. Verificar arranque en el TV (D2 validación en hardware real).

## Tareas pendientes
1. Firmar el `.wgt` public-only e instalarlo en la TV física (D2) y validar arranque/función.
2. Correcciones del port derivadas de D1+: `accountType` placeholder `'1'` → real `'2'`; campos
   attestation (sn/portalCode) en el body de login.
3. D2: DRM Widevine/PlayReady en hardware real (`drmId` hardware-bound). D3: revocación remota de logout.
4. Rotar la contraseña de la cuenta de prueba (`alberthgh@hotmail.com`) tras las probes en vivo.
5. Mantener gates: `npm run check:security` + suite completa verdes antes de cada commit.

## Contexto ambiental / recordatorios
- Credenciales reales: **solo runtime, nunca al repo** (verificado con git grep en historial: 0 coincidencias).
- AVD `xupertv` con sesión real del app; MITM/proxy limpiados.
- Decompilado jadx en `/tmp/opencode/jadx-out` (puede no persistir entre sesiones).
- SP del app descifrado (3DES, keyString UUID); valores de attestation reales extraídos
  (`portal_code=masnew`, `account_type=2`, SN, MAC emulador) — no hardcodear en el repo.