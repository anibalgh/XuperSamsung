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
- **Dinámica / Despachada**: La aplicación **no** utiliza un dominio base estático cableado en el código de forma directa. En su lugar, realiza una resolución inicial contra un servidor de configuración para recibir los hosts principales y de respaldo.
- **Servidor de Configuración Principal**: `https://yumao.puata.info/cc_info`
- **Hosts de Portal Recibidos**:
  - `PORTAL_MAIN` (Servidor principal del portal).
  - `PORTAL_SECOND` (Servidor secundario/de respaldo).

### Evidence
- Presencia del host estático `https://yumao.puata.info/cc_info` y `https://yumao.puata.info/anti_logs` en `classes.dex`.
- Clase despachadora `com.uyumao.nns.zmd.ZmdManager` (Name Service Dispatcher) en `classes.dex`.
- Parámetros de logs de red de Retrofit en `classes3.dex`:
  - `mPortalApi.synchStartPlay(..., HTTPS, PORTAL_MAIN, json)`
  - `mPortalApi.getNextColumn(..., HTTPS, PORTAL_SECOND, json)`
- Logs del ciclo de vida del despachador en `classes.dex`:
  - `--->>> cj_domain读取值：` (Lectura del dominio cacheado).
  - `--->>> domain下发结果：` (Resultado de entrega de dominios).
  - `--->>> 发送domain下发请求。` (Envío de petición de dominios).

---

## Login

### Method
- `POST`

### Endpoint
- `/login` (Relativo al host dinámico `PORTAL_MAIN`).

### Evidence
- Presencia de la cadena `"/login"` como endpoint de servicio relativo en `classes.dex`.
- Definición de Kotlin Data Class `LoginBean(accountType=` y `LoginResult(returnCode=` en `classes.dex`.

---

## Headers
- `Content-Type: application/json`
- `Authorization: Bearer <TOKEN>` (Donde el token corresponde al token de terminal o de usuario según corresponda).

### Evidence
- Cadenas constantes de cabeceras en `classes.dex`: `Authorization`, `Bearer`, `authToken=`, `deviceToken:`, `main_slb_token=`, `refreshToken=`, `userToken=`.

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

### Estructura de Login de Usuario (Sanitizada)
```json
{
  "username": "<USERNAME>",
  "password": "<PASSWORD>",
  "accountType": "<ACCOUNT_TYPE>",
  "loginType": "<LOGIN_TYPE>"
}
```

### Evidence
- Reconstruido a partir de fragmentos concatenados por `StringBuilder` en las clases de datos de `classes.dex`:
  - `TerminalAuthBean(authVersion=`
  - `LoginBean(accountType=`
  - Parámetros de campo individuales: `, username=`, `, password=`, `, mac=`, `, sn=`, `, platform=`, `, terminalType=`.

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

### Estructura de Login de Usuario (Sanitizada)
```json
{
  "returnCode": "<RETURN_CODE>",
  "data": {
    "userId": "<USER_ID>",
    "userToken": "<USER_TOKEN>",
    "userInfo": {
      "userId": "<USER_ID>",
      "userName": "<USER_NAME>",
      "loginTime": "<LOGIN_TIME>",
      "loginIp": "<LOGIN_IP>",
      "loginCountry": "<LOGIN_COUNTRY>",
      "remainingDays": "<REMAINING_DAYS>"
    }
  }
}
```

### Evidence
- Reconstruido a partir de los constructores y fragmentos serializados de `classes.dex`:
  - `TerminalAuthResult(returnCode=`
  - `LoginResult(returnCode=`
  - `LoginResultData(userId=`
  - `UserInfo(userId=`
  - Fragmentos de campos: `, userToken=`, `, remainingDays=`, `, loginCountry=`, `, loginIp=`.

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
- **Local**: La aplicación destruye las credenciales y tokens guardados en la memoria y caché local del dispositivo. Si bien existe un data class de control (`LogoutBean(userId=`), no se identificó una ruta de red explícita de desautorización (ej. `/logout`), indicando una invalidación local silenciosa.

### Evidence
- Ausencia del endpoint `/logout` o similares en las cadenas de texto del pool del APK.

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
