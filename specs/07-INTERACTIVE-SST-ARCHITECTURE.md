# Especificación SDD — Interacción Total de Botones, Herramientas en Mano y Tarjetas SST Ilustradas

**Versión:** 1.0 (`v0.5.0-interactive-plan`)  
**Basado en:** `specs/05-TWO-POINT-VISUAL-ARCHITECTURE.md`  
**Principio:** Todo botón del juego (`7` herramientas + `6` controles HUD/táctiles) dispara una cadena unificada: **Intención -> Regla SST Pura (`core/`) -> Bus de Retroalimentación (Modelo 3D en mano + Animación + Partículas + Piso + Audio Espacial + Vibración)**.

---

## 1. Arquitectura Modular (`core/` vs `renderer/` vs `audio/` vs `ui/`)

1. **`src/core/interaction/interaction-engine.ts`**:
   - Máquina de estados determinista para acciones puntuales, sostenidas (`holdMs`), de trazo (`drag`) y de transporte (`carrying`).
   - Emite eventos `FeedbackCue` (`ToolPose`, `ParticleCue`, `FloorCue`, `SoundCue`, `HapticCue`) sin importar qué dispositivo disparó el botón (PC o táctil).
2. **`src/core/tools/tape-validator.ts`**:
   - Rasteriza segmentos entre postes de `yellow_tape` sobre la grilla del piso, ejecuta *flood-fill* desde el borde para detectar recintos cerrados, valida que el polígono no se auto-cruce, cubra el peligro objetivo y **no bloquee salidas de emergencia ni rutas de evacuación**.
3. **`src/core/sst/gtc45-hierarchy.ts`**:
   - Calcula valoración **GTC 45 (Exposición × Probabilidad × Severidad)** antes y después de cada control y clasifica en la pirámide de **Jerarquía de Controles (Decreto 1072)**: Eliminación > Sustitución > Control de Ingeniería > Señalización/Administrativo > EPP.
4. **`src/renderer/held-tool-renderer.ts` + `src/renderer/particle-pool.ts`**:
   - Adjunta el modelo `.glb` de la herramienta activa al hueso del brazo/mano en `CharacterRig` (`1` draw call adicional, con respaldo geométrico si falla carga).
   - Pool único de partículas (`Points` / instancias fijas) para salpicaduras de agua, gránulos absorbentes, chispas de canaleta, polvo de carrera y destellos verdes de cierre válido.
5. **`src/audio/spatial-audio.ts` + `src/input/haptics.ts`**:
   - Envoltorio sobre `SoundEngine` con atenuación por distancia y filtro pasa-bajos entre habitaciones (máximo 16 voces activas).
   - Vibración táctil opcional (`navigator.vibrate`) con interruptor persistente y límite anti-spam.
6. **`src/ui/situation-cards.ts` + `src/ui/npc-bubbles.ts`**:
   - Reemplaza modales planos de texto por tarjetas ilustradas con retrato del compañero, miniatura de escena, chips de pistas encontradas con `Inspeccionar`, pirámide animada y barras GTC 45 Antes/Después.
   - Pool de hasta 4 burbujas flotantes DOM sobre los NPCs para reacciones en tiempo real (cero draw calls extra).

---

## 2. Matriz de Interacción Completa (Todos los Botones)

| Botón / Control | Acción Física & SST (`core/`) | Visual 3D, Partículas & Audio |
| :--- | :--- | :--- |
| **1. Mano (`hand`)** | Recoge residuos (caneca Res. 2184 correcta), levanta cajas (reduce velocidad y desactiva correr/saltar), asegura tapetes y cierra gavetas. | Lleva caja/bolsa en ambos brazos; al depositar en caneca emite destello verde/rojo + sonido encaje. |
| **2. Trapeador (`mop`)** | Limpieza progresiva multi-pasada (`-0.34` por barrido o pulso de `450ms`). Si se usa sin señal o sobre aceite, **permite la acción**, descuenta **salud y puntaje**, explica el porqué y marca el trapero como **dañado/contaminado** (requiere lavarlo/reemplazarlo en la Estación de Aseo antes de reutilizar). | Trapero 3D en manos con vaivén de torso/brazos; el charco se encoge progresivamente + gotas de agua (o mancha esparcida oscura si es aceite) + sonido húmedo/alerta. |
| **3. Kit Aceite (`spill_kit`)** | Esparce absorbente sobre aceite (`~6s` absorción), recoge en bolsa roja o instala bandeja bajo máquina con fuga. | Bolsa/dispensador en mano + capa granulada en piso + bandeja metálica 3D + sonido granular/clic. |
| **4. Señal (`wet_sign`)** | Coloca señal temporal; activa alerta para que NPCs cercanos recalculen ruta por A* evitando el peligro. | Señal amarilla en mano + previsualización fantasma en celda + inclinación de colocación + alerta sobre NPCs. |
| **5. Cinta 5S (`yellow_tape`)** | Modo trazo punto a punto colocando postes y tramos; `tape-validator` evalúa cierre completo, área y rutas libres. | Rollo amarillo en mano + postes y cinta real tensada en 3D + checkmark verde o alerta roja de hueco/bloqueo. |
| **6. Canaleta (`cable_cover`)** | Cubre cables/mangueras tramo a tramo (hasta 3 celdas) o asegura tapa de rejilla abierta. | Canaleta naranja en mano + encaje firme sobre el cable/rejilla + chispas sutiles + clic mecánico. |
| **7. Tableta (`report_tablet`)** | Registra reporte único de fuga en fuente, luminaria fundida o casi accidente con categoría automática. | Tableta levantada frente al rostro + visor de encuadre en pantalla + flash breve + captura miniatura. |
| **Inspeccionar (`E`)** | Evalúa riesgo GTC 45 de la celda y desbloquea **pistas** usadas en las Tarjetas de Situación (`×1.25` bono con evidencia). | Acercamiento breve de cámara + anillo luminoso en celda + tarjeta legible + sonido escáner. |
| **Usar (Clic / Botón)** | Ejecuta acción primaria de la herramienta equipada según contexto (clic, mantener o colocar poste). | Dispara animación contextual de pose en `CharacterRig` y retroalimentación en el piso. |
| **Correr (`Shift`)** | Aumenta velocidad y riesgo de deslizamiento en charcos/aceite; bloqueado si el jugador carga una caja. | Zancada rápida + nube de polvo en pies + pulso de advertencia cerca de líquidos. |
| **Saltar (`Space`)** | Salto corto sobre pasillos; saltar obstáculos sin retirarlos genera advertencia de acto inseguro. | Squash & stretch vertical + sonido elástico al despegar/aterrizar. |
| **Rotar 90° (`Q`/`R`)** | Rota la vista 90° y reorienta controles y recorte frontal de muros. | Giro suavizado + sonido breve de brújula/clic UI. |
| **Finalizar Turno** | Cierra turno idempotentemente resumiendo peligros controlados y pendientes. | Confirmación de mantener/clic seguro + resumen con medallas y evaluación GTC 45 del turno. |

---

## 3. Presupuesto Técnico y Optimización

- **Carga inicial dividida (`vite.config.ts`):** Separar `three`, `postprocessing` (bajo demanda en PC), `admin` (bajo demanda) y `ui-situations`, manteniendo el JS crítico inicial bajo ~600 KB y descarga total `<= 10 MB`.
- **Rendimiento 3D (`AGENTS.md`):** `drawCalls <= 180` (máximo 1 draw call por herramienta en mano y 1 pool único de partículas), `fps >= 50` en RX 580 y `workers: 1` en Playwright E2E.
- **PWA Instalable:** Íconos propios SVG/PNG para celular y caché offline sin archivos basura.
