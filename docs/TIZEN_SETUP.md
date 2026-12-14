# Guía de Configuración, Empaquetado e Instalación en Samsung Tizen

Esta guía proporciona instrucciones detalladas para preparar el entorno de desarrollo oficial de Samsung TV, firmar el proyecto, compilar el archivo `.wgt` e instalar la aplicación en un emulador o televisión inteligente física.

---

## 1. Requisitos de Software

Para empaquetar y depurar la aplicación en Tizen, debes instalar las herramientas oficiales de Samsung:
1.  **Tizen Studio (con IDE)**: Descarga la versión oficial desde el [Portal de Desarrolladores de Tizen](https://developer.tizen.org/development/tizen-studio/download).
2.  **Tizen Package Manager**:
    *   Durante la instalación de Tizen Studio, abre el **Package Manager**.
    *   En la pestaña **Main SDK**, instala `Tizen SDK Tools`.
    *   En la pestaña **Extension SDK**, busca e instala **Samsung Certificate Extension** y **TV Extension Image** (selecciona la versión correspondiente a la generación de tu TV; se recomienda Tizen 4.0 o superior por compatibilidad amplia).

---

## 2. Generación de Certificados de Seguridad (Obligatorio)

Samsung Smart TV no permite la instalación de ningún paquete `.wgt` que no esté firmado digitalmente. Para pruebas en desarrollo:

1.  Abre **Tizen Studio**.
2.  Ve al menú superior: **Tools ➔ Certificate Manager**.
3.  Haz clic en el icono **+** (Create new certificate profile).
4.  Selecciona **Samsung** (imprescindible para televisores físicos, ya que las firmas estándar de Tizen solo sirven para emuladores).
5.  Selecciona **TV** como tipo de dispositivo.
6.  Sigue el asistente:
    *   **Step 1: Author Certificate**: Crea un certificado nuevo. Completa el alias, contraseña y tu cuenta de Samsung Developer.
    *   **Step 2: Distributor Certificate**: Selecciona "Samsung" como distribuidor oficial. Aquí debes agregar los identificadores únicos DUID de tus televisores de prueba (puedes registrar hasta 50 dispositivos por certificado).
7.  Guarda el perfil de seguridad. Las firmas se guardarán por defecto en `C:\Users\<tu_usuario>\SamsungCertificate`.

> [!WARNING]
> Nunca subas tus archivos de claves privadas (`.p12`) o contraseñas de certificados al repositorio público de git.

---

## 3. Habilitar el Modo Desarrollador (Developer Mode) en el TV

Para poder conectar tu PC de desarrollo con la televisión Samsung:

1.  Enciende la televisión y conéctala a la **misma red local (Wi-Fi o cable)** que tu computadora de desarrollo.
2.  Presiona el botón **Home** en el control remoto y ve a la sección de **Apps** (Tienda de aplicaciones).
3.  Una vez dentro de la pantalla de Apps, presiona la siguiente secuencia numérica en el teclado físico de tu control remoto:
    *   `1` ➔ `2` ➔ `3` ➔ `4` ➔ `5`
    *   *(Si tu control remoto inteligente de Samsung no tiene botones numéricos, abre el teclado virtual en pantalla o conecta un teclado USB normal a la TV para ingresar los números).*
4.  Aparecerá una ventana emergente titulada **Developer Mode configuration**:
    *   Cambia el estado a **ON**.
    *   En el campo **Host IP**, escribe la dirección IP local de tu computadora de desarrollo (ej: `192.168.1.45`).
5.  Haz clic en **OK** o **Close**.
6.  **Reinicia la televisión**: Mantén presionado el botón de **Encendido/Apagado (Power)** en tu control remoto durante 3 segundos hasta que la pantalla se apague y aparezca el logotipo de arranque de Samsung, o desconecta físicamente el cable de corriente durante 10 segundos.

---

## 4. Conexión mediante SDB (Smart Development Bridge)

Tizen Studio utiliza una herramienta de consola llamada `sdb` para comunicarse con la TV.

1.  Abre una terminal de comandos en tu PC.
2.  Navega hasta la carpeta de herramientas de Tizen SDK:
    ```powershell
    # La ruta habitual de instalación en Windows es:
    cd "C:\tizen-studio\tools"
    ```
3.  Realiza la conexión apuntando a la dirección IP de tu televisión:
    ```bash
    sdb connect <IP_DE_LA_TELEVISION>
    ```
    *   *(Ejemplo: `sdb connect 192.168.1.80`)*
4.  Si la conexión es exitosa, se mostrará:
    ```text
    connecting to 192.168.1.80:26101 ...
    connected to 192.168.1.80:26101
    ```
5.  Comprueba el estado de enlace con el comando:
    ```bash
    sdb devices
    ```
    Debe figurar tu TV listada con el estado `device`.

---

## 5. Compilación y Empaquetado de la Aplicación (.wgt)

Una vez establecida la conexión y configurados los certificados:

1.  Abre [config/app.config.js](../config/app.config.js) y ajusta los valores de producción:
    ```javascript
    runtimeMode: "tizen",
    showSimulator: false
    ```
2.  En la terminal, ejecuta la herramienta de empaquetado del Tizen CLI para firmar y ensamblar la app:
    ```bash
    # Empaquetar y firmar el widget utilizando tu perfil de seguridad
    tizen package -t wgt -s <Nombre_Del_Perfil_De_Certificado>
    ```
    *   *(Reemplaza `<Nombre_Del_Perfil_De_Certificado>` por el nombre exacto que le diste en el Certificate Manager).*
3.  Este comando generará el archivo `XupSamsung.wgt` en el directorio del proyecto.

> [!NOTE]
> Sin Tizen Studio instalado, `npm run build:tizen` genera igualmente un `.wgt` **sin firmar** usando el empaquetador ZIP (store) integrado en [scripts/build-tizen.js](../scripts/build-tizen.js); la estructura queda validada con `npm run validate:wgt`. La firma para TV física sigue requiriendo Tizen Studio + certificado de autor (sección 2).

---

## 6. Instalación y Ejecución en el TV

Para subir la aplicación al televisor:

1.  Utiliza la herramienta Tizen CLI indicando el archivo `.wgt` generado y el ID de tu dispositivo listado en `sdb devices`:
    ```bash
    tizen install -n XupSamsung.wgt -t <Nombre_Del_Dispositivo_SDB>
    ```
2.  La televisión cargará la barra de progreso y, tras finalizar, la aplicación aparecerá instalada en la barra de accesos directos (Smart Hub) al final de la fila de tus Apps locales.
3.  Haz clic sobre el icono de **Xuper Samsung** para lanzarla.

---

## 7. Depuración y Visualización de Logs

Si necesitas depurar errores o ver las llamadas de `console.log()` mientras la aplicación corre en la televisión:

### Opción A — Consola SDB (Básico)
En tu computadora de desarrollo, lanza el visor de registros filtrando por nuestra etiqueta:
```bash
sdb dlog [opciones]
# O de forma general para ver excepciones críticas de Javascript:
sdb dlog ConsoleMessage:D JS_LOG:D
```

### Opción B — Web Inspector de Chrome (Recomendado)
Dado que Tizen corre sobre un motor basado en WebKit/Chromium, puedes depurar el código usando las herramientas de Chrome (Chrome DevTools):

1.  Asegúrate de que la aplicación esté ejecutándose en la televisión.
2.  En tu terminal de PC, haz un reenvío de puertos para conectar el inspector remoto:
    ```bash
    sdb forward tcp:9222 tcp:9222
    ```
3.  Abre **Google Chrome** en tu PC e ingresa a la siguiente dirección:
    ```text
    http://localhost:9222
    ```
4.  Verás una lista de páginas web corriendo en tu red local. Busca la que corresponda a **Xuper Samsung** y haz clic en **Inspect**.
5.  Se abrirá una ventana de Chrome DevTools idéntica a la que usas en desarrollo web. Podrás ver la consola, inspeccionar elementos del DOM, colocar puntos de interrupción (breakpoints) en el código JavaScript y evaluar el rendimiento del procesador de la TV.

---

## 8. Problemas Comunes y Soluciones

*   **Error: `Certificate validation failed` o `Signature verification error`**:
    *   *Causa*: El paquete `.wgt` se compiló usando un certificado de distribuidor que no incluye el identificador único DUID de la televisión de destino.
    *   *Solución*: Entra en Certificate Manager, edita el perfil de distribuidor, agrega el DUID correcto de la TV (puedes verlo en el panel de configuración de la TV o ejecutando `sdb devices`) y vuelve a generar el paquete `.wgt`.
*   **La consola muestra: `sdb: command not found`**:
    *   *Causa*: Las herramientas de Tizen SDK no están añadidas al PATH del sistema de tu computadora.
    *   *Solución*: Añade `C:\tizen-studio\tools` y `C:\tizen-studio\tools\ide\bin` a las variables de entorno de tu sistema, o ejecuta los comandos escribiendo la ruta absoluta.

---

## 9. Despliegue en TV física desde Linux (sdb) — TV actual: 192.168.0.205

Estado verificado (dic 2026): host developer = esta máquina (`192.168.0.250`); TV =
`192.168.0.205` con Developer Mode ON para esta IP; puerto sdb `26101` abierto.

1. **Tooling**: instalar Tizen Studio (tarball Linux) que incluye `tools/` con `sdb` y
   `tizen`; añadir al `PATH`. (Sin `sdb` no hay conexión con la TV.)
2. **Conectar**: `sdb connect 192.168.0.205` y comprobar `sdb devices` (debe listar la TV).
3. **DUID**: obtener el DUID del TV (Certificate Manager o `sdb`); registrarlo en el
   perfil de **Distributor Certificate** (hasta 50 dispositivos) — obligatorio para TV retail.
4. **Firmar**: requiere cuenta Samsung Developer (author + distributor cert). Es una acción
   del usuario (cuenta/correo); no puede automatizarse sin credenciales.
5. **Instalar**: `tizen install -n XuperSamsung-<ver>.wgt -t <device>` o vía sdb.

> [!WARNING]
> Una TV Samsung retail **no** instala `.wgt` sin firmar con un certificado de distribuidor
> que incluya el DUID del dispositivo. El `.wgt` sin firmar producido por el fallback ZIP
> solo sirve para validar estructura; el despliegue real exige el paso 4 (cuenta Samsung).
