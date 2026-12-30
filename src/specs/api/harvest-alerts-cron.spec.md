# Spec: API Route /api/cron/harvest-alerts

**Archivo:** `src/app/api/cron/harvest-alerts/route.ts`
**Creada:** 2026-12-15
**Última revisión:** 2026-12-30
**Estado:** ACTIVE

## Propósito

Revisión diaria: guarda el registro del [historial](../lib/history-storage.spec.md), evalúa la cartera guardada y avisa las alertas nuevas. La ejecuta Vercel Cron según `vercel.json` (13:00 UTC, entre 8 y 9 a. m. en Colombia), de martes a domingo. Los lunes no corre: los mercados no se mueven el domingo y repetiría los mismos números.

## Contrato HTTP

`GET` con `Authorization: Bearer <CRON_SECRET>`.

1. MUST responder `401` sin el secreto correcto, o si `CRON_SECRET` no está configurado
2. Sin cartera guardada → `200` sin enviar nada
3. MUST enviar cada canal por separado, y registrar el aviso solo en el canal que lo entregó; el que falla reintenta en la siguiente revisión
4. MUST responder `500` si no hay datos para evaluar o un canal falla, para que se vea en Vercel
5. MUST actualizar `checkedAt` solo si la cartera se pudo evaluar
6. MUST guardar el historial y avisar por separado: si uno falla, el otro se hace igual, y responde `500`

**Invariantes de seguridad:**
- `[SENTINEL]` El secreto se compara en tiempo constante y falla cerrado.
- La respuesta y los logs no llevan fondos, saldos ni correo; solo conteos y estado.

---

## Test Coverage

| Regla | Archivo de test | Nombre del test | Estado |
|-------|-----------------|-----------------|--------|
| MUST 401 | `src/app/api/cron/harvest-alerts/route.test.ts` | `"should reject requests without the secret"` | COVERED |
| Sin cartera | `src/app/api/cron/harvest-alerts/route.test.ts` | `"should do nothing without a portfolio"` | COVERED |
| MUST avisar una vez | `src/app/api/cron/harvest-alerts/route.test.ts` | `"should notify an alert only once"` | COVERED |
| MUST reintentar solo el canal que falló | `src/app/api/cron/harvest-alerts/route.test.ts` | `"should retry only the channel that failed"` | COVERED |
| MUST 500 sin datos, sin tocar `checkedAt` | `src/app/api/cron/harvest-alerts/route.test.ts` | `"should fail when there is no data to evaluate"` | COVERED |
| MUST historial aunque fallen las alertas | `src/app/api/cron/harvest-alerts/route.test.ts` | `"should save the record of the day even if the alerts fail"` | COVERED |
| MUST alertas aunque falle el historial | `src/app/api/cron/harvest-alerts/route.test.ts` | `"should send the alerts even if the record fails"` | COVERED |

---

## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-12-15 | Spec inicial creada |
| 2026-12-16 | Guarda el registro diario del historial |
| 2026-12-30 | No corre los lunes |
