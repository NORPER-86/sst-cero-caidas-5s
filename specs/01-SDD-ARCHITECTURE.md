# Software Design Document (SDD): Voxel Web Foundation v0.1.0

## 1. Stack Tecnológico Fijo
- **Lenguaje y Bundler:** TypeScript 5.x (`strict: true`, `noUncheckedIndexedAccess: true`) + Vite 6.x.
- **Motor Gráfico:** `three` (WebGL 2.0 puro, sin wrappers de React ni motores físicos externos pesados).
- **Ruido Procedural:** `simplex-noise` (determinista mediante PRNG con semilla numérica `Mulberry32`).
- **Persistencia Local:** `IndexedDB` nativa (almacenamiento de deltas por chunk).
- **Testing:** `vitest` (entorno `node` para núcleo matemático) + `@playwright/test` (validación WebGL2 y FPS en local).

## 2. Arquitectura en 4 Capas Desacopladas
1. **`src/core/` (Zero-DOM, Zero-Three.js):** Matemática voxel, coordenadas euclidianas, registro de bloques, estructura `VoxelChunk`, colisiones AABB, Raycasting DDA y algoritmo Greedy Meshing. Debe poder ejecutarse al 100% en Node.js bajo Vitest.
2. **`src/workers/` (Multithreading):** Pool fijo de 3 Web Workers dedicados a generación de terreno y construcción de geometría tipada usando `Transferable` (`ArrayBuffer` zero-copy).
3. **`src/renderer/` (Capa WebGL 2.0):** Gestión de escena Three.js, Texture Array procedural con `NearestFilter`, un único material compartido por todos los chunks opacos y reciclaje/liberación estricta de VRAM (`geometry.dispose()`).
4. **`src/game/` y `src/ui/` (Orquestación):** Bucle principal con *fixed timestep* para físicas, `InputManager` (Pointer Lock), persistencia `IndexedDB`, HUD HTML/CSS y objeto global `window.__VOXEL_TELEMETRY__`.

## 3. Contratos de Datos e Invariantes Matemáticos

### 3.1 Dimensiones y Memoria del Chunk
- `CHUNK_SIZE_X = 16`, `CHUNK_SIZE_Y = 64`, `CHUNK_SIZE_Z = 16` (65,536 bloques por chunk).
- Almacenamiento plano: `Uint8Array(65536)` -> exactamente **64 KB por chunk** en RAM.
- Fórmula de índice lineal invariante:
  `index = (y * CHUNK_SIZE_Z + z) * CHUNK_SIZE_X + x`
- Conversión Mundo -> Chunk y Local (División Euclidiana obligatoria para soportar coordenadas negativas sin espejo en `0`):
  - `chunkX = Math.floor(worldX / 16)`
  - `localX = ((worldX % 16) + 16) % 16`

### 3.2 Registro de Bloques (`BlockId`)
- `0`: Air (transparente, no sólido)
- `1`: Bedrock (indestructible, sólido, `y = 0`)
- `2`: Stone (sólido)
- `3`: Dirt (sólido)
- `4`: Grass (sólido, texturas diferenciadas: cara superior verde, laterales tierra+borde verde, inferior tierra)
- `5`: Sand (sólido)
- `6`: Wood / Log (sólido, corteza lateral y anillos arriba/abajo)
- `7`: Leaves (sólido, textura de follaje)

### 3.3 Contrato de Mensajes del Web Worker (Zero-Copy)
```ts
export interface MeshWorkerRequest {
  jobId: number;
  chunkX: number;
  chunkZ: number;
  /** Incluye el chunk central y los 4 bordes adyacentes (18x64x18) para calcular caras de borde y Ambient Occlusion sin costuras */
  paddedVoxels: Uint8Array;
}

export interface MeshWorkerResponse {
  jobId: number;
  chunkX: number;
  chunkZ: number;
  positions: Float32Array; // [x, y, z, ...]
  normals: Float32Array;   // [nx, ny, nz, ...]
  uvs: Float32Array;       // [u, v, ...] ajustados para repetición en Greedy Meshing
  texLayers: Float32Array; // [layerIndex, ...] atributo de capa para DataArrayTexture
  colors: Float32Array;    // [r, g, b, ...] Ambient Occlusion horneado por vértice (4 niveles)
  indices: Uint32Array;    // Triángulos indexados CCW
  vertexCount: number;
  triangleCount: number;
}
```
*Regla crítica de Greedy Meshing + Texturas:* Para permitir que un quad fusionado de tamaño `W x H` repita su textura pixel-art sin estirarse ni sangrar hacia bloques vecinos del Atlas, usa un **`DataArrayTexture` (WebGL 2.0 `sampler2DArray`)** de `16x16xN` capas con `RepeatWrapping` y `NearestFilter`, pasando el `layerIndex` de textura como atributo por vértice (`aTexLayer`). Esto aprovecha nativamente WebGL 2.0 en la RX 580, elimina el *texture bleeding* para siempre y reduce cada chunk a **1 solo Draw Call**.

### 3.4 Físicas del Jugador e Interacción
- **AABB del jugador:** Ancho `0.6`, Alto `1.8`, Profundidad `0.6`. Altura de ojos: `1.62` desde los pies.
- **Paso de simulación fijo:** `FIXED_DT = 1 / 60` s, con acumulador acotado a `MAX_FRAME_DT = 0.05` s para evitar túneles si hay un tirón de carga.
- **Resolución de colisiones:** Barrido discreto independiente por eje en orden `Y -> X -> Z`.
- **Raycasting DDA:** Algoritmo exacto de Amanatides & Woo con distancia máxima `6.0` unidades. Prohibido usar `THREE.Raycaster` contra mallas trianguladas (es lento e impreciso).

### 3.5 Contrato de Telemetría para Pruebas Automatizadas
El cliente expondrá en todo momento `window.__VOXEL_TELEMETRY__`:
```ts
export interface VoxelTelemetry {
  ready: boolean;
  webglVersion: 2 | 1 | 0;
  rendererInfo: string;
  fps: number;
  frameTimeMs: number;
  loadedChunks: number;
  drawCalls: number;
  triangles: number;
  gpuGeometries: number;
  playerPos: [number, number, number];
  targetedBlock: { x: number; y: number; z: number; id: number } | null;
}
```

## 4. Presupuestos de Rendimiento (SLAs Locales)
- **FPS en RX 580 (`renderDistance = 6`, 169 chunks activos):** Mayor o igual a 60 FPS sostenidos (`frameTimeMs` menor que 16.6 ms).
- **Draw Calls por fotograma:** Menor o igual a 180.
- **Fugas de VRAM:** Tras moverse 200 bloques y descargar chunks antiguos, `gpuGeometries` debe mantenerse proporcional a `loadedChunks` (tolerancia máxima +2 por highlight/cielo).

### 3.6 Modernización Visual AAA (Estilo Estilizado Vibrante + Sombras + Ciclo Día/Noche)
- **Ciclo Día/Noche (`src/core/day-night.ts`, Zero-Three.js):**
  - `evaluateDayNightCycle(timeOfDay: number): DayNightState` con `timeOfDay` normalizado `[0, 1)` (`0.25` amanecer, `0.5` mediodía, `0.75` atardecer, `0.0` medianoche) y `DEFAULT_DAY_DURATION_SECONDS = 240`.
  - Calcula de forma pura dirección solar/lunar unitaria, intensidades y paletas estilizadas (`skyZenithColor`, `skyHorizonColor`, `sunColor`, `skyAmbientColor`, `groundAmbientColor`, `fogColor`, `starIntensity`).
- **SkyDome Procedural (`src/renderer/sky-dome.ts`):**
  - Esfera invertida (`BackSide`, `depthWrite: false`, `frustumCulled: false`) con shader GLSL3 que renderiza gradiente cenit-horizonte, disco solar con halo, disco lunar y estrellas nocturnas sin texturas externas.
- **Sombras Suaves en Tiempo Real (`src/renderer/shadow-pass.ts`):**
  - Pase de sombra ortográfico de cascada única (`WebGLRenderTarget` con `THREE.DepthTexture` `1536x1536`, radio `48` bloques alrededor de la cámara).
  - *Texel Snapping* en espacio de luz para evitar *shadow shimmering* al caminar.
  - Muestreo PCF 4-tap en `chunk-material.ts` con desvanecimiento radial suave al borde del frustum de sombra y sesgo dependiente de la normal (`normalBias`).
  - Solo los chunks dentro del radio de sombra se renderizan en el pase de profundidad, manteniendo el presupuesto de `<= 180` draw calls en el pase principal y `>= 60 FPS` en RX 580 / gama media.
- **Iluminación Estilizada Vibrante y Antialiasing (`src/renderer/chunk-material.ts`, `src/renderer/voxel-renderer.ts`):**
  - `WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })` para bordes limpios sin pases pesados de post-procesado.
  - Shader GLSL3 con luz direccional + hemisférica dinámica, rebote cálido/frío, Rim/Fresnel sutil en siluetas, contraste AO mejorado y micro-variación cromática por coordenada de mundo (`vWorldPos`).
  - `window.__VOXEL_API__` expone `setTimeOfDay(t: number)` para verificación determinista de fases día/noche en E2E.
