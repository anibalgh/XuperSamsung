# Guía de Desarrollo — Xuper Samsung TV Port

Esta guía explica cómo ejecutar, probar y depurar la aplicación **Xuper Samsung** en tu entorno local de desarrollo en PC.

---

## 1. Requisitos Previos

Solo necesitas tener instalado:
*   [Node.js](https://nodejs.org/) (Versión 12 o superior recomendada).

---

## 2. Iniciar el Servidor de Desarrollo

Para poder servir los templates HTML dinámicos (`views/`) y cargar los scripts JavaScript como módulos sin restricciones de CORS por archivos locales, debes ejecutar el proyecto desde un servidor web.

1.  Abre tu terminal en la carpeta raíz del proyecto (`d:\Github\XuperSamsung`).
2.  Lanza el servidor estático con:
    ```bash
    npm run dev
    ```
    *(Este comando inicia `server.cjs`, el cual es un servidor HTTP minimalista escrito en Node sin dependencias externas, ligado solo a la interfaz loopback y con contención de ruta contra path traversal).*
3.  Verás el siguiente mensaje en consola:
    ```text
    ==================================================
      Xuper Samsung Dev Server running at:
      http://localhost:3000
    ==================================================
    ```

---

## 3. Abrir la Aplicación

Abre cualquiera de los siguientes navegadores modernos e ingresa a:

👉 **[http://localhost:3000](http://localhost:3000)**

*   **Google Chrome** (Recomendado)
*   **Microsoft Edge**

---

## 4. Uso del TV Simulator y Control Remoto

Al cargar la aplicación en tu navegador de PC, verás dos secciones:

1.  **TV Viewport (Izquierda)**: Muestra la pantalla simulada de la TV.
    *   **Splash Screen**: Aparece durante 1.8 segundos mostrando la inicialización del sistema.
    *   **Home Screen**: Muestra un menú de tarjetas con fondo oscuro y degradados. El foco amarillo brillante señala el elemento activo.
2.  **Remote Controller (Derecha)**: Un control remoto virtual interactivo.
    *   Puedes hacer clic en los botones (▲, ▼, ◀, ▶, ENTER, BACK, PLAY, PAUSE, STOP) con el ratón. Cada clic enviará el comando correspondiente directamente al viewport.
    *   Muestra una barra de depuración en la parte superior del control indicando qué elemento DOM exacto tiene el foco actual en la TV (ej. `Focused: <div.menu-card.focusable.focused> "LIVE TV"`).

---

## 5. Teclas de Acceso Rápido del Teclado (PC)

Puedes interactuar directamente usando tu teclado físico para simular la experiencia real del mando de TV:

*   **Navegación**: Utiliza las **Flechas del Teclado** (`ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`).
*   **Aceptar**: Presiona la tecla **Enter**.
*   **Volver Atrás**: Presiona la tecla **Escape (Esc)**.
*   **Reproducción**:
    *   `p` - Simula botón PLAY.
    *   `s` - Simula botón PAUSE.
    *   `Barra Espaciadora` - Simula Play/Pause integrado.
*   **Menú**: Tecla `m`.

---

## 6. Configuración de Desarrollo y Producción

Toda la configuración del entorno se realiza en el archivo [config/app.config.js](file:///d:/Github/XuperSamsung/config/app.config.js).

### Propiedades Principales
```javascript
export const APP_CONFIG = {
    environment: "development", // "development" | "production"
    runtimeMode: "web",         // "web" | "tizen"
    version: "0.2.0",
    debug: true,
    showSimulator: true,        // Muestra/Oculta el control remoto virtual y el marco de TV
    api: {
        portal: "",             // URL del portal
        backup: "",
        epg: ""
    }
};
```

### Cambiar al Modo Tizen
Para preparar la aplicación y probarla en el emulador de Samsung Tizen o en una TV real:
1.  Abre [config/app.config.js](file:///d:/Github/XuperSamsung/config/app.config.js).
2.  Cambia `runtimeMode` a `"tizen"` o pon `showSimulator` en `false`.
3.  Guarda el archivo.
4.  Recarga tu navegador. Verás que el control remoto lateral desaparece y la pantalla de la TV ocupa el 100% de la ventana de visualización, lista para ser empaquetada.

### Desactivar Depuración
Puedes ocultar los logs internos de red y estado poniendo la propiedad `debug` en `false`.

Para los empaques, elige el perfil en tiempo de compilación con la variable de entorno `BUILD_PROFILE`:

- `BUILD_PROFILE=prod` → perfil `tizenProd` (`debug: false`, producción).
- `BUILD_PROFILE=dev` (o sin definir) → perfil `tizenDev` (`debug: true`, actual por defecto).

El script de build reescribe la línea `ACTIVE_PROFILE` en la copia `.buildResult/config/app.config.js`; el archivo fuente del repositorio no se modifica. Ejemplos:

```bash
# Linux / macOS
BUILD_PROFILE=prod npm run build:tizen

# Windows (cmd)
set BUILD_PROFILE=prod && npm run build:tizen
```

---

## 7. Checklist de Pruebas (PC vs Tizen)

Utiliza este checklist para verificar la estabilidad de la aplicación tras cambios estructurales.

### Pruebas en PC (Navegador Simulator)
- [ ] **Arranque**: Verificar que el servidor corre en el puerto 3000 y la app abre en `http://localhost:3000`.
- [ ] **Splash Screen**: La pantalla Splash carga, muestra el logo con animación de pulso, spinner y pasa a Home en 1.8 segundos de forma automática.
- [ ] **Home Dashboard**: Se renderiza la cuadrícula de 5 tarjetas con hora sincronizada en tiempo real.
- [ ] **Navegación Espacial**: Moverse con flechas del teclado en todas las direcciones; el foco dorado debe seguir las posiciones esperadas.
- [ ] **Acciones de Tarjeta**:
  - [ ] Presionar `Enter` en VOD, Live, EPG o Favoritos: debe desplegarse el modal de "funcionalidad pendiente".
  - [ ] Presionar `Enter` en Configuración: carga la vista de ajustes técnicos de forma instantánea.
- [ ] **Flujo BACK**: Presionar `Escape` en ajustes/vistas secundarias debe retornar a la Home. Presionar `Escape` en la Home debe consultar confirmación de salida.
- [ ] **Teclado Virtual**: Hacer clic con el ratón sobre los botones del mando a la derecha; el foco del viewport izquierdo debe cambiar correspondientemente.
- [ ] **Debug Overlay**: El cartel flotante superior derecho debe reflejar el modo `WEB`, APIs `unavailable` y los stubs simulados.

### Pruebas en Tizen (Televisor Real o Emulador)
- [ ] **Instalación**: El paquete `.wgt` se compila y se transfiere sin errores de firmas ni rechazo de DUIDs.
- [ ] **Arranque**: La app abre en pantalla completa, adaptándose automáticamente sin bordes del simulador.
- [ ] **Splash Screen**: Carga el spinner nativo y avanza a Home sin parpadeos blancos.
- [ ] **Home**: La visualización es clara a distancia típica de sala de estar (HD/FHD/UHD).
- [ ] **Mando de TV**:
  - [ ] Los botones direccionales físicos del control de Samsung mueven el foco dorado.
  - [ ] El botón `Return/Back` físico del mando retorna correctamente a la pantalla anterior sin colgar el sistema operativo del TV.
  - [ ] El botón `Enter/Select` físico ejecuta las operaciones correspondientes.
- [ ] **DeviceManager**: El panel de Configuración y el Debug Overlay de Tizen muestran el código de modelo real de la TV, la versión de firmware real y el DUID del aparato.
- [ ] **Errores de JS**: El Inspector de Chrome Remoto (`localhost:9222`) no reporta llamadas inválidas o excepciones no capturadas.
- [ ] **Media Player Facade**: La inicialización en el televisor selecciona con éxito el motor `AVPLAY` sin lanzar errores de APIs faltantes.

