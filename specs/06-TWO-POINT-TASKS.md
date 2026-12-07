# Backlog Ejecutable SDD — Transformación Visual "Planta Ilustrada" (Vista 3/4)

Estado: `[ ]` Pendiente | `[x]` Completada y verificada con Quality Gate (`typecheck`, `test:unit`, `build`, `test:e2e`)

---

## FASE 1: Pipeline de Assets Blender 5.2.2 + CC0 (`scripts/build_assets.py` -> `public/models/`)
- [x] **T13.1 — Script Reproducible de Blender y Catálogo Normalizado (`public/models/`)**
  - Crear `scripts/build_assets.py` para generar/normalizar con Blender 5.2.2 LTS y comprimir con `gltf-transform --compress meshopt`:
    - Muros modulares por zona (altos `2.65 m`, recortados `0.55 m`, con ventana, marcos de puerta) y carteles/relojes SST.
    - Mobiliario CC0 Kenney normalizado (`desk`, `chair_desk`, `computer_screen`, `potted_plant`, `bookcase`, `bench`, `coffee_machine`, `fridge`, `cardboard_box`, `pallet`, `conveyor`, `delivery_truck`, árboles/arbustos `nature`).
    - Props SST diseñados en Blender (estantería industrial 3 niveles, máquina taller, extintor, 4 canecas Res. 2184, señal tijera, kit antiderrames, tablero de herramientas).
    - Personajes `kenney/3d/mini-characters` normalizados a `1.70 m` con sus 32 animaciones intactas + modelos separados de casco SST y chaleco reflectivo.
  - Verificar peso total de `public/models/` $\le 6\text{ MB}$ y cero errores con `gltf-transform validate`.

## FASE 2: Iluminación Unificada y Navegación Segura A* (Erradicación de Bugs Raíz)
- [x] **T13.2 — `LightingRig` Unificado + Sombras Suaves + `RoomEnvironment` (`src/renderer/lighting-rig.ts`)**
  - Conectar `PMREMGenerator(RoomEnvironment)`, `HemisphereLight`, `DirectionalLight` con sombras suavizadas y `chunk-material.ts` bajo un mismo ciclo día/noche y turno nocturno.
  - Añadir soporte opcional de `EffectComposer` (`postprocessing`: `BloomEffect` + `SMAAEffect`) solo en perfil `desktop`.
- [x] **T13.3 — Pathfinding A*, Reserva de Celdas y Validador de Waypoints (`src/core/npc/`)**
  - Implementar `src/core/npc/pathfinding.ts`, `src/core/npc/cell-reservation.ts` y actualizar `npc-system.ts` + `scene-loader.ts` para garantizar cero traspaso de paredes/estanterías/máquinas, más tests unitarios exhaustivos.

## FASE 3: Cámara 3/4 Diorama, Cutaway de Paredes y Escena Maestra Estilo Foto
- [x] **T13.4 — Cámara 3/4 Cercana (`diorama-camera.ts`), Controles Híbridos y Click-to-Move**
  - Reemplazar bloqueo obligatorio de Pointer Lock por cursor libre con hover de celda, clic-para-caminar / usar herramienta, `WASD`/Flechas relativos a la cámara, zoom con rueda, rotación 90° (`Q`/`R` y botón táctil).
- [x] **T13.5 — `FacilityRenderer` Modular + Cutaway Dinámico + Paisaje Exterior**
  - Cargar los GLBs de `public/models/` con `GLTFLoader` + `MeshoptDecoder` e `InstancedMesh` (`drawCalls <= 180`), implementar recorte dinámico de muros frontales a `0.55 m`, ocultar techos de salas activas, poblar Inducción, Bodega, Oficina, Taller y Patio exterior (césped en franjas, árboles, cerco, camión en muelle, parqueadero, colinas suaves).
  - Suavizar el terreno procedural exterior alrededor de la planta para que el entorno se integre armoniosamente sin muros de tierra bloqueando la vista.

## FASE 4: Jugador 3D, NPCs Animados, Peligros Orgánicos y Pulido UI/UX
- [x] **T13.6 — `PlayerRenderer` y `NpcRenderer` Animados + Íconos Flotantes**
  - Reemplazar cajas simples por personajes Kenney animados (`idle`, `walk`, `sprint`, `jump`, `die`/`fall`, `interact`) con casco y chaleco por zona, sombra de contacto y badges 2D flotantes estilo *Two Point Hospital*.
- [x] **T13.7 — `FloorLayerRenderer` Orgánico y Controles SST Detallados**
  - Reemplazar rectángulos negros por charcos orgánicos brillantes, aceite irisado, café con vaso volcado, cables/mangueras curvos `TubeGeometry`, plástico arrugado, virutas brillantes, tapete levantado, rejilla hundida y controles 3D claros (señal tijera, canaleta, cinta 5S, bandeja + absorbente).
- [x] **T13.8 — Pulido UI/HUD Estilo Limpio, PWA (`vite-plugin-pwa`) y Audio**
  - Afinar HUD para estilo luminoso/corporativo SURA, controles táctiles con botón de rotación de cámara, y configurar `vite-plugin-pwa` para caché offline liviana (`<= 10 MB`).

## FASE 5: Verificación Completa, Auditoría Visual (`/browser`) y Auditoría Neon
- [ ] **T13.9 — Suite Unit + E2E (`npm run verify`), Auditoría Visual con `/browser` y Auditoría Adversarial Gemini 4 Neon**
  - Actualizar/añadir tests unitarios y E2E (incluyendo captura visual de Bodega, Oficina, Taller, Patio, NPCs sin colisiones y transición día/noche), inspeccionar capturas reales con `/browser`, auditar diff con `ask_gemini_neon`, corregir cualquier hallazgo y certificar `exit code 0`.
