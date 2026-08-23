# Guía de Instalación Externa — Apps2Samsung

Esta documentación describe cómo instalar la aplicación de Smart TV **Xuper Samsung** (`XuperSamsung-0.1.0.wgt`) utilizando la herramienta externa de sideloading **Apps2Samsung**.

---

## 1. Declaración de Independencia y Límites

> [!IMPORTANT]
> **Apps2Samsung** es una herramienta de distribución e instalación de terceros **completamente externa** a Xuper Samsung.
> - Xuper Samsung **NO** depende de Apps2Samsung.
> - Xuper Samsung **NO** importa, contiene, ni distribuye código o dependencias de Apps2Samsung.
> - El entregable oficial de nuestro proceso de compilación es un archivo `.wgt` estándar de Tizen Web.
> - Apps2Samsung no garantiza compatibilidad con todos los modelos o versiones de firmware de televisores Samsung Smart TV.

---

## 2. Requisitos Previos en el Televisor Samsung

Antes de proceder a la instalación, debes preparar el televisor físico habilitando el **Modo Desarrollador (Developer Mode)**:

1.  Conecta tu televisor inteligente Samsung y tu PC de desarrollo a la **misma red local (Wi-Fi o cable de red)**.
2.  Presiona el botón **Home** en tu control remoto y navega hasta el menú de **Apps** (la tienda oficial de aplicaciones).
3.  Una vez dentro de la pantalla de Apps, presiona la siguiente secuencia de números en tu control remoto:
    *   `1` ➔ `2` ➔ `3` ➔ `4` ➔ `5`
    *   *(Si tu control remoto no posee botones numéricos, abre el teclado virtual en pantalla o conecta un teclado USB normal a la TV para ingresar los números).*
4.  Aparecerá el cuadro de diálogo **Developer Mode configuration**:
    *   Cambia el interruptor a **ON**.
    *   En el campo **Host IP**, introduce la dirección IP local de la computadora donde corre la aplicación de Apps2Samsung o tu entorno de desarrollo.
5.  Haz clic en **OK** o **Close** y reinicia la televisión:
    *   Para reiniciar, mantén presionado el botón **Power** del control remoto durante 3 segundos hasta que la pantalla se apague y vuelva a encender mostrando el logotipo de Tizen, o desconecta el cable de corriente durante 10 segundos.

---

## 3. Proceso de Firma de Paquetes (Requisito Independiente)

El sistema operativo Samsung Tizen requiere obligatoriamente que todo paquete `.wgt` esté firmado digitalmente antes de poder ser instalado en hardware real:

*   El comando `npm run build:tizen` genera por defecto un archivo `.wgt` **NO FIRMADO** (o firmado con el perfil local si tienes Tizen Studio configurado).
*   La herramienta **Apps2Samsung** usualmente implementa su propio motor de firmado en el flujo de transferencia. Es decir, puede solicitarte asociar un perfil de certificado (`Author Certificate` y `Distributor Certificate`) o aplicar una re-firma automática al cargar el paquete.
*   Asegúrate de registrar el **DUID** del televisor de destino en el certificado de distribuidor para evitar errores de tipo `Signature verification failed` o `Certificate check failure`.

---

## 4. Pasos para la Instalación con Apps2Samsung

Una vez generado el WGT y preparado el TV, sigue este procedimiento estándar:

1.  Abre la aplicación **Apps2Samsung** en tu computadora o dispositivo móvil.
2.  Ingresa la dirección IP de tu televisor Samsung (puedes consultarla en el menú de red de la TV).
3.  Establece la conexión. El televisor te mostrará una confirmación o el estado cambiará a conectado.
4.  Selecciona el archivo `.wgt` generado por el build de Xuper Samsung:
    *   Ruta por defecto del archivo: `XuperSamsung-0.1.0.wgt` en la raíz del proyecto.
5.  Inicia la transferencia de instalación.
6.  La barra de progreso en Apps2Samsung indicará cuando el proceso finalice. La app **Xuper Samsung** se agregará automáticamente al final de la barra Smart Hub (fila de aplicaciones instaladas en la TV).
7.  Presiona en el icono para iniciar y probar la aplicación en la televisión física.
