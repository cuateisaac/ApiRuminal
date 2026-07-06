const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildAlertText,
  evaluateAlertNotification,
  isCoolingDown
} = require('../src/services/notifications');

test('omite notificacion si no hay alerta preventiva', async () => {
  const result = await evaluateAlertNotification({
    deviceId: 'BOLO-001',
    analysis: {
      estado: 'INACTIVA',
      alertLevel: 'warning',
      indicators: {}
    },
    dryRun: true
  });

  assert.equal(result.status, 'skipped');
  assert.equal(result.reason, 'no_preventive_alert');
});

test('genera alerta dry-run para posible postracion', async () => {
  const result = await evaluateAlertNotification({
    deviceId: 'BOLO-002',
    analysis: {
      estado: 'POSIBLE_POSTRACION',
      alertLevel: 'critical',
      total: 100,
      indicators: {
        porcentajeInmovil: 100,
        porcentajeAcostado: 100,
        porcentajeFiebre: 0,
        porcentajeHipotermia: 0
      },
      reasons: ['Alta inmovilidad combinada con postura lateral anomala.']
    },
    recommendations: {
      suggestedActions: ['Ubicar al animal de inmediato.']
    },
    latestRecord: {
      temperature: 38.9,
      magnitud: 0.3,
      pitch: 12,
      roll: 61
    },
    force: true,
    dryRun: true
  });

  assert.equal(result.status, 'dry_run');
  assert.match(result.subject, /POSIBLE_POSTRACION/);
});

test('detecta cooldown activo', () => {
  const lastSentAt = new Date(Date.now() - 5 * 60 * 1000);

  assert.equal(isCoolingDown(lastSentAt, 60), true);
  assert.equal(isCoolingDown(lastSentAt, 1), false);
});

test('construye contenido de correo con indicadores principales', () => {
  const text = buildAlertText({
    deviceId: 'BOLO-002',
    analysis: {
      estado: 'POSIBLE_POSTRACION',
      alertLevel: 'critical',
      total: 50,
      indicators: {
        porcentajeInmovil: 100,
        porcentajeAcostado: 100
      },
      reasons: ['Alta inmovilidad combinada con postura lateral anomala.']
    },
    recommendations: {
      suggestedActions: ['Verificar si puede incorporarse.']
    },
    latestRecord: {}
  });

  assert.match(text, /BOLO-002/);
  assert.match(text, /Inmovilidad: 100.0%/);
  assert.match(text, /Verificar si puede incorporarse/);
});
