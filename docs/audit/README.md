# Baseline de auditoría de seguridad — Xuper Samsung

Artefactos de la auditoría de seguridad ejecutada con el skill `security-audit`
(diciembre 2026, commit auditado `1273bff`). Se versionan aquí para **conservar
el baseline entre ejecuciones** (criterio de aceptación B4 del
`docs/PLAN_DE_TRABAJO.md`): futuras auditorías comparan contra este estado y los
hallazgos nuevos se registran encima, no en lugar.

## Ficheros

| Fichero | Contenido |
|---|---|
| `baseline-2026-12.json` | Mapa fichero→blob git→unidad de revisión (estado auditado). |
| `findings-2026-12.json` | Hallazgos completos con severidad, estado y evidencia. |
| `FINAL-REPORT-2026-12.md` | Informe legible: unidades revisadas, hallazgos, refutaciones. |

## Resumen del resultado (diciembre 2026)

- **Confirmados y corregidos:** path traversal en `server.cjs` (medium;
  hallazgos F-9c615e1a16 / X-cdbfff31c9). Fix: rechazo de segmentos `..`,
  contención de ruta, bind loopback-only, test de regresión.
- **Refutado como diseño intencional:** allow-list de portal (F-abed93ff30) —
  el protocolo heredado decide hosts dinámicamente vía `cc_info`.
- **Not-security:** tokens en localStorage del simulador web (F-a71f501251).
- Ver invariantes vivas en [`THREAT-MODEL.md`](../../THREAT-MODEL.md) (§4).

## Compuertas automáticas (CI)

Los invariantes mecánicamente comprobables se aplican en cada push/PR mediante
`scripts/check-security-gates.sh` (workflow `.github/workflows/ci.yml`):

- I6: cero identificadores de SDKs de analítica en código (`src/`, `config/`,
  `scripts/`, `tests/`, `index.html`).
- I5: cero referencias a recursos remotos en HTML/CSS (fuentes auto-hospedadas).
- I4: dev server loopback-only con rechazo de traversal.
- I1: `PortalClient` exige HTTPS.

Ejecución local: `npm run check:security`.

## Cómo actualizar el baseline

1. Ejecutar una auditoría completa con el skill `security-audit` sobre el commit
   actual (workflow unit review + second check + variant search).
2. Copiar los artefactos resultantes aquí con sufijo de fecha
   (`baseline-YYYY-MM.json`, etc.) — **no sobrescribir** los anteriores.
3. Si algún invariante de `THREAT-MODEL.md` cambia, actualizar ese documento y
   `scripts/check-security-gates.sh` en el mismo commit, con justificación.
