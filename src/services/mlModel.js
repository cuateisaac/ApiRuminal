const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_MODEL_PATH = path.resolve(process.cwd(), 'models', 'ruminal_model.json');
const DEFAULT_ANOMALY_MODEL_PATH = path.resolve(process.cwd(), 'models', 'anomaly_model.json');

let cachedModel = null;
let cachedMtimeMs = null;
let cachedPath = null;
let cachedAnomalyModel = null;
let cachedAnomalyMtimeMs = null;
let cachedAnomalyPath = null;

function resolveModelPath() {
  return path.resolve(process.cwd(), process.env.ML_MODEL_PATH || DEFAULT_MODEL_PATH);
}

function resolveAnomalyModelPath() {
  return path.resolve(process.cwd(), process.env.ANOMALY_MODEL_PATH || DEFAULT_ANOMALY_MODEL_PATH);
}

function loadJsonModel({ modelPath, cached, cachedMtimeMsValue, cachedPathValue, status }) {
  if (!fs.existsSync(modelPath)) {
    return {
      available: false,
      status,
      modelPath
    };
  }

  const stat = fs.statSync(modelPath);

  if (cached && cachedPathValue === modelPath && cachedMtimeMsValue === stat.mtimeMs) {
    return {
      available: true,
      model: cached,
      modelPath
    };
  }

  const model = JSON.parse(fs.readFileSync(modelPath, 'utf8'));

  return {
    available: true,
    model,
    modelPath,
    mtimeMs: stat.mtimeMs
  };
}

function loadModel() {
  const modelPath = resolveModelPath();
  const loaded = loadJsonModel({
    modelPath,
    cached: cachedModel,
    cachedMtimeMsValue: cachedMtimeMs,
    cachedPathValue: cachedPath,
    status: 'model_not_found'
  });

  if (!loaded.available || loaded.mtimeMs === undefined) {
    return loaded;
  }

  cachedModel = loaded.model;
  cachedMtimeMs = loaded.mtimeMs;
  cachedPath = modelPath;

  return {
    available: true,
    model: cachedModel,
    modelPath
  };
}

function loadAnomalyModel() {
  const modelPath = resolveAnomalyModelPath();
  const loaded = loadJsonModel({
    modelPath,
    cached: cachedAnomalyModel,
    cachedMtimeMsValue: cachedAnomalyMtimeMs,
    cachedPathValue: cachedAnomalyPath,
    status: 'anomaly_model_not_found'
  });

  if (!loaded.available || loaded.mtimeMs === undefined) {
    return loaded;
  }

  cachedAnomalyModel = loaded.model;
  cachedAnomalyMtimeMs = loaded.mtimeMs;
  cachedAnomalyPath = modelPath;

  return {
    available: true,
    model: cachedAnomalyModel,
    modelPath
  };
}

function averagePathLength(sampleCount) {
  if (sampleCount <= 1) {
    return 0;
  }

  if (sampleCount === 2) {
    return 1;
  }

  return 2 * (Math.log(sampleCount - 1) + 0.5772156649) - (2 * (sampleCount - 1)) / sampleCount;
}

function anomalyVectorFromFeatureMap(model, featureMap) {
  const imputeValues = model.imputeValues || {};

  return model.featureNames.map((name) => {
    const value = Number(featureMap[name]);

    if (Number.isFinite(value)) {
      return value;
    }

    return numberOrZero(imputeValues[name]);
  });
}

function anomalyPathLength(tree, vector) {
  let node = tree.nodes[0];
  let depth = 0;

  while (node && node.left !== -1 && node.right !== -1) {
    const value = vector[node.featureIndex];
    node = tree.nodes[value <= node.threshold ? node.left : node.right];
    depth += 1;
  }

  return depth + averagePathLength(node?.samples || 1);
}

function anomalySeverity({ isAnomaly, anomalyScore, threshold }) {
  if (!isAnomaly) {
    return 'normal';
  }

  const margin = anomalyScore - threshold;

  if (margin >= 0.2) {
    return 'alta';
  }

  if (margin >= 0.08) {
    return 'media';
  }

  return 'baja';
}

function predictAnomaly(analysis) {
  const loaded = loadAnomalyModel();

  if (!loaded.available) {
    return {
      status: loaded.status,
      enabled: false,
      modelPath: loaded.modelPath
    };
  }

  try {
    const featureMap = buildFeatureMap(analysis);
    const vector = anomalyVectorFromFeatureMap(loaded.model, featureMap);
    const pathLengthTotal = loaded.model.trees.reduce(
      (total, tree) => total + anomalyPathLength(tree, vector),
      0
    );
    const averageDepth = pathLengthTotal / loaded.model.trees.length;
    const normalizer = averagePathLength(loaded.model.maxSamples || 1) || 1;
    const anomalyScore = Math.pow(2, -averageDepth / normalizer);
    const scoreSample = -anomalyScore;
    const decisionScore = scoreSample - Number(loaded.model.offset || -0.5);
    const threshold = -Number(loaded.model.offset || -0.5);
    const isAnomaly = decisionScore < 0;

    return {
      status: 'ok',
      enabled: true,
      modelVersion: loaded.model.modelVersion,
      modelType: loaded.model.modelType,
      estado: isAnomaly ? 'ANOMALIA_DETECTADA' : 'SIN_ANOMALIA',
      isAnomaly,
      severity: anomalySeverity({ isAnomaly, anomalyScore, threshold }),
      anomalyScore: Number(anomalyScore.toFixed(4)),
      decisionScore: Number(decisionScore.toFixed(4)),
      threshold: Number(threshold.toFixed(4)),
      featureWindow: 'latest',
      featureNames: loaded.model.featureNames,
      message: isAnomaly
        ? 'Comportamiento atipico detectado. Revisar y etiquetar esta ventana.'
        : 'La ventana coincide con patrones conocidos.'
    };
  } catch (error) {
    return {
      status: 'anomaly_prediction_error',
      enabled: false,
      message: error.message
    };
  }
}

function numberOrZero(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function secondsBetween(startAt, endAt) {
  if (!startAt || !endAt) {
    return 0;
  }

  const start = new Date(startAt).getTime();
  const end = new Date(endAt).getTime();

  if (Number.isNaN(start) || Number.isNaN(end)) {
    return 0;
  }

  return Math.max(0, (end - start) / 1000);
}

function selectFeatureWindow(analysis) {
  const windows = analysis?.mlFeatures?.windows;

  if (Array.isArray(windows) && windows.length) {
    return windows.at(-1);
  }

  return analysis?.mlFeatures?.summary || {};
}

function buildFeatureMap(analysis) {
  const window = selectFeatureWindow(analysis);
  const indicators = analysis?.indicators || {};

  return {
    durationSeconds: secondsBetween(window.startAt, window.endAt),
    recordCount: window.count ?? analysis?.total ?? 0,
    avgMagnitude: window.avgMagnitude,
    magnitudeStdDev: window.magnitudeStdDev,
    avgMovementIntensity: window.avgMovementIntensity,
    avgTemperature: window.avgTemperature,
    minTemperature: window.minTemperature,
    maxTemperature: window.maxTemperature,
    avgRollAbs: window.avgRollAbs,
    maxRollAbs: window.maxRollAbs,
    avgPitch: window.avgPitch,
    immobilePercent: window.immobilePercent ?? indicators.porcentajeInmovil,
    lyingPercent: window.lyingPercent ?? indicators.porcentajeAcostado,
    feverPercent: window.feverPercent ?? indicators.porcentajeFiebre,
    hypothermiaPercent: window.hypothermiaPercent ?? indicators.porcentajeHipotermia,
    temperatureRecords: indicators.registrosConTemperatura ?? 0
  };
}

function vectorFromFeatureMap(model, featureMap) {
  return model.featureNames.map((name) => numberOrZero(featureMap[name]));
}

function walkTree(tree, vector) {
  let node = tree.nodes[0];

  while (node && node.left !== -1 && node.right !== -1) {
    const value = vector[node.featureIndex];
    node = tree.nodes[value <= node.threshold ? node.left : node.right];
  }

  return node?.probabilities || [];
}

function addProbabilities(total, probabilities) {
  probabilities.forEach((value, index) => {
    total[index] = (total[index] || 0) + value;
  });
}

function predictProbabilities(model, vector) {
  if (model.modelType === 'decision_tree') {
    return walkTree(model.tree, vector);
  }

  if (model.modelType === 'random_forest') {
    const total = new Array(model.classes.length).fill(0);

    model.trees.forEach((tree) => {
      addProbabilities(total, walkTree(tree, vector));
    });

    return total.map((value) => value / model.trees.length);
  }

  throw new Error(`Tipo de modelo no soportado por la API: ${model.modelType}`);
}

function probabilitiesToObject(classes, probabilities) {
  return classes.reduce((result, label, index) => {
    result[label] = Number((probabilities[index] || 0).toFixed(4));
    return result;
  }, {});
}

function predictWithModel(analysis) {
  const loaded = loadModel();

  if (!loaded.available) {
    return {
      status: loaded.status,
      enabled: false,
      modelPath: loaded.modelPath
    };
  }

  try {
    const featureMap = buildFeatureMap(analysis);
    const vector = vectorFromFeatureMap(loaded.model, featureMap);
    const probabilities = predictProbabilities(loaded.model, vector);
    const bestIndex = probabilities.reduce((best, value, index) => (
      value > probabilities[best] ? index : best
    ), 0);

    return {
      status: 'ok',
      enabled: true,
      modelVersion: loaded.model.modelVersion,
      modelType: loaded.model.modelType,
      estado: loaded.model.classes[bestIndex],
      confidence: Number((probabilities[bestIndex] || 0).toFixed(4)),
      probabilities: probabilitiesToObject(loaded.model.classes, probabilities),
      featureWindow: 'latest',
      featureNames: loaded.model.featureNames
    };
  } catch (error) {
    return {
      status: 'prediction_error',
      enabled: false,
      message: error.message
    };
  }
}

module.exports = {
  buildFeatureMap,
  loadModel,
  loadAnomalyModel,
  predictAnomaly,
  predictWithModel
};
