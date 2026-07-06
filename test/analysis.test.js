const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeTelemetry } = require('../src/services/analysis');

function makeRecords(count, overrides = {}) {
  return Array.from({ length: count }, (_, index) => ({
    magnitud: 9.8 + (index % 2 === 0 ? 0.02 : -0.02),
    pitch: 1,
    roll: 2,
    temperature: 38.6,
    receivedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index * 10)).toISOString(),
    ...overrides
  }));
}

test('detecta inmovilidad cuando la magnitud esta estable alrededor de gravedad', () => {
  const analysis = analyzeTelemetry(makeRecords(8));

  assert.equal(analysis.status, 'ok');
  assert.equal(analysis.estado, 'INACTIVA');
  assert.equal(analysis.indicators.porcentajeInmovil, 100);
  assert.equal(analysis.quality.immobilityModel, 'gravity_stability_with_legacy_low_magnitude_compatibility');
});

test('detecta posible postracion por inmovilidad y postura lateral', () => {
  const analysis = analyzeTelemetry(makeRecords(8, { roll: 62 }));

  assert.equal(analysis.estado, 'POSIBLE_POSTRACION');
  assert.equal(analysis.alertLevel, 'critical');
  assert.equal(analysis.indicators.porcentajeAcostado, 100);
});

test('mantiene compatibilidad con datos legacy de magnitud baja', () => {
  const analysis = analyzeTelemetry(makeRecords(6, { magnitud: 0.3, roll: 4 }));

  assert.equal(analysis.indicators.registrosLegacyMagnitudBaja, 6);
  assert.equal(analysis.estado, 'INACTIVA');
});

test('expone features por ventanas para entrenamiento posterior', () => {
  const analysis = analyzeTelemetry(makeRecords(18));

  assert.ok(analysis.mlFeatures.summary.avgMagnitude > 0);
  assert.ok(analysis.mlFeatures.windows.length >= 3);
  assert.deepEqual(analysis.mlFeatures.recommendedLabels, [
    'NORMAL',
    'INACTIVA',
    'POSTURA_ANOMALA',
    'POSIBLE_POSTRACION'
  ]);
});

test('marca temperatura sin calibracion como calidad experimental', () => {
  const analysis = analyzeTelemetry(makeRecords(4, { temperatureCalibrated: false }));

  assert.equal(analysis.quality.temperatureRequiresCalibration, true);
  assert.equal(analysis.indicators.registrosTemperaturaSinCalibracion, 4);
});
