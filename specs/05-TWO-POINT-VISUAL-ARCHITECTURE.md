# Software Design Document (SDD): Rediseño Visual "Planta Ilustrada" (Vista 3/4) v0.4.0

> **Referencia Estética:** Maqueta corporativa luminosa estilo *Planta Ilustrada* (inspirada en la claridad arquitectónica y vista 3/4 tipo maqueta de *Two Point Hospital*, con identidad propia empresarial ARL SURA).
> **Base Técnica:** `E:\JUEGOS ANTIGRAVITY` (`three` 0.187.0, `meshoptimizer`, `postprocessing`, `vite-plugin-pwa`, Blender 5.2.2 LTS, `gltf-transform` 4.5.1).

---

## 1. Principio Arquitectónico Fundamental
1. **`WorldStore` y `FloorLayerStore` siguen siendo la única fuente de verdad lógica:**
   - Toda colisión AABB, caminabilidad (`walkability`), raycasting de selección, peligros, controles 5S, puntaje, misiones y sincronización con el servidor de torneos (`server/tournament-server.mjs`) permanecen en `src/core/` en TypeScript puro (Zero-Three.js, Zero-DOM).
   - La nueva capa visual en `src/renderer/` y los modelos en `public/models/` representan fielmente la grilla lógica de `WorldStore` sin alterar sus invariantes matemáticos.
2. **Presupuesto Estricto de Rendimiento y Peso:**
   - **Peso de entrega web (`dist/` incluyendo `public/models/`):** $\le 10\text{ MB}$ (objetivo para `public/models/`: $\le 4\text{ MB}$ tras compresión `meshopt` con `gltf-transform`).
   - **Draw calls por fotograma (pase principal):** $\le 180$ gracias a `THREE.InstancedMesh` para piezas repetidas (pisos, paredes, estanterías, árboles, cajas).
   - **Fluidez:** $\ge 60\text{ FPS}$ en PC (RX 580 / WebGL 2.0) y $\ge 30\text{ FPS}$ en móvil Android (desactivando `EffectComposer` y reduciendo sombra a `1024x1024` según `DeviceProfile`).

---

## 2. Sistema Unificado de Iluminación (`src/renderer/lighting-rig.ts`)
Erradica de raíz el bug de NPCs y peligros negros unificando el mundo voxel y los modelos PBR bajo un único estado lumínico:
- **IBL Procedural:** `PMREMGenerator.fromScene(new RoomEnvironment(), 0.04)` asignado a `scene.environment` (`environmentIntensity = 0.85`) sin descargas externas.
- **Luces Three.js Compartidas:**
  - `THREE.HemisphereLight` (cielo/rebote de suelo cálido) sincronizada con `DayNightState`.
  - `THREE.DirectionalLight` (luz solar/lunar) con sombras suaves `PCFSoftShadowMap` (`2048x2048` en desktop, `1024x1024` en móvil) centradas dinámicamente alrededor del jugador.
  - Iluminación de acento interior (`PointLight` / emisivos cálidos en lámparas cuando `nightShift === true`, con oscuridad localizada en luminarias fundidas `LuminaireOff`).
- **Sincronización con Terreno Exterior:** `chunk-material.ts` lee sus uniformes del mismo `LightingRig` / `DayNightState`.
- **Post-procesado Selectivo (solo `desktop`):** `EffectComposer` (`postprocessing`) con `RenderPass` + `BloomEffect` (umbral alto `0.92` solo para luminarias/alertas) + `SMAAEffect` para bordes limpios. En móvil se omite `EffectComposer` y se renderiza directo con MSAA nativo.

---

## 3. Cámara 3/4 Diorama y Recorte Dinámico de Paredes (`src/renderer/diorama-camera.ts`, `src/renderer/facility-renderer.ts`)
- **Cámara 3/4 Cercana de Seguimiento:**
  - Sigue suavemente la posición del personaje del jugador a distancia configurable (`8.5 m` a `16.0 m`, por defecto `11.5 m`), inclinación `~46°`, FOV `42°`.
  - Ángulo base diagonal (`Math.PI * 0.25`, `45°`) con rotación en pasos de `90°` (`Q`/`R` o botón táctil "Rotar Vista") para inspeccionar detrás de estanterías o máquinas sin perder orientación.
- **Cutaway Estilo *Two Point Hospital*:**
  - **Techos abiertos en vista 3/4:** Las cubiertas opacas se omiten en las salas activas (sustituidas por cornisas limpias en el borde superior de cada muro y claraboyas/cerchas sugeridas en bordes) para mantener visibilidad clara del piso, muebles y compañeros.
  - **Paredes frontales recortadas dinámicamente:** Cada segmento de pared de la maqueta conoce su orientación (`N/S/E/O` respecto al perímetro de sala). Cuando un muro se interpone entre el vector cámara$\to$jugador (producto punto positivo hacia la cámara y delante del jugador), cambia su instancia visual a **zócalo bajo (`0.55 m`)** con tapa limpia superior, mientras los muros traseros permanecen en **altura completa (`2.65 m`)** mostrando zócalo de color por zona, carteles SST, relojes, ventanas con marco y puertas.
- **Controles Intuitivos Híbridos (sin trampa de Pointer Lock):**
  - **PC:** `WASD`/Flechas mueven relativo a la vista 3/4; ratón libre sobre pantalla resalta la celda/peligro bajo el cursor; **Clic Izquierdo** usa la herramienta seleccionada (`1-7`) si está cerca (`<= 3.2 m`) o camina hacia la celda si se hace clic en el piso libre; **Clic Derecho** o `E` inspecciona (tarjeta GTC 45); rueda del ratón hace zoom; `Q`/`R` rota 90°.
  - **Móvil:** Palanca izquierda mueve relativo a la cámara; toque directo en el piso o botón `Usar`/`Inspeccionar`/`Saltar`/`Correr`/`Rotar` sin pelear con giro manual de cámara.

---

## 4. Navegación Determinista A* y Personajes Animados (`src/core/npc/`, `src/renderer/npc-renderer.ts`, `src/renderer/player-renderer.ts`)
- **Navegación Segura (`src/core/npc/pathfinding.ts`, `src/core/npc/cell-reservation.ts`):**
  - Interfaz pura `WalkabilityGrid` derivada de `WorldStore` (sólido abajo, 2 celdas libres encima, libre de estantes/escritorios/máquinas).
  - Búsqueda de ruta `findGridPath()` mediante A* en 8 direcciones sin cortar esquinas (`corner-cutting` prohibido).
  - Reserva determinista de celda siguiente por prioridad de `npc.id` para evitar colisiones entre compañeros.
  - Validador `validateFacilityWaypoints()` ejecutado al cargar la planta y cubierto por tests unitarios: garantiza que ningún waypoint cae dentro de muros, estanterías ni maquinaria.
- **Avatar del Jugador y Compañeros 3D:**
  - Basados en `kenney/3d/mini-characters` (CC0, esqueleto con 32 animaciones integradas: `idle`, `walk`, `sprint`, `jump`, `die`/`fall`, `pick-up`, `interact-right`), normalizados en Blender a `1.70 m` con materiales PBR iluminados, **casco SST y chaleco reflectivo** codificado por zona (SURA corporativo azul/aguamarina para jugador, naranja Bodega, azul Oficina, amarillo Taller).
  - **Íconos flotantes sobre NPCs (`THREE.Sprite`):** insignia clara sobre la cabeza indicando estado (`Trabajando`, `Con prisa / Riesgo`, `¡Caída!`).

---

## 5. Pipeline de Assets Blender 5.2.2 + CC0 (`scripts/build_assets.py` -> `public/models/`)
Los assets fuente en `assets-src/cc0/` (excluidos de Git y del bundle `dist/`) se procesan con un único script reproducible de Blender 5.2.2 + `gltf-transform optimize --compress meshopt`:
1. **Normalización de CC0 (Kenney / KayKit):** escala métrica real (`1 celda = 1 m`), origen en base (`y = 0`), conversión de materiales `unlit` a `Principled BSDF` satinado/mate con texturas empaquetadas en el GLB y sombra de contacto suave.
2. **Piezas Arquitectónicas Modulares Blender:** muros por zona (`induccion` aguamarina SURA, `bodega` naranja industrial, `oficina` azul SURA, `taller` amarillo seguridad) en versión **alta (`2.65 m`)**, **zócalo recortado (`0.55 m`)**, **ventana con vidrio** y **marco de puerta**, más pisos texturizados (pasto con franjas de corte, concreto pulido, cerámica ajedrezada de oficina, piso epóxico de taller).
3. **Props SST de Autoría en Blender:** señal tipo tijera amarilla con pictograma, extintor rojo con manguera y soporte, juego de 4 canecas Res. 2184 (blanca/negra/verde/roja), kit antiderrames (balde + absorbentes), estantería industrial de 3 niveles con vigas naranja, torno/máquina de taller, tablero de herramientas y carteles SST enmarcados.
4. **Peligros Procedurales Orgánicos (`src/renderer/floor-layer-mesh.ts`):** charcos irregulares con brillo húmedo, aceite oscuro iridiscente, café con vaso caído, cables/mangueras curvos `TubeGeometry` con conector, plástico translúcido arrugado, virutas metálicas brillantes, tapete con esquina levantada, rejilla abierta hundida y controles 3D (canaleta, cinta amarilla 5S, bandeja de goteo).

---

## 6. Compatibilidad de Pruebas y Contratos Existentes
- Se conservan intactos `window.__VOXEL_TELEMETRY__` (`ready`, `webglVersion`, `loadedChunks`, `drawCalls <= 180`, `triangles`, `gpuGeometries`, `playerPos`, `targetedBlock`) y `window.__VOXEL_API__` (`breakBlockAt`, `placeBlockAt`, `getBlockAt`, `flushStorage`, `setTimeOfDay`, `getSstState`, `inspectCurrent`, `useToolCurrent`).
- El terreno exterior sigue generando chunks alrededor de la planta (suavizado en planicie verde/colinas suaves en torno al patio para evitar bloqueos o paredes rocosas atravesando la entrada) y las pruebas de persistencia `IndexedDB` siguen pasando al 100 %.
