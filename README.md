# Xuper Samsung — Port de aplicación Android TV a Samsung Tizen

Este proyecto es una **reimplementación desde cero (Port)** de la aplicación Android TV (`Xuper.Hydra.HDR.4KP.apk`) adaptada para la plataforma **Samsung Smart TV (Tizen)** utilizando tecnologías web estándar (HTML5, CSS3, ES6+ Javascript).

---

## 1. Objetivo del Proyecto

El objetivo es portar la funcionalidad completa de la aplicación de televisión de referencia a Tizen, evitando conversiones de APKs a Widgets o el uso de librerías nativas de Android. La reproducción de contenido, autenticación y flujos de usuario se rediseñan para funcionar de forma nativa en Tizen utilizando APIs web de Samsung (ej. **AVPlay** para streaming de video HLS/DASH con DRM).

---

## 2. Arquitectura de Doble Entorno

El proyecto está diseñado desde las bases bajo una arquitectura desacoplada que puede ejecutarse de manera idéntica en dos ambientes:

- **Entorno A — PC / Desarrollo (Web)**: La aplicación se ejecuta en cualquier navegador moderno (Chrome, Edge). Muestra un **TV Simulator** que dibuja el marco de una televisión, un panel con un control remoto interactivo y métricas de depuración. Sirve para probar flujos, navegación y layouts rápidamente en PC.
- **Entorno B — Samsung Tizen**: Al empaquetar el código como un widget `.wgt`, la aplicación detecta el entorno nativo, deshabilita la decoración del simulador y expande la pantalla al 100%. Mapea las teclas de mandos a distancia físicos de Samsung y activa los controladores de hardware reales (`webapis.avplay`).

---

## 3. Compatibilidad Física y APIs Tizen

> [!IMPORTANT]
> **La compatibilidad con modelos físicos específicos de Samsung TV está pendiente de validación en hardware real.**
> El código utiliza exclusivamente APIs oficiales soportadas en Tizen 4.0 o superior. Sin embargo, ciertas propiedades pueden diferir según el año de fabricación del televisor (e.g. restricciones de red, políticas de seguridad DUID, o codecs de reproducción).

---

## 4. Mapeo de Control Remoto

El sistema `RemoteController.js` desacopla los eventos físicos en adaptadores de entrada independientes:

### Tabla de Mapeos
| Acción Virtual | Teclado PC (Simulador) | Mando Tizen Hardware |
| :--- | :--- | :--- |
| **UP** | Flecha Arriba (ArrowUp) | ArrowUp (Code 38) |
| **DOWN** | Flecha Abajo (ArrowDown) | ArrowDown (Code 40) |
| **LEFT** | Flecha Izquierda (ArrowLeft) | ArrowLeft (Code 37) |
| **RIGHT** | Flecha Derecha (ArrowRight) | ArrowRight (Code 39) |
| **ENTER** | Enter | Enter (Code 13) |
| **BACK** | Escape (Esc) / Backspace | GoBack / Return (Code 10009) |
| **PLAY** | Tecla `p` | MediaPlay (Code 415) |
| **PAUSE** | Tecla `s` | MediaPause (Code 19) |
| **STOP** | Tecla `stop` | MediaStop (Code 413) |
| **MENU** | Tecla `m` | Key Menu de Tizen |

---

## 5. Focus Management (Navegación Espacial)

En lugar de definir manualmente las rutas de enfoque de cada elemento (`up="btn1" down="btn2"`), `FocusManager.js` implementa un algoritmo de **Navegación Espacial Geométrica**:

1. Analiza todos los elementos de la vista activa que tengan la clase `.focusable`.
2. Al recibir una dirección de movimiento, calcula la distancia euclidiana ponderada desde el elemento enfocado actual hasta el resto de candidatos visibles.
3. Aplica penalizaciones a los saltos diagonales para mantener el foco en la misma columna o fila si existen coincidencias directas.
4. Otorga al elemento ganador la clase `.focused`, disparando un efecto visual premium de borde dorado brillante y leve escalado suave.

---

## 6. Modo Depuración en TV (Debug Overlay)

La aplicación incluye un panel flotante de estado en pantalla cuando el parámetro `debug` en [config/app.config.js](file:///d:/Github/XuperSamsung/config/app.config.js) está habilitado. Muestra datos reales del hardware Tizen (modelo, DUID y firmware) o el estado simulado en PC. Este overlay puede ser apagado de forma global en producción.

---

## 7. Estructura de Directorios

El proyecto cuenta con la siguiente arquitectura modular de archivos:

```text
xuper-samsung/
├── config/
│   └── app.config.js          # Ajustes globales de runtimeMode, APIs y Debug
├── css/
│   ├── reset.css              # Normalización de estilos TV/Navegador
│   ├── variables.css          # Paleta de colores, fuentes y curvas de animación
│   ├── layout.css             # Estructuras de simulator bezel y tizen viewport
│   └── components.css         # Diseños de botones, tarjetas de menú, debug overlays
├── docs/
│   ├── APPS2SAMSUNG.md        # Guía de sideloading con la app externa Apps2Samsung
│   ├── ARCHITECTURE.md        # Detalle de capas y responsabilidades de diseño
│   ├── DEVELOPMENT.md         # Guía de ejecución del servidor local y mandos
│   └── TIZEN_SETUP.md         # Guía completa de SDK, empaquetado y subida a TV
├── src/
│   ├── api/
│   │   └── PortalClient.js    # Conector HTTP a API del servidor (stubs en Phase 2)
│   ├── auth/
│   │   └── AuthManager.js     # Manager de inicio y cierre de sesión de usuario
│   ├── device/
│   │   └── DeviceManager.js   # Lector de identificador único DUID de Tizen y PC
│   ├── player/
│   │   ├── Player.js          # Fachada del reproductor (Player Facade)
│   │   ├── AvplayManager.js   # Controlador nativo Tizen (AVPlay)
│   │   └── MockPlayer.js      # Controlador de simulación web (tag video HTML5)
│   ├── storage/
│   │   └── StorageManager.js  # Gestor persistente de LocalStorage
│   └── ui/
│       ├── AppState.js        # Estado central reactivo de la aplicación
│       ├── FocusManager.js    # Motor de cálculo espacial geométrico de foco
│       ├── RemoteController.js# Interceptor de keycodes y mandos
│       └── Router.js          # Enrutador de pantallas SPA y render debug panel
├── scripts/
│   ├── generate-icon.js       # Generador de icono binario para Tizen
│   ├── build-tizen.js         # Script de preparación y empaquetado Tizen
│   └── validate-wgt.js        # Script de validación estructural del WGT
├── views/
│   ├── splash.html            # Pantalla de carga animada
│   ├── login.html             # Vista de autenticación simulación
│   ├── home.html              # Dashboard principal con 5 tarjetas interactivas
│   ├── live.html              # Vista de reproducción TV en Vivo
│   ├── epg.html               # Guía electrónica de canales
│   ├── vod.html               # Vista de contenido bajo demanda
│   └── settings.html          # Resumen de detalles técnicos del dispositivo
├── index.html                 # Punto de entrada HTML5
├── config.xml                 # Descriptor de la aplicación para Tizen Studio
├── package.json               # Configuración de scripts Node
├── server.cjs                 # Servidor estático local zero-dependencies (loopback-only, sin path traversal)
├── THREAT-MODEL.md            # Modelo de amenazas: superficies, invariantes, riesgos aceptados
└── README.md                  # Este documento
```

---

## 8. Cómo Ejecutar en PC (Entorno de Desarrollo)

### Requisitos
- Node.js instalado en el sistema (versión 12 o superior).

### Instrucciones
1. Abre una terminal de comandos en el directorio raíz del proyecto (`d:\Github\XuperSamsung`).
2. Lanza el servidor estático con el comando:
   ```bash
   npm run dev
   ```
3. Abre tu navegador web e ingresa a:
   ```
   http://localhost:3000
   ```
4. Verás el simulador con la pantalla de carga (Splash) durante 1.8 segundos, la cual te redirigirá automáticamente a la pantalla de Inicio (Home).

---

## 9. Despliegue en Tizen Smart TV

Para obtener instrucciones paso a paso sobre cómo instalar Tizen Studio, firmar el paquete digitalmente, habilitar el Modo Desarrollador en la TV e instalar la aplicación mediante la red local usando comandos SDB, lee la guía:

👉 **[docs/TIZEN_SETUP.md](file:///d:/Github/XuperSamsung/docs/TIZEN_SETUP.md)**

---

## 10. Flujo de Construcción y Empaquetado WGT

El proyecto incluye un flujo reproducible de compilación y empaquetado para generar el widget de Tizen:

```text
Desarrollo
   ↓
npm run build:tizen
   ↓
XuperSamsung-0.2.0.wgt
   ↓
Apps2Samsung (Sideloading)
   ↓
Samsung TV Real
```

### Comandos de Compilación y Validación

1. **Compilar y Empaquetar para Tizen**:
   ```bash
   npm run build:tizen
   ```
   * Si las herramientas CLI de Tizen están instaladas, compilará y generará `XuperSamsung-0.2.0.wgt` en el directorio raíz.
   * Si no están disponibles, preparará el directorio `.buildResult/` con todos los recursos limpios del proyecto listos para importación manual o empaquetado externo, y generará los metadatos en `dist/build-info.json`.

2. **Validar la Estructura del WGT**:
   ```bash
   npm run validate:wgt
   ```
   * Analiza el archivo `.wgt` generado en la raíz como un archivo ZIP.
   * Valida la presencia de archivos obligatorios (`config.xml`, `index.html`, etc.) y la total ausencia de directorios prohibidos (`node_modules`), certificados o claves privadas (`.p12`, `.pem`), secretos o archivos de entorno.
   * Devuelve `PASS` o `FAIL` detallado.

Para obtener más información sobre la instalación del WGT a través de Apps2Samsung, lee la guía:

👉 **[docs/APPS2SAMSUNG.md](file:///d:/Github/XuperSamsung/docs/APPS2SAMSUNG.md)**
