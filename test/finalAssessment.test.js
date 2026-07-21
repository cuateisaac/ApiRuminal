const test = require('node:test');
const assert = require('node:assert/strict');
const { buildFinalAssessment } = require('../src/services/finalAssessment');

test('fusiona modelos, anomalias e indicadores sin usar mayoria simple', () => {
  const analysis = {
    estado: 'NORMAL',
    alertLevel: 'normal',
    indicators: {
      porcentajeInmovil: 0,
      porcentajeAcostado: 100,
      porcentajeFiebre: 20,
      porcentajeHipotermia: 0
    },
    mlPrediction: {
      status: 'ok',
      modelType: 'decision_tree',
      estado: 'POSIBLE_POSTRACION',
      confidence: 1
    },
    anomalyDetection: {
      status: 'ok',
      isAnomaly: true,
      severity: 'alta'
    }
  };
  const comparison = {
    enabled: true,
    consensus: {
      estado: 'NORMAL'
    },
    models: [
      { model: 'decision_tree', status: 'ok', estado: 'POSIBLE_POSTRACION', confidence: 1, metrics: { f1Macro: 1 } },
      { model: 'random_forest', status: 'ok', estado: 'NORMAL', confidence: 0.48, metrics: { f1Macro: 1 } },
      { model: 'svm', status: 'ok', estado: 'NORMAL', confidence: 0.855, metrics: { f1Macro: 1 } },
      { model: 'knn', status: 'ok', estado: 'NORMAL', confidence: 1, metrics: { f1Macro: 1 } }
    ]
  };

  const assessment = buildFinalAssessment({ analysis, comparison });

  assert.equal(assessment.estado, 'REVISION_REQUERIDA');
  assert.equal(assessment.reviewRequired, true);
  assert.ok(assessment.scores.REVISION_REQUERIDA > assessment.scores.NORMAL);
  assert.ok(assessment.evidence.some((item) => item.source === 'Isolation Forest'));
  assert.ok(assessment.evidence.some((item) => item.source === 'Indicadores fisicos'));
});
