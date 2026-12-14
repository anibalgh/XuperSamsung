# Authentication Protocol - Xuper Samsung Discovery

Este documento describe las especificaciones técnicas del protocolo de red y autenticación de la aplicación original portadora, obtenidas mediante auditoría binaria y extracción de la tabla de cadenas de los archivos DEX (`classes.dex`, `classes2.dex`, `classes3.dex`) del APK de referencia.

> **APK de referencia (tarea C3):** `Xuper.Hydra.HDR.4KP.apk` (35 MB) vive **fuera del
> árbol de trabajo** para no hinchar los clones, en
> `../xupertv-external/Xuper.Hydra.HDR.4KP.apk` (respecto a la raíz del repo).
> El patrón `*.apk` está en `.gitignore`; el binario sigue existiendo en el historial
> git (commits `1273bff` y anteriores). `scripts/inspect-apk-zip.js` lo resuelve vía
> `$APK_PATH` → directorio externo → raíz del repo.

---

## Backend

### Base URL
- **Dinámica / Despachada**: La aplicación **no** utiliza un único dominio base estático. Los hosts del portal se resuelven por dos vías:
  1. **Dispatch por push Umeng (accs)**: el servidor entrega los dominios reales en tiempo de ejecución, que se cachean en `SharedPreferences "DomainCache"` (claves `portal_main`, `portal_backup`, …). Esta es la vía primaria en producción.
  2. **Fallback a string resources 3DES**: empaquetadas en el APK, cifradas con 3DES-ECB (ver sección *Body Encryption*). Se descifran con la llave literal `*&@!6d5d-c483-4720-bb29-785b8f321c^%`.
- **⚠️ Corrección (D1)**: `https://yumao.puata.info/cc_info` **NO es un resolvedor de portales**. Es el colector de telemetría CCG (wifi/BS/LBS) del SDK `com.uyumao`; la app **descarta** su respuesta (`com.uyumao/d.java` + `k.java`). Ver `docs/TELEMETRY_INVENTORY.md`.
- **Hosts de portal descifrados de los string resources (D1, verificado vivo)**:
  - `portal_main` → `fuxok.nguvmqhpk.com`
  - `portal_backup` → `mptec.dhkrxuzcy.com`
  - `epg_main` → `vgwbm.uwfyobivh.com` · `epg_backup` → `rokbd.ysrkwctjg.com`
  - `ad_main` → `yvhcn.hxjebagrv.com` · `bigbee_main` → `eskna.ucpjdhivl.com` · `bigbee_backup` → `ernsm.prxmnvhcy.com`
  - `notice_main` → `zxiws.tcgwhnvym.com` · `scan_qr_login` → `dfcsq.divqohamz.com` · `upgrade_main` → `jetsb.hgwtqrpmo.com`
  - Todos resuelven vía Cloudflare. `portal_main`/`portal_backup`/`scan_qr_login` comparten backend de portal.

### Evidence
- `ib/d.java` (enum portal_main/portal_backup/epg_main…), `ib/c.c()` (DomainCache → fallback resources 3DES), `ib/b.java` (UMDomainHandler: push → DomainCache), `fc/b.java` (3DES-ECB), `dc/a.java`+`ec/c.java` (Base64 custom), `fc/a.java` (hex codec).
- Llaves 3DES: `*&@!6d5d-c483-4720-bb29-785b8f321c^%` (literal de resources) y metadata `PORTAL_KEY` del manifest (112 hex → clave de sesión).
- Telemetría cc_info: `com.uyumao/k.java` (XOR position-dependent + gzip), `com.uyumao/d.java` (payload CCG).

---

## Login

### Method
- `POST`

### Endpoint
- **Real (D1, verificado vivo)**: `/api/portalCore/v8/login` (relativo al host del portal, p.ej. `https://fuxok.nguvmqhpk.com`).
- Flujo completo de la app: `snToken` (registro dispositivo) → `login` (auth usuario) → `active` (activación). Endpoints reales bajo `/api/portalCore/`:
  - `/v3/snToken` — registro de dispositivo (SnTokenBean → SnTokenResult). **Confirmado vivo: `returnCode:"0"`**.
  - `/v8/login` — login de usuario (LoginBean → LoginResult).
  - `/v8/active` — activación (→ ActiveResult).
  - `/v14/getSlbInfo`, `/v15/getSlbInfo` — SLB/streaming.
  - `/v5/loginOut` — logout remoto (¡existe! corrige la sección Logout más abajo).

### accountType (semántica confirmada vivo, D1)
El servidor trata cada `accountType` de forma distinta:
- `"3"`, `"5"`, `"6"` → **lookup de usuario** (devuelven `aaa100003 用户不存在` si no existe).
- `"7"` → login QR (`aaa100093 qrAuthCodeToken已失效`).
- `"4"` → `请求参数异常` (param exception).
- `"0"`,`"1"`,`"2"`,`"8"`,`"9"` → `500 系统内部错误`.
- La app gestiona los tipos `"1"`,`"2"`,`"3"` (lógica de sesión en `cc/m0.java`).

### Body Encryption (D1 — confirmado contra el servidor real)
- **Formato wire del body**: `hex(Base64( 3DES-ECB/PKCS5Padding( JSON_UTF8 ) ))`.
  - `fc/b.java b()` cifra; `dc/b.java` (Base64 encoder) → `fc/a.c()` (hex por char).
  - `fc/b.java a()` descifra (hex → Base64 → 3DES-ECB).
- **Clave 3DES**: `DESedeKeySpec(e(llave_string))` donde `e()` = Base64-decode custom (`dc/a.java`) y `DESedeKeySpec` toma los **primeros 24 bytes**.
- **Clave de sesión `S`**: se deriva del metadata `PORTAL_KEY` del manifest (`k2/b.java g()` → `jb/b/a` → `fc/b/a`). `PORTAL_KEY` (112 hex) → hex-decode → Base64 → 40 bytes → 3DES-descifrar (clave = `e(k1)[:24]`, `k1 = "*&@!6d5d-c483-4720-bb29-785b8f321c^%"`) → **`S = 568e194f-d170-4369-96e8-4a457f641880`** (UUID).
- **Clave del body**: `e(S)[:24]` = `e7af1ed7de1ffddd7bd3fe37ebdffde9ef3fe1ae39edfeb8…`.
- **Verificación D1**: con la clave correcta el servidor responde error de negocio (`请求参数异常`/`用户不存在`); con clave incorrecta o plaintext responde `portal200001 版本已停止使用` (falla el parseo). Esto confirma que **el servidor descifra con S**.

### Headers (D1 — interceptor `zb/a.java`)
- `Content-Type: application/json;charset=utf-8`
- `apk: com.android.msandroid` (literal fijo, `j7/a.java i()`)
- `apkVer: 43404` (literal)
- `spkgVer: <k2.b.k()>` (build-time + SDK + release + language)
- `userId`, `userIdentity` (solo para la path `dcs/getAddr`, post-login).

### Evidence
- Interfaz Retrofit real `sb/b.java` (rutas `{agreement}://{ip}/api/portalCore/...`).
- `bc/f.java k0()` construye `LoginBean(accountType, userName, password, type, macAddr, areaCode, verificationCode, verificationToken, matadata, signdata, userToken, channel)`.
- Interceptor de cifrado `zb/c.java` + `wb/c.java` (converter de respuesta con campo `data` cifrado).
- Probes D1 contra `fuxok.nguvmqhpk.com` (matriz clave correcta/incorrecta/plaintext).

---

## Headers
- **Headers reales del portal (D1, interceptor `zb/a.java`)**: `Content-Type: application/json;charset=utf-8`, `apk: com.android.msandroid`, `apkVer: 43404`, `spkgVer: <k2.b.k()>`. El `userToken` **no** viaja en `Authorization` sino dentro del body cifrado (`LoginBean.userToken`).
- Las cadenas `Authorization`/`Bearer` existen en el DEX pero no se observó su uso en las rutas del portal (posible residuo de otro servicio/SDK).

### Evidence
- `zb/a.java intercept()` (addHeader apk/apkVer/spkgVer).
- Cadenas `Authorization`, `Bearer`, `authToken=`, `deviceToken:`, `main_slb_token=`, `refreshToken=`, `userToken=` en `classes.dex`.

---

## Request

### Estructura de Autorización de Terminal (Sanitizada)
Realizado antes de la autenticación de usuario para validar el hardware y la licencia:
```json
{
  "authVersion": "<VERSION>",
  "deviceId": "<DEVICE_ID>",
  "mac": "<MAC_ADDRESS>",
  "sn": "<SERIAL_NUMBER>",
  "platform": "<PLATFORM>",
  "appVersion": "<APP_VERSION>"
}
```

### Estructura de Login de Usuario (REAL — D1)
`LoginBean` (12 campos, serializado a JSON y **cifrado** — ver *Body Encryption*). El interceptor `zb/c.java` añade además los *base params* del dispositivo:
```json
{
  "accountType": "3",
  "userName": "<USER_NAME>",
  "password": "<PASSWORD_EN_CLEARTEXT>",
  "type": "1",
  "macAddr": "<MAC colon-lowercase>",
  "areaCode": "",
  "verificationCode": "",
  "verificationToken": "",
  "matadata": "",
  "signdata": "",
  "userToken": "",
  "channel": "default",
  "loginType": "1",
  "appLanguage": "es",
  "apkVersion": "4.34.4",
  "sysVersion": "<build>_SDK_RELEASE_lang",
  "appId": "com.android.msandroid",
  "hardwareInfo": "<Build.HARDWARE>",
  "model": "<Build.MODEL>",
  "product": "<Build.PRODUCT>",
  "cpu": "<Build.CPU_ABI>",
  "B29": "",
  "reserve1": "",
  "portalCode": "",
  "deviceToken": "",
  "sn": "",
  "drmId": "",
  "sdkVer": 28
}
```
> **Nota**: `password` viaja **en claro** dentro del JSON cifrado (no hay hash adicional). ~~Esta nota queda CORREGIDA por la sección D1~~: el app transforma la password (`md5hex(pwd+salt)+AES_b64(pwd)`, ver sección D1) antes de serializarla. `matadata`/`signdata` están vacíos por defecto (solo se rellenan en `UniTV U20`).

### Evidence
- `com/request/bean/LoginBean.java` (12 campos) y `bc/f.java k0()` (construcción + base params).
- Base params: `zb/b.java a()` (loginType, appLanguage, apkVersion, sysVersion, appId, hardwareInfo, model, product, cpu, B29, reserve1, portalCode, deviceToken, sn, drmId, sdkVer).
- Probes D1 contra el servidor real (accountType 0-9).

---

## Response

### Estructura de Autorización de Terminal (Sanitizada)
```json
{
  "returnCode": "<RETURN_CODE>",
  "token": "<TOKEN>",
  "snToken": "<SN_TOKEN>"
}
```

### Estructura de Login de Usuario (REAL — D1)
Envelope de negocio devuelto por todos los endpoints del portal:
```json
{
  "returnCode": "0",
  "errorMessage": "成功",
  "data": "<hex(Base64(3DES(JSON))>)  // cifrado, ver Body Encryption"
}
```
- `returnCode: "0"` = éxito. Códigos de error observados (D1, vivo): `1` = 请求参数异常, `500` = 系统内部错误, `aaa100003` = 用户不存在, `portal200001` = 版本已停止使用, `aaa100093` = qrAuthCodeToken已失效.
- El campo `data` (cuando presente) va **cifrado**: `hex(Base64(3DES-ECB/PKCS5(JSON)))` con la misma clave del body. El converter `wb/c.java` lo descifra y re-inyecta antes de parsear.
- `LoginResultData` contiene: `accountType, activeTime, appModel, areaCode, areaFlag, authInfoList, availableTime, bindMail, bindMobile, cacheTime, userId, userToken, userInfo, …`.

### Evidence
- `com/request/result/LoginResult.java`, `LoginResultData.java`, `BaseResult.java`.
- Converter de respuesta `wb/c.java` (descifrado del campo `data`).
- Probes D1 (snToken → `returnCode:"0"` + `data` descifrado = `{"snToken":"<uuid>","isNew":"0"}`).

---

## Authentication Mechanism
- **JWT / Bearer Token**: El portal utiliza un esquema de tokens firmado por el servidor (`userToken`) inyectado en las cabeceras de autorización de red. El estado de la suscripción y membresía del usuario se valida mediante las propiedades de trial y días activos (`remainingDays`, `preAuthDays`, `freeAuthDays`).

### Evidence
- Cadenas `userToken`, `remainingDays`, `preAuthDays`, `freeAuthDays`, `hasFreeAuth` presentes en `classes.dex`.

---

## Session Validation
- **Implícita**: No se detectó un endpoint explícito como `/session/validate` en las rutas del servidor. La aplicación valida la sesión de forma pasiva enviando el token en las peticiones del portal (ej. `/epg/v2/live/app` o `/playinfo`). Si el servidor retorna `401 Unauthorized`, la sesión se marca localmente como expirada y se redirige al usuario a la vista de login.

### Evidence
- Ausencia de rutas `/session/...` o `/validate` en los endpoints de red. Presencia de métodos de sincronización de caché local como `setGetAuthInfoFromCache` en `classes.dex`.

---

## Logout
- **Remoto (corregido D1)**: existe el endpoint `/api/portalCore/v5/loginOut` (interfaz `sb/b.java`, método `f` → `LoginResult`). La app también destruye credenciales/tokens locales. El data class de control es `LogoutBean(userId=`.
- **⚠️ Corrección**: versiones anteriores de este doc afirmaban que el logout era solo local; el endpoint remoto `/v5/loginOut` sí está presente en la interfaz Retrofit.

### Evidence
- `sb/b.java:282` `@o("{agreement}://{ip}/api/portalCore/v5/loginOut") Observable<LoginResult> f(...)`.
- `com/request/bean/LogoutBean.java` (`userId=`).

---

## Device Identification
- **Identificadores Físicos**: Para la autorización de terminal, la aplicación requiere de forma estricta:
  - `deviceId` (DUID único generado).
  - `mac` (Dirección MAC del dispositivo).
  - `sn` (Número de serie de hardware).
  - `terminalType` (Modelo de Smart TV o TV Box).

### Evidence
- Propiedades `, mac=`, `, sn=`, `, terminalType=`, `, platform=` encontradas en `classes.dex`.

---

## TLS
- **HTTPS Enforced**: Todo el tráfico contra el servidor de configuración `yumao.puata.info` y contra los dominios dinámicos `PORTAL_MAIN` está protegido mediante HTTPS, implementando soporte para TLS v1.2 y v1.3 en los protocolos de conexión de OkHttp.

### Evidence
- Prefijos de esquemas HTTPS y propiedades `tlsVersions=`, `supportsTlsExtensions=` en `classes.dex`.

---

## Certificate Pinning
- **No Configurado**: El archivo de configuración de seguridad de red (`network_security_config.xml`) no registra hashes de certificados públicos (`sha256`) ni restringe autoridades certificadoras específicas, limitándose a configuraciones de tráfico en texto claro por defecto.

### Evidence
- Extracción de cadenas de `res/xml/network_security_config.xml`: solo se encontraron los tags estructurales `network-security-config`, `base-config` y `cleartextTrafficPermitted`. No hay elementos `<pin-set>` ni huellas de certificados.

---

## D1 — Verificación en vivo con credenciales reales (emulador Android)

Prueba de extremo a extremo con la cuenta real del usuario (email validado en
D1; credenciales NO se almacenan en el repo — ver nota final) contra el servicio
vivo, ejecutada en el AVD `xupertv` (x86_64, API 33) con el APK de referencia
stripped+stubs JNI:

- **Login REAL exitoso (2 veces en la sesión)**: el app queda con sesión de cuenta real
  (`key_user_id=688772052`, `Email: alberth***@hotmail.com`, `Password: Set`) y el
  catálogo LIVE/VOD del portal se carga para la cuenta. El logout vuelve al invitado
  auto-creado `1029996186` (key_device_id_magis).
- **Gate de attestation**: un cliente HTTP crudo (Python) con los mismos campos recibe
  `aaa100003 用户不存在` (at=3/5/6), `500` (at=0/1/2/8/9), `1` (at=4). El portal gatea
  clientes crudos que no llevan la cadena de attestation del app (`portalCode` emitido por
  el servidor en el primer arranque — `LoginResultData.portalCodeList` —, `sn`,
  `deviceToken`, `drmId`, `authCode` de `terminalAuth`). Conclusión D1: el protocolo wire
  está validado contra el servidor, pero un cliente que no reproduzca la attestation del
  app no obtiene sesión.
- **Transformación de password (corrige la nota de la sección Request)**: el app NO envía la
  password en claro. `k2/b/c.java c()` produce `md5hex(pwd + salt) + AES_b64(pwd)` donde
  `salt="ntFT65w6itH!lHCPw7D=@qnsFC5adD28"`, AES-ECB/PKCS5 con key `ntFT65w6itH!lHCP`
  (16 bytes), salida Base64. Verificado: `md5(<pwd real> + salt)` coincide
  exactamente con el valor cacheado en SP `user_password_new` (truncado a 32
  chars por `k0()`). El lookup del servidor falla igual con claro o transformado
  ⇒ el gate no depende de la password sino de la attestation.
- **Hosts despachados observados en vivo** (vía analítica `domain|DES`, DES-ECB key
  `okwVTyAW`, `u9/b.java` + `ub/a.java`): `zxiws.tcgwhnvym.com` (notice) y
  `nxiqj.jgrqyxupl.com` (despachado nuevo); además `zerif.qwcjdungi.com` (adserver).
  Esos hosts devuelven **403** a clientes con UA de Python y **502** con UA okhttp
  (están caídos incluso para el propio app: la BD de analítica registró `httpStatus:502`
  contra ellos).
- **Tráfico en claro**: `/notice/api/get_notice` y `/api/adserver/v2/get_content` viajan por
  **HTTP plano** (query `pkg`, `v`, `sn`, `userId`, `language`); el login del portal viaja
  HTTPS y **omite el proxy del sistema** (anet/HTTPDNS conecta a IP directa), por lo que un
  proxy global solo captura el tráfico en claro y los CONNECT fallidos.
- **MITM**: el app rechaza CAs ajenas para servicios Google
  (`SSLV3_ALERT_CERTIFICATE_UNKNOWN`); no hay pinning del portal pero sí validación de CA del
  sistema ⇒ sin instalar una CA en el store de sistema no se intercepta el login.
- **Almacenamiento SP**: `user_name`/`account_type`/`portal_code`/`user_password_new` se
  guardan con `fc/b/b()` (3DES-ECB/PKCS5; key-string `p()="b700bce0-91c7-47df-a593-747ae941bf34"`
  vía `dc/a/e()`). La decodificación de esos valores NO se reprodujo fuera del app
  (longitudes/codificación no cuadran con el pipeline teórico); pendiente si se necesita.
- **Credenciales**: las credenciales del usuario se usaron solo en runtime del emulador para
  validar D1; no se escribieron en ficheros del repo. Se recomienda rotarlas tras la prueba.

## Gate de attestation (investigación D1+, dic 2026)

Hallazgos firmes de la investigación del gate que bloquea el login de cliente crudo:

- **Frida 17 (`Java is undefined` no es anti-tamper)**: desde Frida v17 el bridge Java se
  desacopló del runtime QJS (paquete `frida-java-bridge`); un script crudo vía bindings
  Python no ve `Java`. Solución: usar el CLI de frida-tools (lo empaqueta) o compilar el
  agente con `frida-compile` + `import Java from "frida-java-bridge"`. Con el CLI el hook
  de `fc.b` (cifrado del wire) engancha correctamente.
- **drmId NO es el gate**: en el AVD no hay HAL Widevine (`UnsupportedSchemeException`),
  por lo que `c0.s()` captura la excepción y deja el campo vacío; el app manda `drmId=""`
  y aun así obtiene sesión. El servidor no gatea por drmId en este path. (En Tizen real con
  PlayReady habría un drmId no vacío, pero eso es D2, hardware.)
- **Forma del gate**: login crudo accountType 0/1/2 -> `500 系统内部错误`; 3/5/6 ->
  `用户不存在`; 4 -> `请求参数异常`. El servidor SÍ procesa el request (no hay bloqueo de
  transporte/JA3/TLS) y revienta en la validación de attestation del usuario real.
- **terminalAuth pasa desde cliente crudo** (`returnCode=0`); `snToken`/`active` ->
  `portal100001 门户信息不存在` (falta el vínculo de portal/activation que el app
  establece en el primer arranque). Estructural.
- **Conclusión**: el gate es estructural para cliente crudo; defeats requires la attestation
  exacta que emite el app (capturable sólo si se fuerza su login) o DRM/hardware en Tizen
  real. Se mantiene como bloqueador externo junto a D2/D3.
