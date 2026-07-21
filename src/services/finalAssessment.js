const MODEL_WEIGHTS = {
  decision_tree: 0.95,
  random_forest: 1,
  svm: 0.9,
  knn: 0.78
};

const FINAL_LABELS = {
  NORMAL: 'Normal',
  INACTIVA: 'Baja actividad',
  POSIBLE_POSTRACION: 'Riesgo de postracion',
  REVISION_REQUERIDA: 'Revision requerida'
};

function round(value, decimals = 3) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 0;
  }

  return Number(number.toFixed(decimals));
}

function percent(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function metricConfidence(value, fallback = 0.75) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.min(1, number) : fallback;
}

function addEvidence(scores, evidence, target, value, source, reason) {
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount <= 0) {
    return;
  }

  scores[target] = (scores[target] || 0) + amount;
  evidence.push({
    source,
    target,
    weight: round(amount),
    reason
  });
}

function mapModelState(value) {
  if (value === 'POSIBLE_POSTRACION') return 'POSIBLE_POSTRACION';
  if (value === 'INACTIVA') return 'INACTIVA';
  if (value === 'NORMAL') return 'NORMAL';
  return 'REVISION_REQUERIDA';
}

function anomalyWeight(severity) {
  if (severity === 'alta') return 0.95;
  if (severity === 'media') return 0.62;
  if (severity === 'baja') return 0.36;
  return 0.5;
}

function addRuleEvidence({ scores, evidence, analysis }) {
  const estado = analysis?.estado || 'SIN_DATOS';

  if (estado === 'POSIBLE_POSTRACION') {
    addEvidence(scores, evidence, 'POSIBLE_POSTRACION', 1.1, 'Reglas preventivas', 'La regla base detecta inmovilidad alta combinada con postura lateral.');
    return;
  }

  if (estado === 'INACTIVA') {
    addEvidence(scores, evidence, 'INACTIVA', 0.82, 'Reglas preventivas', 'La regla base detecta actividad inferior al umbral esperado.');
    return;
  }

  if (estado === 'NORMAL') {
    addEvidence(scores, evidence, 'NORMAL', 0.46, 'Reglas preventivas', 'La regla base no detecta inmovilidad persistente.');
    return;
  }

  addEvidence(scores, evidence, 'REVISION_REQUERIDA', 0.3, 'Reglas preventivas', 'La ventana no tiene suficientes datos para una regla estable.');
}

function addPrimaryModelEvidence({ scores, evidence, analysis }) {
  const prediction = analysis?.mlPrediction;

  if (!prediction || prediction.status !== 'ok') {
    return;
  }

  const confidence = metricConfidence(prediction.confidence, 0.6);
  const target = mapModelState(prediction.estado);

  addEvidence(
    scores,
    evidence,
    target,
    0.82 * confidence,
    'Modelo operativo',
    `${prediction.modelType || 'modelo'} predice ${prediction.estado} con confianza ${(confidence * 100).toFixed(1)}%.`
  );

  if (target === 'POSIBLE_POSTRACION') {
    addEvidence(scores, evidence, 'REVISION_REQUERIDA', 0.18 * confidence, 'Modelo operativo', 'La prediccion de postracion requiere validacion visual.');
  }
}

function addSupervisedEvidence({ scores, evidence, comparison }) {
  const models = Array.isArray(comparison?.models)
    ? comparison.models.filter((model) => model?.status === 'ok')
    : [];

  if (!comparison?.enabled || !models.length) {
    return;
  }

  const support = {};
  let total = 0;

  models.forEach((model) => {
    const target = mapModelState(model.estado);
    const reliability = metricConfidence(model.metrics?.f1Macro, 0.72);
    const confidence = metricConfidence(model.confidence, 0.55);
    const modelWeight = MODEL_WEIGHTS[model.model] || 0.8;
    const amount = modelWeight * reliability * confidence;

    support[target] = (support[target] || 0) + amount;
    total += amount;
  });

  if (total <= 0) {
    return;
  }

  Object.entries(support).forEach(([target, value]) => {
    addEvidence(
      scores,
      evidence,
      target,
      1.18 * (value / total),
      'Modelos supervisados',
      `Soporte ponderado ${((value / total) * 100).toFixed(1)}% para ${FINAL_LABELS[target] || target}.`
    );
  });

  const predictedLabels = new Set(models.map((model) => model.estado));

  if (predictedLabels.size > 1) {
    addEvidence(scores, evidence, 'REVISION_REQUERIDA', 0.34, 'Modelos supervisados', 'Los modelos no coinciden completamente en la ventana.');
  }
}

function addAnomalyEvidence({ scores, evidence, analysis }) {
  const anomaly = analysis?.anomalyDetection;
  const indicators = analysis?.indicators || {};
  const lying = percent(indicators.porcentajeAcostado);

  if (!anomaly || anomaly.status !== 'ok') {
    return;
  }

  if (anomaly.isAnomaly) {
    const weight = anomalyWeight(anomaly.severity);
    addEvidence(scores, evidence, 'REVISION_REQUERIDA', weight, 'Isolation Forest', `Detecta comportamiento atipico con severidad ${anomaly.severity || 'sin nivel'}.`);

    if (lying >= 50) {
      addEvidence(scores, evidence, 'POSIBLE_POSTRACION', 0.24, 'Isolation Forest', 'La anomalia coincide con postura lateral elevada.');
    }

    return;
  }

  addEvidence(scores, evidence, 'NORMAL', 0.24, 'Isolation Forest', 'La ventana coincide con patrones conocidos.');
}

function addIndicatorEvidence({ scores, evidence, analysis }) {
  const indicators = analysis?.indicators || {};
  const immobile = percent(indicators.porcentajeInmovil);
  const lying = percent(indicators.porcentajeAcostado);
  const fever = percent(indicators.porcentajeFiebre);
  const hypothermia = percent(indicators.porcentajeHipotermia);

  if (immobile >= 70 && lying >= 50) {
    addEvidence(scores, evidence, 'POSIBLE_POSTRACION', 0.95, 'Indicadores fisicos', `Inmovilidad ${immobile.toFixed(1)}% y postura lateral ${lying.toFixed(1)}%.`);
  } else if (immobile >= 50) {
    addEvidence(scores, evidence, 'INACTIVA', 0.66, 'Indicadores fisicos', `Inmovilidad ${immobile.toFixed(1)}%.`);
  }

  if (lying >= 80 && immobile < 50) {
    addEvidence(scores, evidence, 'REVISION_REQUERIDA', 0.88, 'Indicadores fisicos', `Postura lateral ${lying.toFixed(1)}% sin inmovilidad alta; posible postura anomala o sensor mal colocado.`);
    addEvidence(scores, evidence, 'POSIBLE_POSTRACION', 0.32, 'Indicadores fisicos', 'La postura lateral extrema conserva riesgo clinico preventivo.');
  } else if (lying >= 50) {
    addEvidence(scores, evidence, 'REVISION_REQUERIDA', 0.48, 'Indicadores fisicos', `Postura lateral ${lying.toFixed(1)}%.`);
  }

  if (fever >= 30) {
    addEvidence(scores, evidence, 'REVISION_REQUERIDA', fever >= 60 ? 0.7 : 0.44, 'Temperatura', `Temperatura alta en ${fever.toFixed(1)}% de lecturas utiles.`);
  }

  if (hypothermia >= 30) {
    addEvidence(scores, evidence, 'REVISION_REQUERIDA', hypothermia >= 60 ? 0.7 : 0.44, 'Temperatura', `Temperatura baja en ${hypothermia.toFixed(1)}% de lecturas utiles.`);
  }
}

function addConsistencyEvidence({ scores, evidence, analysis, comparison }) {
  const indicators = analysis?.indicators || {};
  const anomaly = analysis?.anomalyDetection;
  const lying = percent(indicators.porcentajeAcostado);
  const mlState = analysis?.mlPrediction?.status === 'ok' ? analysis.mlPrediction.estado : null;
  const consensus = comparison?.enabled ? comparison.consensus?.estado : null;
  const baseNormal = analysis?.estado === 'NORMAL';
  const hasStrongAnomaly = anomaly?.status === 'ok' && anomaly.isAnomaly && anomaly.severity === 'alta';

  if (baseNormal && (hasStrongAnomaly || lying >= 80 || mlState === 'POSIBLE_POSTRACION')) {
    addEvidence(scores, evidence, 'REVISION_REQUERIDA', 0.58, 'Consistencia entre analisis', 'La regla base marca normal, pero otros analisis detectan senales relevantes.');
  }

  if (consensus === 'NORMAL' && (hasStrongAnomaly || lying >= 80)) {
    addEvidence(scores, evidence, 'REVISION_REQUERIDA', 0.42, 'Consistencia entre analisis', 'El consenso supervisado es normal, pero hay anomalia o postura extrema.');
  }

  if (mlState === 'POSIBLE_POSTRACION' && consensus === 'NORMAL') {
    addEvidence(scores, evidence, 'REVISION_REQUERIDA', 0.28, 'Consistencia entre analisis', 'El modelo operativo difiere del consenso comparativo.');
  }
}

function dampenNormalScore(scores, analysis) {
  const indicators = analysis?.indicators || {};
  const anomaly = analysis?.anomalyDetection;
  const lying = percent(indicators.porcentajeAcostado);
  const immobile = percent(indicators.porcentajeInmovil);
  const hasAnomaly = anomaly?.status === 'ok' && anomaly.isAnomaly;
  const highPhysicalSignal = lying >= 80 || immobile >= 70;

  if (hasAnomaly && highPhysicalSignal) {
    scores.NORMAL = (scores.NORMAL || 0) * 0.22;
    return;
  }

  if (hasAnomaly || highPhysicalSignal) {
    scores.NORMAL = (scores.NORMAL || 0) * 0.42;
  }
}

function priorityFromState(estado, confidence) {
  if (estado === 'POSIBLE_POSTRACION') return 'alta';
  if (estado === 'REVISION_REQUERIDA' && confidence >= 0.42) return 'alta';
  if (estado === 'REVISION_REQUERIDA') return 'media';
  if (estado === 'INACTIVA') return 'media';
  return 'baja';
}

function alertFromState(estado, priority) {
  if (estado === 'POSIBLE_POSTRACION') return 'critical';
  if (estado === 'REVISION_REQUERIDA' && priority === 'alta') return 'warning';
  if (estado === 'REVISION_REQUERIDA' || estado === 'INACTIVA') return 'warning';
  return 'normal';
}

function buildSummary({ estado, confidence, evidence }) {
  const topEvidence = evidence.slice(0, 3).map((item) => item.reason);

  if (estado === 'POSIBLE_POSTRACION') {
    return `Riesgo de postracion con confianza ${(confidence * 100).toFixed(1)}%. ${topEvidence.join(' ')}`;
  }

  if (estado === 'REVISION_REQUERIDA') {
    return `Revision requerida con confianza ${(confidence * 100).toFixed(1)}%. ${topEvidence.join(' ')}`;
  }

  if (estado === 'INACTIVA') {
    return `Baja actividad con confianza ${(confidence * 100).toFixed(1)}%. ${topEvidence.join(' ')}`;
  }

  return `Ventana normal con confianza ${(confidence * 100).toFixed(1)}%. ${topEvidence.join(' ')}`;
}

function buildFinalAssessment({ analysis = {}, comparison = null } = {}) {
  const scores = {
    NORMAL: 0,
    INACTIVA: 0,
    POSIBLE_POSTRACION: 0,
    REVISION_REQUERIDA: 0
  };
  const evidence = [];

  addRuleEvidence({ scores, evidence, analysis });
  addPrimaryModelEvidence({ scores, evidence, analysis });
  addSupervisedEvidence({ scores, evidence, comparison });
  addAnomalyEvidence({ scores, evidence, analysis });
  addIndicatorEvidence({ scores, evidence, analysis });
  addConsistencyEvidence({ scores, evidence, analysis, comparison });
  dampenNormalScore(scores, analysis);

  const orderedEvidence = evidence.sort((a, b) => b.weight - a.weight);
  const total = Object.values(scores).reduce((sum, value) => sum + value, 0) || 1;
  const normalizedScores = Object.fromEntries(
    Object.entries(scores).map(([key, value]) => [key, round(value / total)])
  );
  const [estado, score] = Object.entries(normalizedScores).sort((a, b) => b[1] - a[1])[0];
  const confidence = round(score);
  const priority = priorityFromState(estado, confidence);

  return {
    status: 'ok',
    method: 'weighted_evidence_fusion',
    estado,
    label: FINAL_LABELS[estado] || estado,
    alertLevel: alertFromState(estado, priority),
    priority,
    confidence,
    reviewRequired: estado !== 'NORMAL',
    scores: normalizedScores,
    summary: buildSummary({ estado, confidence, evidence: orderedEvidence }),
    evidence: orderedEvidence.slice(0, 8)
  };
}

module.exports = {
  buildFinalAssessment
};
