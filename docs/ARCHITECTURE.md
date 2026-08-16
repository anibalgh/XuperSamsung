# Arquitectura del Sistema — Xuper Samsung TV Port

Este documento detalla el diseño de software, patrones de arquitectura y responsabilidades de las capas del proyecto **Xuper Samsung**, diseñado para Samsung Tizen y desarrollo simulado en PC.

---

## 1. Diseño de Capas y Responsabilidades

La aplicación se estructura en tres capas principales para separar la visualización, la coordinación lógica y las llamadas de hardware/red:

```
┌────────────────────────────────────────────────────────┐
│ UI Layer                                               │
│ - HTML View Templates (splash, home, live, settings)   │
│ - CSS Stylesheets (reset, variables, layout, components)│
│ - SPA Routing Views Management (Router.js)             │
└───────────────────────────┬────────────────────────────┘
                            │ (Events & Templates injection)
┌───────────────────────────▼────────────────────────────┐
│ Application Core                                       │
│ - Reactivity & App Context (AppState.js)               │
│ - Navigation Core & Layouts (FocusManager.js)           │
│ - Hardware Input Mapper (RemoteController.js)          │
└───────────────────────────┬────────────────────────────┘
                            │ (Platform Neutral Actions)
┌───────────────────────────▼────────────────────────────┐
│ Adaptation & API Layer                                 │
│ - Storage API Adapter (StorageManager.js)              │
│ - Hardware Identifier Adapter (DeviceManager.js)       │
│ - Network Portal Client (PortalClient.js)              │
│ - Player Controller (Player Facade)                    │
│   ├── MockPlayer.js (PC fallback)                      │
│   └── AvplayManager.js (Tizen Native Video Engine)      │
└────────────────────────────────────────────────────────┘
```

### Capa de Interfaz de Usuario (UI)
*   **HTML Templates (`views/`)**: Estructuras limpias y semánticas de elementos que componen las pantallas. No contienen código Javascript embebido.
*   **CSS Stylesheets (`css/`)**: Separan la normalización (`reset.css`), la parametrización de variables de diseño (`variables.css`), los encuadres de simulación de entornos (`layout.css`) y los componentes visuales interactivos (`components.css`).
*   **Router (`Router.js`)**: Gestiona la inyección de fragmentos de HTML dentro de la aplicación, controla el ciclo de vida de carga (`init`, `enter`, `exit`), actualiza el `AppState` y avisa al `FocusManager` para reiniciar los cálculos.

### Capa de Núcleo de Aplicación (Application Core)
*   **AppState (`AppState.js`)**: Almacena de forma centralizada la sesión activa, estado de reproducción y configuraciones. Permite suscripciones (Observer pattern) para que elementos externos reaccionen a cambios específicos.
*   **RemoteController (`RemoteController.js`)**: Escucha eventos nativos de teclado y traduce códigos de botón físicos (Tizen remote) a strings lógicos unificados.
*   **FocusManager (`FocusManager.js`)**: Contiene la inteligencia geométrica para alternar estados de selección activa en elementos `.focusable`.

### Capa de Adaptación y Red (Adapters / APIs)
*   **StorageManager (`StorageManager.js`)**: Desacopla la persistencia de datos. Actualmente utiliza LocalStorage, pero permite cambiar a FileSystem u otra base de datos de Smart TV sin alterar el resto del código.
*   **DeviceManager (`DeviceManager.js`)**: Encapsula las propiedades de identificación del televisor. En PC, autogenera un DUID aleatorio persistente; en Tizen, invoca las librerías propietarias de Samsung.
*   **Player Facade (`Player.js`, `MockPlayer.js`, `AvplayManager.js`)**: La UI solo se comunica con la fachada de reproducción. Si el entorno es `web`, se utiliza una instancia de `<video>` HTML5 estándar; si es `tizen`, se utiliza el reproductor multimedia nativo `AVPlay`.

---

## 2. Flujo de Datos

El flujo de control de entrada y salida sigue un camino lineal:

```
[ Entrada de Hardware / Remoto ]
               │
               ▼
[ RemoteController (Traduce a Acción Lógica) ]
               │
               ├──────────────────────────────┐
               ▼                              ▼
  [ FocusManager (Mueve Foco) ]     [ Active Screen Controller ]
               │                              │
               ▼                              ▼
    [ Actualiza CSS Class ]          [ Ejecuta Acción / API ]
         (.focused)                           │
                                              ▼
                                    [ PortalClient / Storage ]
```

1.  **Entrada**: El control remoto presiona `SELECT` (Código 13) o el teclado presiona `ENTER`.
2.  **Traducción**: `RemoteController` captura la interrupción del navegador y emite un evento lógico `ENTER`.
3.  **Procesamiento de Foco**: El `FocusManager` recibe el evento. Si el foco está sobre una tarjeta de la Home (ej: la de *CONFIGURACIÓN*), ejecuta un `click()` virtual en el elemento enfocado.
4.  **Enrutamiento**: El callback asignado en la tarjeta de Home reacciona al evento `click` y solicita al `Router` navegar a la vista de configuración: `Router.navigate('settings')`.
5.  **Renderizado**: El `Router` limpia la vista anterior, carga el archivo `views/settings.html`, actualiza el DOM de la TV, actualiza el estado y le pasa la lista de nuevos elementos al `FocusManager` para reiniciar el ciclo.

---

## 3. Diferencias Técnicas entre Entornos (PC vs Tizen)

### Detección de Plataforma
La detección se maneja a nivel de bootstrapping analizando si el objeto `window.tizen` existe, además de evaluar el valor estático de `runtimeMode` en `app.config.js`.

### Manejo de Teclas Físicas
Tizen requiere registrar explícitamente ciertas teclas del control remoto (como los botones de reproducción de multimedia y el botón de información) con el gestor del televisor. `RemoteController` automatiza esta inscripción cuando detecta APIs nativas:
```javascript
window.tizen.tvinputkey.registerKey("MediaPlay");
```
Además, el botón de retorno o retroceso físico del control remoto Samsung tiene el KeyCode `10009`, que es interceptado y mapeado a `BACK` para disparar el flujo de retorno en la jerarquía de pantallas de la SPA.

### Reproductor de Video
AVPlay ofrece soporte para desencriptación por hardware de flujos DRM (Widevine, PlayReady) y soporta buffers optimizados de UHD/HDR que son invisibles en un navegador Chrome estándar. El adaptador `AvplayManager` implementa las llamadas a `prepareAsync` y eventos de flujo nativo, mientras que `MockPlayer` proporciona compatibilidad en PC utilizando un tag de video HTML5 limpio con streams de pruebas abiertos.

---

## 4. Políticas de Seguridad de Acceso a Dispositivo (Privacy Bounds)
Para cumplir con los estándares de seguridad de Tizen y las políticas de distribución de Samsung:
*   **DUID Público**: `DeviceManager` recupera exclusivamente el identificador de dispositivo estándar `webapis.productinfo.getDuid()`.
*   **No Falsificación**: No se intentan evadir llamadas nativas ni se falsifican seriales del sistema (`getSerialNumber()`) o direcciones MAC físicas de red, las cuales se consideran datos sensibles y restringidos en sistemas modernos de Tizen. En su lugar, el sistema se degrada de forma segura a simulaciones en navegadores no autorizados.

---

## 5. Arquitectura del Panel de Depuración (Debug Overlay)
*   **Creación Dinámica**: Cuando la propiedad `debug` está en true, el enrutador (`Router.js`) inyecta un nodo flotante `#tizen-debug-panel` en el DOM de la pantalla de TV activa.
*   **Actualización de Estado**: Este overlay recupera datos dinámicos provenientes directamente del `AppState` y del `DeviceManager`, mostrando la configuración del reproductor activo, disponibilidad de APIs Tizen y códigos de modelo de TV reales sin impactar el rendimiento gráfico de la UI.

