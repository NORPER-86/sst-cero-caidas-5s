# Protocolo SDD — Motor Voxel Web

## 1. Metodología Spec-Driven Development (Obligatoria)
- Tu única fuente de verdad arquitectónica es `specs/01-SDD-ARCHITECTURE.md`. NO alteres tamaños de chunk, firmas de tipos, presupuestos de memoria ni librerías sin actualizar primero la especificación.
- Tu cola de ejecución es `specs/02-TASKS.md`. Ejecuta **UNA sola tarea a la vez** en estricto orden numérico (`T0.1` -> `T5.3`).
- Al completar una tarea y pasar todas las puertas de calidad, marca su casilla `[x]` en `specs/02-TASKS.md` e incluye ese cambio en el commit correspondiente.

## 2. Límites Físicos de la Máquina Local
- **Almacenamiento:** Trabaja únicamente dentro del workspace actual en el SSD. Prohibido escribir cachés globales fuera del proyecto si no es necesario.
- **CPU (Ryzen 5 3600 - 6C/12T):** El juego usará exactamente `3` Web Workers para generación y mallado. No lances procesos de compilación y pruebas E2E de forma simultánea.
- **RAM (16 GB DDR4):**
  - Configura siempre Playwright con `workers: 1` y `fullyParallel: false`.
  - Prohibido abrir más de una sesión del subagente `/browser` al mismo tiempo.
  - Si Node supera memoria en compilaciones grandes, usa `NODE_OPTIONS="--max-old-space-size=4096"`.
- **GPU (Radeon RX 580 8 GB - Polaris):**
  - Renderizado exclusivo en **WebGL 2.0** mediante `three`.
  - Detección automática de SO en Playwright para aceleración por hardware: en Windows usa `--use-angle=d3d11` y en Linux `--use-angle=gl`, siempre junto a `--ignore-gpu-blocklist` y `--enable-webgl2-compute-context`.

## 3. Puerta de Calidad (Quality Gate) antes de cada Commit
Ninguna tarea puede cerrarse ni recibir `git commit` si falla cualquiera de estos pasos:
1. `npm run typecheck` (`tsc --noEmit` con `strict: true` y 0 errores).
2. `npm run test:unit` (`vitest run` con 100% de tests aprobados).
3. `npm run build` (empaquetado limpio en Vite).
4. `npm run test:e2e` (obligatorio a partir de `T0.4` en cada cierre de épica y tareas visuales).
