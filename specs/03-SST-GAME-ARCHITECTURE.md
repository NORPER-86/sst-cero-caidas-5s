# Software Design Document (SDD): Juego 3D SST — Caídas al Mismo Nivel y Orden y Aseo (5S)

> **Base Técnica:** Voxel Web Foundation v0.2.0 (`E:\JUEGOS ANTIGRAVITY`)
> **Modo de Uso:** Híbrido PC (teclado + ratón) y Celular (palanca virtual + botones táctiles en pantalla) + Panel de Torneos en Vivo (estilo Solmex Online).

## 1. Principios de Arquitectura (Obligatorios)
1. **`src/core/` es lógica pura:** Sin DOM, sin Three.js, sin `Date.now()` ni `Math.random()` directos (reloj y PRNG inyectados).
2. **Simulación determinista:** Un generador con semilla (`Mulberry32`) garantiza que todos los participantes de un torneo enfrenten la misma distribución de peligros.
3. **Contrato único compartido (`shared/`):** Esquemas Zod para eventos, mensajes y tabla de puntaje versionada usados tanto en cliente como en servidor.
4. **El cliente reporta hechos, el servidor decide el puntaje:** El juego envía hechos secuenciados; el servidor recalcula vida, puntaje y medallas en orden lineal $O(N)$.
5. **Idempotencia y registro local primero:** Cada evento se guarda en `IndexedDB` con número de secuencia único antes de enviarse; la base SQLite del servidor rechaza duplicados por clave `(session_id, seq)`.
6. **Contenido como datos versionados (`content/`):** Materiales, maquetas `.voxmap`, hojas de peligros, misiones y reglas de puntaje se cargan desde archivos JSON validados.

## 2. Estructura de Módulos Objetivo
```text
E:\JUEGOS ANTIGRAVITY\
├─ shared/
│  ├─ protocol/          # Esquemas Zod de eventos y mensajes WebSocket/HTTP
│  ├─ scoring/           # Tabla de puntaje versionada + recalculador puro
│  ├─ ids.ts             # Tipos nominales (TournamentId, SessionId, EventId)
│  └─ rng.ts             # PRNG determinista con semilla
├─ content/
│  ├─ materials.json     # ~35 materiales SST (estructura, peligros, controles, emergencia)
│  ├─ scenes/            # Maquetas fijas: patio, induccion, bodega, oficina, taller (.voxmap)
│  ├─ hazards/           # Ubicaciones candidatas de peligros por escena (12-15 -> 8 activas)
│  ├─ missions/          # Catálogo de misiones (pasos, retos de procedimiento, transiciones)
│  └─ rules/             # scoring.v1.json (Decreto 1072 / GTC 45 / Res. 0312)
├─ src/
│  ├─ core/              # Puro: floor-layers, scene-loader, hazards, traction, vitals, tools, gtc45, missions, npc, radio, replay, intent
│  ├─ input/             # DOM: keyboard-mouse.ts, touch-controls.ts (palanca + botones), device-profile.ts
│  ├─ renderer/          # Three.js: capas de piso, NPCs, efectos de caída, brillo húmedo
│  ├─ game/              # sound-engine.ts extendido, game-loop.ts, net/tournament-client.ts
│  ├─ ui/                # hud.ts (vida, cinturón 7 herramientas, misión, radio), decision-card.ts, report-screens.ts, join-screen.ts
│  ├─ admin/             # Panel del consultor (crear torneo, métricas en vivo) + vista proyector
│  └─ workers/           # 3 Web Workers existentes + mallado de capas de piso
└─ server/               # Node.js + Express + Socket.IO + SQLite (torneos, métricas, PDF/Excel)
```

## 3. Reglas de Negocio SST (Resumen)
- **Vida del trabajador:** Inicia en `100`. Disminuye por caídas propias, tropiezos o decisiones inseguras. Al llegar a `0` finaliza el turno con reporte de accidente e investigación (Res. 1401: Acto inseguro + Condición insegura + Control faltante).
- **Jerarquía de controles (Decreto 1072):** Atacar causa raíz (`+120`) > Eliminar peligro (`+100`) > Control de ingeniería (`+80`) > Rechazar orden insegura (`+50`) > Señalizar/reportar (`+40`) > Reportar casi accidente (`+30`) > Inspeccionar (`+10`).
- **Penalizaciones:** Caída propia (`-150`), caída de compañero virtual (`-200`), caída de compañero en peligro ya identificado (`-400`), señal olvidada o sin peligro (`-20`).
- **Privacidad y Evidencia:** Consentimiento explícito Ley 1581 de 2012 al ingresar al torneo; informes finales en PDF y Excel vinculados a la versión de reglas para soportar cumplimiento Res. 0312 de 2019.
