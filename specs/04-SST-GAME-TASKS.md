# Backlog Ejecutable SDD — Juego 3D SST (Caídas a Nivel + Orden y Aseo 5S)

Estado: `[ ]` Pendiente | `[x]` Completada y verificada con Quality Gate (`typecheck`, `test:unit`, `build`, `test:e2e`)

---

## ÉPICA 1: Controles Táctiles Inmersivos y Modo Multi-dispositivo (PC + Celular)
*Meta jugable:* El mundo actual se recorre igual en PC (teclado + mouse) y en celular (palanca virtual izquierda, arrastre derecho de cámara y botones táctiles de saltar, inspeccionar, usar y correr).

- [ ] **T7.1 — Capa de Intención Unificada (`src/core/input/intent.ts`)**
  - Desacoplar entradas físicas (teclado/mouse/táctil) en intenciones abstractas (`moveX`, `moveZ`, `lookDeltaYaw`, `lookDeltaPitch`, `jump`, `sprint`, `inspect`, `useTool`, `selectSlot`).
  - Tests unitarios de normalización, zona muerta (12 %) y prioridad de entradas.
- [ ] **T7.2 — Controles Táctiles en Pantalla (`src/input/touch-controls.ts`) y Perfil de Dispositivo (`src/input/device-profile.ts`)**
  - Palanca virtual flotante en zona izquierda con seguimiento multitoque independiente por `pointerId`.
  - Arrastre de cámara en zona derecha y botones táctiles >= 56 px (saltar, inspeccionar, usar herramienta, correr, selector de herramientas).
  - Auto-ajuste de distancia de dibujo, sombras y resolución interna (30 FPS móvil / 60 FPS PC) + desbloqueo de audio en primer toque.
  - Pruebas E2E con emulación táctil recorriendo 20 bloques, saltando e inspeccionando.

---

## ÉPICA 2: Materiales SST, Capas de Piso y Maqueta Maestra de Empresa
*Meta jugable:* El jugador entra por el patio, pasa por inducción y recorre bodega, oficina y taller conectados con charcos, cables y cinta amarilla visibles.

- [ ] **T8.1 — Registro de ~35 Materiales SST (`content/materials.json` + `src/core/blocks.ts`) y Capas de Piso (`src/core/floor-layers.ts`)**
  - Estructura, peligros (agua, aceite, café, cable, manguera, plástico, viruta, tapete, rejilla), controles (señal, canaleta, cinta, bandeja, absorbente, canecas, tablero) y emergencias.
  - Renderizado de láminas delgadas sobre celdas de piso sin artefactos.
- [ ] **T8.2 — Formato `.voxmap`, Cargador de Maquetas (`src/core/scene-loader.ts`) y Hoja de Peligros**
  - Carga determinista de maquetas fijas (Patio + Inducción + Bodega + Oficina + Taller) con validación de integridad y pathfinding de rutas despejadas.
  - Selección determinista de 8 peligros activos por turno desde 12-15 candidatos.
  - Luces interiores (claraboyas de día / luminarias encendidas o fundidas de noche).

---

## ÉPICA 3: Cinturón de 7 Herramientas, Inspección GTC 45, Tracción, Vida y Repetición
*Meta jugable:* El trabajador inspecciona, limpia, señaliza, canaliza y reporta; puede resbalar/tropezar, pierde vida y ve la repetición de 8 segundos con acto, condición y control faltante.

- [ ] **T9.1 — Cinturón de 7 Herramientas (`src/core/tools/`) e Inspección GTC 45 (`src/core/inspection/gtc45.ts`)**
  - Mano, Trapeador, Kit antiderrames, Señal, Cinta amarilla, Canaletas y Tableta de reporte + regla de carga que tapa visión inferior.
- [ ] **T9.2 — Físicas de Resbalón/Tropiezo (`src/core/physics/traction.ts`), Barra de Vida (`src/core/player/vitals.ts`) y Búfer de Repetición (`src/core/replay/`)**
  - Ventana de aviso de 0.5 s ("casi accidente evitado"), caída con inclinación/vibración, lesión ficticia, búfer circular fijo de 8 s y reconstrucción Res. 1401.

---

## ÉPICA 4: Misiones, Retos de Procedimiento, Supervisor por Radio y Compañeros Virtuales (NPCs)
*Meta jugable:* Turno completo individual con catálogo de 6 misiones, tarjetas de decisión, presión del supervisor por radio y NPCs con rutinas que generan desorden o caen.

- [ ] **T10.1 — Máquina de Misiones, Validador de Orden y Tarjetas de Decisión (`src/core/missions/`, `src/ui/decision-card.ts`)**
- [ ] **T10.2 — Compañeros Virtuales (`src/core/npc/`), Supervisor por Radio (`src/core/radio/`) y Registro Local `IndexedDB` (`shared/scoring/`)**

---

## ÉPICA 5: Servidor de Torneos en Tiempo Real y Panel de Control del Administrador
*Meta verificable:* El consultor crea un torneo con código y QR, 30+ trabajadores entran desde PC y celular, el panel muestra métricas en vivo y al cierre descarga PDF y Excel.

- [ ] **T11.1 — Contrato Compartido Zod (`shared/protocol/`) y Servidor Express + Socket.IO + SQLite (`server/`)**
- [ ] **T11.2 — Panel del Administrador (`src/admin/`), Vista de Proyector, Pantalla de Ingreso (Ley 1581) y Reportes PDF/Excel**

---

## ÉPICA 6: Pulido AAA, Audio Reactivo SST, Medallas y Certificación Multi-dispositivo
*Meta:* Versión lista para presentar y pilotear en empresas cliente de ARL SURA.

- [ ] **T12.1 — Audio Espacial SST (`src/game/sound-engine.ts`), Brillo Húmedo, Subtítulos de Accesibilidad y 8 Medallas**
- [ ] **T12.2 — Certificación E2E Completa (PC + Móvil Táctil + Torneo 50 Sesiones)**
