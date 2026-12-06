# Backlog Ejecutable SDD — Voxel Web Foundation

Estado: `[ ]` Pendiente | `[x]` Completada y verificada en Git

---

## ÉPICA 0: Andamiaje, Git, Compilador Estricto y Arnés de Pruebas
*Rama de trabajo: `main` (configuración base)*

- [x] **T0.1 — Inicialización de Repositorio Git e Higiene de Directorios**
  - **Acción:** Ejecutar `git init -b main`. Crear `.gitignore` (`node_modules/`, `dist/`, `coverage/`, `test-results/`, `playwright-report/`, `artifacts/`, `*.log`), `.editorconfig` y carpetas `src/{core,workers,renderer,game,ui}` y `tests/{unit,e2e}`.
  - **Verificación:** `git status` no lista archivos ignorados.
  - **Commit:** `chore(repo): initialize git repository and directory layout`

- [x] **T0.2 — Configuración de Vite + TypeScript Estricto**
  - **Acción:** Inicializar `package.json`, instalar `typescript`, `vite`, `three`, `@types/three`, `simplex-noise`. Configurar `tsconfig.json` con `target: "ES2022"`, `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, `isolatedModules: true`. Fijar `vite.config.ts` en puerto `5173` con `strictPort: true`. Crear scripts `dev`, `build` y `typecheck`.
  - **Verificación:** `npm run typecheck && npm run build` terminan con código `0`.
  - **Commit:** `chore(build): configure strict typescript and vite bundler`

- [x] **T0.3 — Arnés de Pruebas Unitarias con Vitest**
  - **Acción:** Instalar `vitest`. Crear `vitest.config.ts` apuntando a `tests/unit/**/*.test.ts` en entorno `node`. Añadir script `test:unit: "vitest run"`. Crear prueba semilla `tests/unit/sanity.test.ts`.
  - **Verificación:** `npm run test:unit` pasa en menos de 2 segundos.
  - **Commit:** `test(unit): setup vitest runner for core logic`

- [x] **T0.4 — Arnés E2E Playwright Optimizado para 16 GB RAM y RX 580**
  - **Acción:** Instalar `@playwright/test` e instalar únicamente el binario `chromium` (`npx playwright install chromium`). Configurar `playwright.config.ts`:
    - `testDir: './tests/e2e'`, `workers: 1`, `fullyParallel: false`, `retries: 0`.
    - `webServer`: levanta `npm run dev` en `http://localhost:5173` (`reuseExistingServer: true`).
    - `launchOptions.args`: detectar `process.platform === 'win32'` para pasar `--use-angle=d3d11` o Linux para `--use-angle=gl`, añadiendo `--ignore-gpu-blocklist`, `--enable-gpu-rasterization`.
  - **Acción extra:** Crear un `index.html` mínimo que inicialice un contexto `webgl2` de prueba y exponga `window.__VOXEL_TELEMETRY__` base, más `tests/e2e/webgl2-boot.spec.ts` comprobando que `webglVersion === 2` y 0 errores de consola. Crear script maestro `verify: "npm run typecheck && npm run test:unit && npm run build && npm run test:e2e"`.
  - **Verificación:** `npm run verify` en verde.
  - **Commit:** `test(e2e): configure single-worker playwright with hardware webgl2`

---

## ÉPICA 1: Núcleo Voxel Determinista (Zero-Three.js)
*Rama de trabajo: `feat/epic-1-voxel-core` -> Merge a `main` al cerrar T1.3*

- [x] **T1.1 — PRNG Determinista (`Mulberry32`) y Registro de Bloques (`BlockRegistry`)**
  - **Archivos:** `src/core/rng.ts`, `src/core/blocks.ts`, `tests/unit/blocks.test.ts`.
  - **Acción:** Implementar generador pseudoaleatorio determinista por semilla de 32 bits (prohibido usar `Math.random()`). Definir `BlockId` (`0..7`) y metadatos inmutables: nombre, `isSolid`, `isOpaque`, `isDestructible` (`Bedrock = false`), e índices de capa de textura (`topLayer`, `sideLayer`, `bottomLayer`).
  - **Verificación:** Tests unitarios comprueban determinismo exacto de secuencias con igual semilla y propiedades de los 8 bloques.
  - **Commit:** `feat(core): add deterministic mulberry32 rng and block registry`

- [x] **T1.2 — `VoxelChunk` (`Uint8Array`) y Matemática Euclidiana de Coordenadas**
  - **Archivos:** `src/core/coords.ts`, `src/core/chunk.ts`, `tests/unit/chunk-coords.test.ts`.
  - **Acción:** Implementar conversiones `worldToChunkCoord`, `worldToLocalCoord`, `chunkKey(cx, cz)` y clase `VoxelChunk` sobre `Uint8Array(65536)` con `getBlock`, `setBlock` y control de límites en `Y` (`< 0` devuelve `Bedrock`, `>= 64` devuelve `Air`).
  - **Verificación:** Tests unitarios exhaustivos en coordenadas negativas (`-1`, `-16`, `-17`), bordes (`0`, `15`, `63`) y tamaño exacto de buffer (`byteLength === 65536`).
  - **Commit:** `feat(core): implement flat Uint8Array chunk and euclidean coordinates`

- [x] **T1.3 — `WorldStore` y Extracción de Volumen con Padding (`18x64x18`)**
  - **Archivos:** `src/core/world-store.ts`, `tests/unit/world-store.test.ts`.
  - **Acción:** Implementar almacén de chunks en memoria (`Map<string, VoxelChunk>`), lectura/escritura global `getWorldBlock(wx, wy, wz)` / `setWorldBlock(wx, wy, wz, id)` que devuelve qué chunks vecinos (`±X`, `±Z`) fueron afectados si se edita un bloque en `localX === 0 | 15` o `localZ === 0 | 15`. Implementar `extractPaddedChunk(cx, cz): Uint8Array` (`18 * 64 * 18 = 20,736 bytes`) para alimentar al mallador sin costuras entre chunks.
  - **Verificación:** Tests unitarios verifican detección de invalidación de chunks colindantes en esquinas (hasta 3 chunks) y exactitud del volumen con padding. Merge a `main`.
  - **Commit:** `feat(core): implement world store and neighbor-aware padded extraction`

---

## ÉPICA 2: Terreno Procedural, Greedy Meshing y Pool de Web Workers
*Rama de trabajo: `feat/epic-2-meshing-workers` -> Merge a `main` al cerrar T2.3*

- [x] **T2.1 — Generador de Terreno Determinista y Árboles Procedurales**
  - **Archivos:** `src/core/terrain-generator.ts`, `tests/unit/terrain-generator.test.ts`.
  - **Acción:** Usando `simplex-noise` inicializado con `Mulberry32(seed)`, generar terreno FBM de 3 octavas: `y = 0` siempre `Bedrock`, capas profundas de `Stone`, 3 capas subsuperficiales de `Dirt`, superficie de `Grass` (o `Sand` en cotas bajas `y <= 18`) y colocación determinista de árboles (`Wood` + copa `Leaves`) evitando cortes en bordes de chunk mediante consulta de rejilla determinista.
  - **Verificación:** Tests unitarios comprueban que generar el mismo `(cx, cz, seed)` dos veces produce `Uint8Array` idénticos byte a byte y que `y = 0` es 100% `Bedrock`.
  - **Commit:** `feat(worldgen): implement seeded fbm terrain and deterministic trees`

- [x] **T2.2 — Algoritmo de Greedy Meshing + Ambient Occlusion por Vértice**
  - **Archivos:** `src/core/greedy-mesher.ts`, `tests/unit/greedy-mesher.test.ts`.
  - **Acción:** Implementar el mallador sobre el buffer `paddedVoxels` (`18x64x18`) para las 6 direcciones (`±X`, `±Y`, `±Z`):
    1. Descartar caras adyacentes a bloques opacos (*Face Culling*).
    2. Calcular **Vertex Ambient Occlusion** (`0..3` oclusores laterales/esquina por vértice).
    3. Fusionar celdas contiguas (**Greedy Meshing**) únicamente cuando coincidan tanto el `layerIndex` de textura como los 4 valores de Ambient Occlusion del quad (evitando artefactos de interpolación de sombra) y orientando la diagonal del quad según la anisotropía de AO.
    4. Emitir `positions`, `normals`, `uvs` (escalados `0..W` y `0..H` para repetición limpia en `DataArrayTexture`), `texLayers`, `colors` e `indices`.
  - **Verificación:** Tests unitarios validan:
    - Chunk vacío -> `0` triángulos.
    - 1 bloque aislado -> `12` triángulos (`24` vértices).
    - Bloque completamente rodeado por otros 6 bloques opacos -> `0` caras generadas para el bloque interior.
    - Capa plana de `16x16` bloques de piedra sin oclusores superiores -> cara `+Y` fusionada en **1 solo quad (`2` triángulos)** en lugar de `512` triángulos.
  - **Commit:** `perf(mesher): implement greedy meshing with vertex ambient occlusion`

- [x] **T2.3 — `WorkerPool` Fijo (3 Hilos) con Transferencia Zero-Copy**
  - **Archivos:** `src/workers/chunk.worker.ts`, `src/workers/worker-pool.ts`, `tests/unit/worker-pool.test.ts`.
  - **Acción:** Crear worker de Vite (`new Worker(new URL(...), { type: 'module' })`) que soporte dos comandos: `GENERATE_AND_MESH` y `REMESH_PADDED`, devolviendo todos los TypedArrays en la lista `transfer` (`buffer`) para coste cero de copia en RAM. Implementar `WorkerPool` con tamaño estricto `3`, cola FIFO con cancelación de trabajos obsoletos si el chunk salió del radio de visión.
  - **Verificación:** Test unitario de cola/concurrencia del despachador + `npm run build` confirmando que Vite empaqueta el worker sin errores. Merge a `main`.
  - **Commit:** `feat(workers): add 3-thread transferable worker pool for chunk pipeline`

---

## ÉPICA 3: Motor WebGL 2.0, `DataArrayTexture` y Ciclo de Vida en VRAM
*Rama de trabajo: `feat/epic-3-webgl2-renderer` -> Merge a `main` al cerrar T3.3*

- [x] **T3.1 — Texturas Pixel-Art Procedurales en `THREE.DataArrayTexture`**
  - **Archivos:** `src/renderer/texture-array.ts`, `src/renderer/chunk-material.ts`.
  - **Acción:** Generar de forma procedural (con ruido determinista pixel-art `16x16` RGBA) las capas de textura para Bedrock, Stone, Dirt, Grass Top, Grass Side, Sand, Wood Bark, Wood Top y Leaves. Empaquetarlas en un único `THREE.DataArrayTexture(data, 16, 16, layerCount)` con `NearestFilter`, `RepeatWrapping` y un `ShaderMaterial` GLSL ES 3.0 (`glslVersion: THREE.GLSL3`) ligero que aplique luz direccional solar, luz hemisférica ambiental, AO por vértice, niebla de distancia y muestreo `texture(uTextureArray, vec3(vUv, vLayer))`.
  - **Verificación:** `npm run typecheck && npm run build`.
  - **Commit:** `feat(renderer): build glsl3 DataArrayTexture shader without uv bleeding`

- [x] **T3.2 — Escena WebGL 2.0, `ChunkMeshManager` y Prevención de Fugas de VRAM**
  - **Archivos:** `src/renderer/voxel-renderer.ts`, `src/renderer/chunk-mesh-manager.ts`.
  - **Acción:** Configurar `WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })`, cielo celeste con niebla sincronizada al radio de dibujado. En `ChunkMeshManager`: crear/reemplazar `THREE.BufferGeometry` con atributos `position`, `normal`, `uv`, `aTexLayer`, `color` y ejecutar **siempre** `oldGeometry.dispose()` al actualizar o descargar un chunk. Si un chunk tiene `vertexCount === 0`, no crear `THREE.Mesh`.
  - **Verificación:** Prueba de estrés unitaria/integración que actualiza y elimina 100 chunks verificando que el contador de geometrías no crece indefinidamente.
  - **Commit:** `feat(renderer): implement chunk mesh lifecycle with strict vram disposal`

- [x] **T3.3 — Streaming Dinámico de Chunks por Prioridad Radial y Telemetría**
  - **Archivos:** `src/game/chunk-streamer.ts`, `src/main.ts`, `tests/e2e/world-render.spec.ts`.
  - **Acción:** Cargar chunks en espiral desde la posición del jugador hasta `renderDistance = 6`, descargando los que superen `renderDistance + 2`. Conectar `window.__VOXEL_TELEMETRY__` con métricas reales (`renderer.info.render.calls`, `renderer.info.memory.geometries`, FPS suavizado).
  - **Verificación:** Prueba Playwright abre `localhost:5173`, espera a que `loadedChunks >= 49`, comprueba que el canvas central no es de un solo color uniforme, `drawCalls <= 180` y `0` errores WebGL. Merge a `main`.
  - **Commit:** `feat(streaming): add radial chunk streaming and live gpu telemetry`

---

## ÉPICA 4: Jugador en Primera Persona, Físicas AABB y Edición DDA
*Rama de trabajo: `feat/epic-4-gameplay-physics` -> Merge a `main` al cerrar T4.3*

- [x] **T4.1 — `InputManager` (Pointer Lock, Teclado y Hotbar)**
  - **Archivos:** `src/game/input-manager.ts`, `tests/unit/input-manager.test.ts`.
  - **Acción:** Capturar `PointerLock`, rotación `yaw`/`pitch` (limitando `pitch` a `±89.9°`), teclas `WASD`, `Space` (salto), `ShiftLeft` (sprint), rueda del ratón y teclas `1..7` para bloque activo. Limpiar todos los estados de teclas presionadas en eventos `blur` y `pointerlockchange` para evitar que el jugador camine solo al salir con `Esc` o `Alt+Tab`.
  - **Verificación:** Tests unitarios simulando eventos de teclado, límites de cabeceo (`pitch`) y reseteo en `blur`.
  - **Commit:** `feat(input): implement pointer-lock camera and input state manager`

- [x] **T4.2 — Motor de Físicas AABB por Ejes Separados y Spawning Seguro**
  - **Archivos:** `src/core/aabb-physics.ts`, `tests/unit/aabb-physics.test.ts`.
  - **Acción:** Implementar física del jugador en `src/core/` (desacoplada de Three.js): gravedad `-28 m/s²`, impulso de salto `9.2 m/s`, fricción horizontal, y resolución AABB contra `WorldStore` eje por eje (`Y` detectando `onGround`, luego `X`, luego `Z` con `EPSILON = 1e-4`). Añadir rutina de *Safe Spawn* que coloque al jugador sobre el bloque más alto en `(0, 0)` una vez cargado el chunk central.
  - **Verificación:** Tests unitarios comprueban que el jugador: (1) cae hasta aterrizar exactamente sobre `y + 1`, (2) no atraviesa paredes al correr en diagonal contra una esquina, (3) no puede saltar de nuevo en el aire (`!onGround`).
  - **Commit:** `feat(physics): add deterministic axis-separated aabb voxel physics`

- [x] **T4.3 — Raycasting Voxel DDA, Wireframe Selector y Edición Instantánea**
  - **Archivos:** `src/core/dda-raycast.ts`, `src/renderer/block-highlight.ts`, `tests/unit/dda-raycast.test.ts`.
  - **Acción:** Implementar algoritmo Amanatides & Woo en `dda-raycast.ts` devolviendo coordenadas del bloque impactado y la normal entera de la cara (`hitNormal`). Renderizar cubo `LineSegments` ligeramente expandido (`1.004`) sobre el bloque apuntado.
    - **Clic izquierdo:** Destruye el bloque si es destructible (`id !== Bedrock`).
    - **Clic derecho:** Coloca el bloque seleccionado en `hitPos + hitNormal` **solo si** el nuevo bloque no intersecta el AABB actual del jugador (para evitar auto-enterrarse).
    - **Remallado inmediato:** Al editar un bloque, remallar de forma síncrona o prioritaria el chunk actual (y vecinos si es borde) para respuesta visual en el siguiente fotograma (`< 16 ms`).
  - **Verificación:** Tests unitarios para DDA en los 6 ejes y diagonales + prevención de colocación sobre el cuerpo del jugador. Merge a `main`.
  - **Commit:** `feat(gameplay): add dda voxel raycasting and instant block interaction`

---

## ÉPICA 5: HUD, Persistencia Delta (`IndexedDB`) y Certificación Local
*Rama de trabajo: `feat/epic-5-hud-persistence-qa` -> Merge a `main` y Tag `v0.1.0`*

- [x] **T5.1 — HUD Minimalista, Hotbar Visual y Panel de Depuración (`F3`)**
  - **Archivos:** `src/ui/hud.ts`, `src/ui/styles.css`.
  - **Acción:** Construir superposición HTML/CSS sin impacto en FPS: cruceta central, *Hotbar* inferior de 7 ranuras mostrando icono/color del bloque y tecla activa, pantalla inicial "Haz clic para jugar / Controles" al no tener Pointer Lock, botón para reiniciar mundo/cambiar semilla, y panel conmutable con `F3` mostrando coordenadas, chunk actual, bloque apuntado, FPS, Draw Calls y geometrías en GPU.
  - **Verificación:** `npm run build` y comprobación de tipos sin errores.
  - **Commit:** `feat(ui): implement crosshair, interactive hotbar and f3 debug overlay`

- [x] **T5.2 — Persistencia Ligera por Deltas en `IndexedDB`**
  - **Archivos:** `src/game/world-storage.ts`, `tests/unit/world-storage.test.ts`.
  - **Acción:** Guardar en `IndexedDB` la semilla del mundo, posición del jugador y un mapa compacto de **deltas por chunk** (únicamente los bloques modificados por el jugador respecto a la generación procedural). Al cargar un chunk en `ChunkStreamer`, aplicar sus deltas guardados antes de enviarlo al `WorkerPool`. Añadir debounce de `500 ms` en escrituras a disco para cuidar el SSD.
  - **Verificación:** Tests unitarios de fusión `terreno procedural + mapa de deltas` y serialización.
  - **Commit:** `feat(storage): persist player edits via compact indexeddb chunk deltas`

- [x] **T5.3 — Suite E2E Completa, Auditoría Visual (`/browser`) y Release `v0.1.0`**
  - **Archivos:** `tests/e2e/gameplay-persistence.spec.ts`.
  - **Acción:**
    1. Escribir prueba E2E que inicie el juego, verifique `fps >= 50` en entorno automatizado, rompa un bloque mediante API/clic simulado, recargue la página (`page.reload()`) y confirme que el bloque sigue roto gracias a `IndexedDB`, guardando captura en `artifacts/v0.1.0-verified.png`.
    2. Levantar el servidor local y usar el subagente `/browser` de Antigravity para inspeccionar visualmente el horizonte, sombras AO en esquinas de bloques, ausencia de costuras entre chunks y legibilidad del HUD.
    3. Ejecutar `npm run verify`. Hacer merge final a `main` y crear tag anotado `git tag -a v0.1.0 -m "Solid Voxel Web Foundation"`.
  - **Verificación:** `npm run verify` 100% en verde, `git status` limpio y tag `v0.1.0` creado.
  - **Commit:** `test(release): add full persistence e2e suite and certify v0.1.0`

---

## ÉPICA 6: Modernización Visual AAA (Estilizado Vibrante + Sombras + Ciclo Día/Noche)
*Rama de trabajo: `feat/epic-6-aaa-visual-modernization` -> Merge a `main` y Tag `v0.2.0` al cerrar T6.4*

- [x] **T6.1 — Ciclo Dinámico Día/Noche (`src/core/day-night.ts`) y Cúpula Celeste (`src/renderer/sky-dome.ts`)**
  - **Archivos:** `src/core/day-night.ts`, `src/renderer/sky-dome.ts`, `src/renderer/voxel-renderer.ts`, `src/renderer/chunk-material.ts`, `src/main.ts`, `tests/unit/day-night.test.ts`.
  - **Acción:** Implementar cálculo determinista del ciclo solar/lunar en `src/core/` (amanecer, mediodía, tarde dorada, atardecer, noche), cúpula celeste GLSL3 con gradiente cenit/horizonte, disco solar/lunar y estrellas nocturnas, niebla atmosférica sincronizada al color del horizonte y avance continuo en el bucle principal (comenzando en tarde dorada/mediodía vibrante `0.42` + `setTimeOfDay` en `__VOXEL_API__`).
  - **Verificación:** `npm run verify` en verde con tests unitarios de `day-night.ts`.
  - **Commit:** `feat(visuals): add dynamic day-night cycle and procedural sky dome`

- [x] **T6.2 — Sombras Suaves en Tiempo Real (`ShadowPass` + PCF 4-tap)**
  - **Archivos:** `src/renderer/shadow-pass.ts`, `src/renderer/chunk-material.ts`, `src/renderer/chunk-mesh-manager.ts`, `src/renderer/voxel-renderer.ts`, `tests/unit/shadow-pass.test.ts`.
  - **Acción:** Implementar pase de sombra ortográfico con `DepthTexture` (`1536x1536`), *texel snapping* alrededor de la cámara para cero parpadeo, renderizado de profundidad acotado a chunks cercanos al jugador y muestreo PCF 4-tap suave en `chunk-material.ts` con desvanecimiento en bordes.
  - **Verificación:** `npm run verify` en verde y tests unitarios de frustum/texel snapping.
  - **Commit:** `feat(shadows): add texel-snapped orthographic shadow pass with pcf filtering`

- [x] **T6.3 — Iluminación Estilizada Vibrante, Micro-Variación de Terreno y Antialiasing**
  - **Archivos:** `src/renderer/chunk-material.ts`, `src/renderer/voxel-renderer.ts`, `src/renderer/texture-array.ts`.
  - **Acción:** Activar `antialias: true` en `WebGLRenderer`, ajustar `toneMappingExposure`, añadir luz de rebote estilizada, Rim/Fresnel sutil en siluetas, contraste de AO optimizado, niebla atmosférica por altura/distancia y micro-variación cromática por coordenada de mundo para romper repetición en terreno.
  - **Verificación:** `npm run verify` en verde.
  - **Commit:** `feat(lighting): upgrade stylized vibrant lighting, terrain variation and aa`

- [ ] **T6.4 — Certificación Visual AAA (`/browser`), Suite E2E y Release `v0.2.0`**
  - **Archivos:** `tests/e2e/visual-aaa.spec.ts`, `specs/02-TASKS.md`.
  - **Acción:** Escribir prueba E2E que verifique sombras proyectadas reales (diferencia lumínica bajo árboles/bloques), transiciones de ciclo día/noche (`setTimeOfDay`), `drawCalls <= 180` en pase principal, `0` errores WebGL y captura en `artifacts/v0.2.0-verified.png`. Inspeccionar visualmente con `/browser`, hacer merge a `main` y crear tag `v0.2.0`.
  - **Verificación:** `npm run verify` 100% en verde, `git status` limpio y tag `v0.2.0` creado.
  - **Commit:** `test(release): certify epic 6 aaa visuals and release v0.2.0`
