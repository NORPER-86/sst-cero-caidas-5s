# Backlog por Fases — Interacción Total, Tarjetas Ilustradas y Optimización

Estado: `[ ]` Pendiente | `[x]` Completada y verificada con Quality Gate (`typecheck`, `test:unit`, `build`, `test:e2e`)

---

## FASE 1: Motor de Interacción, Herramientas en Mano, Botón Mano/HUD y Optimización Base
- [x] **F1.1 — Motor `InteractionEngine` + Bus de Retroalimentación + Matriz Exhaustiva de Botones**
  - Crear `src/core/interaction/interaction-engine.ts` y test de exhaustividad en TypeScript que garantice que las 7 herramientas y 6 acciones HUD emiten cues en todos los canales (pose, partículas, piso, audio, háptica).
- [x] **F1.2 — Modelos 3D de Herramientas en Mano (Blender) + `HeldToolRenderer` + `ParticlePool`**
  - Generar en `scripts/build_assets.py` las 7 herramientas en mano compactas (`<= 1` material c/u), adjuntarlas al brazo en `CharacterRig` y crear `ParticlePool` unificado (1 draw call).
- [x] **F1.3 — Interacción Completa de `Mano` + Botones HUD/Táctiles (`Correr`, `Saltar`, `Inspeccionar`, `Rotar`, `Finalizar Turno`)**
  - Carga física de cajas/basura con destino a caneca Res. 2184 correcta, bloqueo de correr/saltar cargando peso, polvo de carrera, alerta por saltar obstáculos y confirmación segura al finalizar turno.
- [x] **F1.4 — Audio Espacializado, Vibración Táctil y Optimización de Carga (`manualChunks` + Íconos PWA)**
  - Dividir chunks en `vite.config.ts`, añadir íconos PWA instalables, `spatial-audio.ts` (máx. 16 voces) y `haptics.ts` con preferencia guardada, verificando presupuesto de carga y `test:e2e`.

## FASE 2: Líquidos Interactivos — Trapeador Progresivo, Señal con Desvío NPC y Kit Antiderrames
- [x] **F2.1 — Trapeador en Mano + Limpieza Progresiva + Daño por Aceite**
  - Pose de barrido en `CharacterRig`, reducción visual gradual de charcos de agua/café con salpicaduras y regla de consecuencia real: permitir acciones erróneas (ej. trapear aceite o sin señal), descontar salud + puntaje, explicar el motivo y marcar el trapero como contaminado hasta limpiarlo/reemplazarlo en la Estación de Aseo.
- [x] **F2.2 — Señal Piso Mojado + Desvío Real de NPCs por A***
  - Vista previa fantasma de colocación, notificación visual sobre compañeros y recálculo inmediato de ruta en `npc-system.ts` para rodear el área señalizada.
- [x] **F2.3 — Kit Antiderrames + Bandeja de Goteo en Fuente**
  - Aplicación progresiva de absorbente granulado sobre aceite, recolección hacia caneca roja e instalación 3D de bandeja bajo máquinas con fuga.

## FASE 3: Perímetros y Fuentes — Cinta 5S con Validador de Cierre, Canaleta y Tableta con Foto
- [x] **F3.1 — Cinta Amarilla 5S Interactiva + `tape-validator.ts`**
  - Trazado punto a punto de postes y tramos 3D en piso, validación topológica de polígono cerrado, cobertura del riesgo y verificación de salidas de emergencia despejadas (con tests unitarios exhaustivos).
- [x] **F3.2 — Canaleta / Tapa con Encaje sobre Cables, Mangueras y Rejillas**
  - Alineación visual de tramos sobre rutas de cables/mangueras y tapas metálicas sobre rejillas abiertas con chispas/clic.
- [x] **F3.3 — Tableta de Reporte con Visor Fotográfico y Miniatura**
  - Visor en pantalla al levantar la tableta, captura de miniatura desde el lienzo principal sin segundo render y registro único deduplicado de fugas/luminarias.

## FASE 4: Tarjetas Ilustradas de Situación SST, Burbujas NPC, GTC 45 y Cierre AAA
- [x] **F4.1 — Tarjetas Ilustradas de Situación SST + Sistema de Pistas por Inspección**
  - Reemplazar retos planos en `sst-overlays.ts` por `situation-cards.ts` con retrato 3D, escena de contexto, chips de pistas desbloqueadas (`×1.25` bono con evidencia) y pirámide de jerarquía de controles.
- [x] **F4.2 — Valoración GTC 45 Antes/Después + Burbujas Flotantes de NPCs**
  - Mostrar reducción real de riesgo GTC 45 tras cada control y pool de 4 burbujas DOM proyectadas sobre trabajadores con alertas contextuales.
- [x] **F4.3 — Verificación Integral (`typecheck`, `test:unit`, `build`, `test:e2e`)**
  - Verificar todas las fases con `typecheck`, `test:unit`, `build`, `test:e2e`, inspección en vivo Desktop/Móvil y auditoría de diff.
