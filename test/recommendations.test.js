const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getRecommendations,
  recommendationsToKnowledge
} = require('../src/services/recommendations');

test('genera acciones preventivas para posible postracion', () => {
  const recommendations = getRecommendations({
    analysis: {
      estado: 'POSIBLE_POSTRACION',
      alertLevel: 'critical',
      indicators: {
        porcentajeInmovil: 100,
        porcentajeAcostado: 100
      },
      reasons: ['Alta inmovilidad combinada con postura lateral anomala.']
    }
  });

  assert.equal(recommendations.urgency, 'alta');
  assert.equal(recommendations.estado, 'POSIBLE_POSTRACION');
  assert.ok(recommendations.suggestedActions.some((action) => action.includes('Ubicar al animal')));
  assert.ok(recommendations.sources.length > 0);
});

test('mantiene recomendaciones dentro de los estados actuales del MVP', () => {
  const recommendations = getRecommendations({
    question: 'Que debo revisar?',
    analysis: {
      estado: 'INACTIVA',
      alertLevel: 'warning',
      indicators: {
        porcentajeInmovil: 80,
        porcentajeAcostado: 0
      },
      reasons: ['Actividad fisica inferior al umbral esperado.']
    }
  });
  const context = recommendationsToKnowledge(recommendations);

  assert.equal(recommendations.estado, 'INACTIVA');
  assert.equal(recommendations.urgency, 'media');
  assert.ok(recommendations.possibleCauses.some((cause) => cause.includes('Descanso normal')));
  assert.ok(context.length > 0);
});
