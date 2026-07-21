const express = require('express');
const livestockRepository = require('../repositories/livestockRepository');
const { requireDashboardKey, requireTelemetryApiKey } = require('../middleware/apiKey');
const { analyzeTelemetry } = require('../services/analysis');
const { generateAssistantReply, generateModelInterpretation, listOllamaModels } = require('../services/assistant');
const { buildFinalAssessment } = require('../services/finalAssessment');
const { compareSupervisedModels } = require('../services/modelComparison');
const { predictAnomaly, predictWithModel } = require('../services/mlModel');
const { evaluateAlertNotification } = require('../services/notifications');
const { getRecommendations } = require('../services/recommendations');
const { generateVirtualTelemetry } = require('../services/simulator');
const { runTrainingPipeline } = require('../services/trainingRunner');
const { buildTrainingStatus } = require('../services/trainingStatus');
const {
  ValidationError,
  assertObject,
  normalizeText,
  optionalNumber,
  parseCursor,
  parseLimit,
  toNumber,
  validateDeviceId
} = require('../utils/validation');

const router = express.Router();
function readTemperature(body) {
  if (body.temperature !== undefined) {
    return toNumber(body.temperature, 'temperature');
  }

  if (body.temp !== undefined) {
    return toNumber(body.temp, 'temp');
  }

  return null;
}

function normalizeBoolean(value) {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false' || value === undefined || value === null) return false;

  throw new ValidationError('temperatureCalibrated debe ser booleano');
}

function optionalBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;

  throw new ValidationError('valor booleano invalido');
}

function readReceivedAt(value) {
  if (value === undefined || value === null || value === '') {
    return new Date();
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new ValidationError('receivedAt debe ser una fecha valida');
  }

  return date;
}

function normalizeTelemetry(body) {
  assertObject(body);

  const deviceId = validateDeviceId(body.deviceId);
  const ax = toNumber(body.ax, 'ax');
  const ay = toNumber(body.ay, 'ay');
  const az = toNumber(body.az, 'az');
  const pitch = toNumber(body.pitch, 'pitch');
  const roll = toNumber(body.roll, 'roll');
  const magnitud = body.magnitud !== undefined
    ? toNumber(body.magnitud, 'magnitud')
    : toNumber(body.magnitude, 'magnitude');
  const temperature = readTemperature(body);
  const temperatureCalibrated = normalizeBoolean(body.temperatureCalibrated);
  const temperatureCalibrationOffset = optionalNumber(
    body.temperatureCalibrationOffset,
    'temperatureCalibrationOffset'
  );

  return {
    deviceId,
    animalId: normalizeText(body.animalId, 'animalId', { maxLength: 80 }),
    siniiga: normalizeText(body.siniiga, 'siniiga', { maxLength: 80 }),
    ax,
    ay,
    az,
    pitch,
    roll,
    magnitud,
    temperature,
    temperatureCalibrated,
    temperatureCalibrationOffset,
    temperatureSource: normalizeText(body.temperatureSource, 'temperatureSource', { maxLength: 80 }) || 'mpu6050_sensor',
    battery: optionalNumber(body.battery, 'battery'),
    rssi: optionalNumber(body.rssi, 'rssi'),
    firmwareVersion: normalizeText(body.firmwareVersion, 'firmwareVersion', { maxLength: 80 }),
    source: normalizeText(body.source, 'source', { maxLength: 80 }) || 'esp32-wifi',
    scenario: normalizeText(body.scenario, 'scenario', { maxLength: 80 }),
    behaviorState: normalizeText(body.behaviorState, 'behaviorState', { maxLength: 80 }),
    sampleIndex: optionalNumber(body.sampleIndex, 'sampleIndex'),
    receivedAt: readReceivedAt(body.receivedAt)
  };
}

function normalizeAiLabel(value) {
  const label = String(value || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();

  if (!label || label.length > 80) {
    throw new ValidationError('Etiqueta no valida');
  }

  return label;
}

function encodeCandidateId({ deviceId, startAt, endAt }) {
  return Buffer.from([deviceId, startAt, endAt].join('|')).toString('base64url');
}

function sendError(res, error) {
  const statusCode = error.statusCode || 500;

  return res.status(statusCode).json({
    status: 'error',
    message: statusCode >= 500 && !error.expose ? 'Error interno del servidor' : error.message
  });
}

async function readAnalysisForDevice({ deviceId, limit }) {
  const page = await livestockRepository.getTelemetryHistory({ deviceId, limit, cursor: null });
  const records = page.data;
  const baseAnalysis = analyzeTelemetry(records);
  const analysis = {
    ...baseAnalysis,
    mlPrediction: predictWithModel(baseAnalysis),
    anomalyDetection: predictAnomaly(baseAnalysis)
  };

  analysis.finalAssessment = buildFinalAssessment({ analysis });

  const recommendations = getRecommendations({ analysis });

  return {
    records,
    latestRecord: records[0] || null,
    analysis,
    recommendations
  };
}

function suggestedLabelFromAnalysis(analysis) {
  const indicators = analysis?.indicators || {};

  if (Number(indicators.porcentajeFiebre || 0) >= 30) {
    return 'TEMPERATURA_ALTA';
  }

  if (Number(indicators.porcentajeHipotermia || 0) >= 30) {
    return 'TEMPERATURA_BAJA';
  }

  if (Number(indicators.porcentajeAcostado || 0) >= 50) {
    return 'POSTURA_ANOMALA';
  }

  return 'ANOMALIA_ATIPICA';
}

function buildAnomalyCandidate({ device, analysis, latestRecord, records }) {
  const anomaly = analysis?.anomalyDetection;
  const indicators = analysis?.indicators || {};
  const summary = analysis?.mlFeatures?.summary || {};
  const hasDetectorAnomaly = anomaly?.status === 'ok' && anomaly.isAnomaly === true;
  const hasTemperatureSignal =
    Number(indicators.porcentajeFiebre || 0) >= 30 ||
    Number(indicators.porcentajeHipotermia || 0) >= 30;

  if (!hasDetectorAnomaly && !hasTemperatureSignal) {
    return null;
  }

  const startAt = summary.startAt || records.at(-1)?.receivedAt || latestRecord?.receivedAt || null;
  const endAt = summary.endAt || latestRecord?.receivedAt || records[0]?.receivedAt || null;

  if (!startAt || !endAt) {
    return null;
  }

  return {
    id: encodeCandidateId({ deviceId: device.deviceId, startAt, endAt }),
    deviceId: device.deviceId,
    animalId: device.animalId || latestRecord?.animalId || null,
    siniiga: device.siniiga || latestRecord?.siniiga || null,
    startAt,
    endAt,
    records: analysis.total || records.length,
    suggestedLabel: suggestedLabelFromAnalysis(analysis),
    estado: analysis.estado,
    alertLevel: analysis.alertLevel,
    reasons: analysis.reasons || [],
    indicators,
    anomaly: anomaly || null,
    latestRecord
  };
}

async function listAiAnomalies({ deviceLimit, historyLimit }) {
  const devicesPayload = await livestockRepository.listDevices({ limit: deviceLimit, cursor: null });
  const candidates = [];

  for (const device of devicesPayload.data) {
    const deviceId = device.deviceId;
    if (!deviceId) continue;

    const evaluated = await readAnalysisForDevice({ deviceId, limit: historyLimit });
    const candidate = buildAnomalyCandidate({
      device,
      analysis: evaluated.analysis,
      latestRecord: evaluated.latestRecord,
      records: evaluated.records
    });

    if (candidate) {
      candidates.push(candidate);
    }
  }

  return candidates.sort((a, b) => new Date(b.endAt).getTime() - new Date(a.endAt).getTime());
}

function labelCounts(labels) {
  return labels.reduce((counts, label) => {
    counts[label.estadoEsperado] = (counts[label.estadoEsperado] || 0) + 1;
    return counts;
  }, {});
}

async function buildFleetAssistantContext({ deviceId, historyLimit }) {
  const devicesPayload = await livestockRepository.listDevices({ limit: 50, cursor: null });
  const labels = await livestockRepository.listTrainingLabels({ limit: 500 });
  const anomalies = await listAiAnomalies({ deviceLimit: 30, historyLimit });
  const context = [
    {
      title: 'Hato monitoreado',
      content: `${devicesPayload.total} dispositivos registrados. ${anomalies.length} ventanas requieren revision.`
    },
    {
      title: 'Etiquetas de entrenamiento',
      content: JSON.stringify(labelCounts(labels))
    }
  ];

  if (anomalies.length) {
    context.push({
      title: 'Anomalias recientes',
      content: anomalies.slice(0, 5).map((item) => (
        `${item.deviceId}: ${item.suggestedLabel}, ${item.records} lecturas, termina ${item.endAt}`
      )).join(' | ')
    });
  }

  if (deviceId) {
    const evaluated = await readAnalysisForDevice({ deviceId, limit: historyLimit });
    context.push({
      title: `Animal seleccionado ${deviceId}`,
      content: [
        `Estado ${evaluated.analysis.estado}`,
        `alerta ${evaluated.analysis.alertLevel}`,
        `lecturas ${evaluated.analysis.total}`,
        `razones ${(evaluated.analysis.reasons || []).join(' ')}`
      ].join(', ')
    });
  }

  return context;
}

router.post('/telemetry', requireTelemetryApiKey, async (req, res) => {
  try {
    const data = normalizeTelemetry(req.body);
    const saved = await livestockRepository.insertTelemetry(data);
    let alertNotification = null;

    try {
      const evaluated = await readAnalysisForDevice({
        deviceId: data.deviceId,
        limit: Number(process.env.ALERT_ANALYSIS_LIMIT || 100)
      });

      alertNotification = await evaluateAlertNotification({
        repository: livestockRepository,
        deviceId: data.deviceId,
        analysis: evaluated.analysis,
        recommendations: evaluated.recommendations,
        latestRecord: saved
      });
    } catch (alertError) {
      alertNotification = {
        status: 'error',
        message: alertError.message
      };
    }

    return res.status(201).json({
      status: 'ok',
      id: saved.id,
      deviceId: data.deviceId,
      alertNotification
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/devices', requireDashboardKey, async (req, res) => {
  try {
    const limit = parseLimit(req.query.limit, { defaultValue: 200, max: 1000 });
    const cursor = parseCursor(req.query.cursor);

    return res.json(await livestockRepository.listDevices({ limit, cursor }));
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/last/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);

    return res.json({
      status: 'ok',
      data: await livestockRepository.getLastTelemetry(deviceId)
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/history/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const limit = parseLimit(req.query.limit, { defaultValue: 120, max: 1000 });
    const cursor = parseCursor(req.query.cursor);

    return res.json(await livestockRepository.getTelemetryHistory({ deviceId, limit, cursor }));
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/analysis/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const limit = parseLimit(req.query.limit, { defaultValue: 120, max: 500 });
    const { analysis, recommendations } = await readAnalysisForDevice({ deviceId, limit });
    const modelComparison = await compareSupervisedModels(analysis);

    analysis.finalAssessment = buildFinalAssessment({ analysis, comparison: modelComparison });

    return res.json({
      deviceId,
      analysisMode: 'weighted_evidence_fusion',
      ...analysis,
      modelComparison,
      recommendations
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/ml/status', requireDashboardKey, (req, res) => {
  try {
    return res.json(buildTrainingStatus());
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/ml/train', requireDashboardKey, async (req, res) => {
  try {
    const result = await runTrainingPipeline(req.body || {});

    return res.json(result);
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/ai/anomalies', requireDashboardKey, async (req, res) => {
  try {
    const deviceLimit = parseLimit(req.query.limit, { defaultValue: 50, max: 200 });
    const historyLimit = parseLimit(req.query.historyLimit, { defaultValue: 120, max: 500 });
    const labels = await livestockRepository.listTrainingLabels({ limit: 500 });
    const data = await listAiAnomalies({ deviceLimit, historyLimit });

    return res.json({
      status: 'ok',
      total: data.length,
      savedLabels: {
        total: labels.length,
        counts: labelCounts(labels)
      },
      data
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/ai/labels', requireDashboardKey, async (req, res) => {
  try {
    const limit = parseLimit(req.query.limit, { defaultValue: 500, max: 2000 });
    const data = await livestockRepository.listTrainingLabels({ limit });

    return res.json({
      status: 'ok',
      total: data.length,
      counts: labelCounts(data),
      data
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/ai/model-comparison/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const limit = parseLimit(req.query.limit, { defaultValue: 120, max: 500 });
    const { analysis, latestRecord, records } = await readAnalysisForDevice({ deviceId, limit });
    const comparison = await compareSupervisedModels(analysis);
    const finalAssessment = buildFinalAssessment({ analysis, comparison });

    return res.json({
      status: 'ok',
      deviceId,
      latestRecord,
      records: records.length,
      finalAssessment,
      analysis: {
        estado: analysis.estado,
        alertLevel: analysis.alertLevel,
        indicators: analysis.indicators,
        reasons: analysis.reasons,
        mlFeatures: analysis.mlFeatures,
        mlPrediction: analysis.mlPrediction,
        anomalyDetection: analysis.anomalyDetection,
        finalAssessment
      },
      comparison
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/ai/models/interpretation', requireDashboardKey, async (req, res) => {
  try {
    assertObject(req.body);

    const model = normalizeText(req.body?.model, 'model', { maxLength: 200 });
    const trainingStatus = req.body?.trainingStatus && typeof req.body.trainingStatus === 'object'
      ? req.body.trainingStatus
      : {};
    const models = Array.isArray(req.body?.models)
      ? req.body.models.slice(0, 8).filter((item) => item && typeof item === 'object')
      : [];
    const interpretation = await generateModelInterpretation({
      trainingStatus,
      models,
      model
    });

    return res.json({
      status: 'ok',
      interpretation
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/ai/anomalies/label', requireDashboardKey, async (req, res) => {
  try {
    assertObject(req.body);

    const deviceId = validateDeviceId(req.body.deviceId);
    const startAt = readReceivedAt(req.body.startAt);
    const endAt = readReceivedAt(req.body.endAt);
    const estadoEsperado = normalizeAiLabel(req.body.estadoEsperado);
    const notes = normalizeText(req.body.notes, 'notes', { maxLength: 500 });
    const label = await livestockRepository.saveTrainingLabel({
      deviceId,
      estadoEsperado,
      startAt,
      endAt,
      source: 'ai_anomaly_review',
      notes,
      payload: {
        candidateId: req.body.candidateId || null,
        suggestedLabel: req.body.suggestedLabel || null,
        indicators: req.body.indicators || null,
        anomaly: req.body.anomaly || null
      }
    });

    return res.status(201).json({
      status: 'ok',
      label
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/simulator/generate', requireDashboardKey, async (req, res) => {
  try {
    const result = await generateVirtualTelemetry({
      repository: livestockRepository,
      body: req.body || {}
    });

    return res.status(201).json(result);
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/assistant/models', requireDashboardKey, async (req, res) => {
  try {
    return res.json(await listOllamaModels());
  } catch (error) {
    error.expose = true;
    return sendError(res, error);
  }
});

router.post('/assistant', requireDashboardKey, async (req, res) => {
  try {
    const question = normalizeText(req.body?.question, 'question', { required: true, maxLength: 6000 });
    const model = normalizeText(req.body?.model, 'model', { maxLength: 200 });
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const historyLimit = parseLimit(req.body?.limit, { defaultValue: 120, max: 500 });
    const deviceId = req.body?.deviceId ? validateDeviceId(req.body.deviceId) : null;
    const context = await buildFleetAssistantContext({ deviceId, historyLimit });
    const extraContext = Array.isArray(req.body?.extraContext)
      ? req.body.extraContext
        .filter((item) => item && typeof item === 'object')
        .slice(0, 5)
        .map((item, index) => ({
          id: normalizeText(item.id, 'id', { maxLength: 80 }) || `contexto-${index + 1}`,
          title: normalizeText(item.title, 'title', { maxLength: 120 }) || `Contexto ${index + 1}`,
          content: normalizeText(item.content, 'content', { maxLength: 4000 }) || ''
        }))
      : [];
    const analysis = {
      estado: 'HATO_MONITOREADO',
      alertLevel: context.some((item) => item.title === 'Anomalias recientes') ? 'warning' : 'normal',
      indicators: {},
      reasons: [...context, ...extraContext].map((item) => `${item.title}: ${item.content}`)
    };
    const assistant = await generateAssistantReply({
      deviceId: deviceId || 'HATO',
      question,
      analysis,
      history,
      extraContext: [...context, ...extraContext],
      model
    });

    return res.json({
      scope: deviceId ? 'device_and_fleet' : 'fleet',
      deviceId,
      assistant
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/assistant/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const limit = parseLimit(req.body?.limit, { defaultValue: 120, max: 500 });
    const question = normalizeText(req.body?.question, 'question', { required: true, maxLength: 6000 });
    const model = normalizeText(req.body?.model, 'model', { maxLength: 200 });
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const { analysis } = await readAnalysisForDevice({ deviceId, limit });
    const assistant = await generateAssistantReply({
      deviceId,
      question,
      analysis,
      history,
      model
    });

    return res.json({
      deviceId,
      analysis: {
        estado: analysis.estado,
        alertLevel: analysis.alertLevel,
        anomalyDetection: analysis.anomalyDetection,
        indicators: analysis.indicators,
        reasons: analysis.reasons
      },
      assistant
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/assistant-demo/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const question = normalizeText(req.body?.question, 'question', { required: true, maxLength: 1000 });
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const analysis = req.body?.analysis && typeof req.body.analysis === 'object'
      ? req.body.analysis
      : {
          estado: 'SIN_DATOS',
          alertLevel: 'none',
          indicators: {},
          reasons: []
        };
    const assistant = await generateAssistantReply({
      deviceId,
      question,
      analysis,
      history
    });

    return res.json({
      deviceId,
      analysis: {
        estado: analysis.estado,
        alertLevel: analysis.alertLevel,
        anomalyDetection: analysis.anomalyDetection,
        indicators: analysis.indicators || {},
        reasons: analysis.reasons || []
      },
      assistant
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/alerts/test/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const limit = parseLimit(req.body?.limit, { defaultValue: 120, max: 500 });
    const force = optionalBoolean(req.body?.force, true);
    const dryRun = optionalBoolean(req.body?.dryRun, true);
    const { analysis, recommendations, latestRecord } = await readAnalysisForDevice({ deviceId, limit });
    const notification = await evaluateAlertNotification({
      repository: livestockRepository,
      deviceId,
      analysis,
      recommendations,
      latestRecord,
      force,
      dryRun
    });

    return res.json({
      deviceId,
      dryRun,
      force,
      analysis: {
        estado: analysis.estado,
        alertLevel: analysis.alertLevel,
        anomalyDetection: analysis.anomalyDetection,
        indicators: analysis.indicators,
        reasons: analysis.reasons
      },
      notification
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/alerts-demo/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const force = optionalBoolean(req.body?.force, true);
    const dryRun = optionalBoolean(req.body?.dryRun, true);
    const analysis = req.body?.analysis && typeof req.body.analysis === 'object'
      ? req.body.analysis
      : {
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
        };
    const recommendations = getRecommendations({ analysis });
    const notification = await evaluateAlertNotification({
      repository: livestockRepository,
      deviceId,
      analysis,
      recommendations,
      latestRecord: req.body?.latestRecord || {},
      force,
      dryRun
    });

    return res.json({
      deviceId,
      dryRun,
      force,
      analysis: {
        estado: analysis.estado,
        alertLevel: analysis.alertLevel,
        anomalyDetection: analysis.anomalyDetection,
        indicators: analysis.indicators || {},
        reasons: analysis.reasons || []
      },
      notification
    });
  } catch (error) {
    return sendError(res, error);
  }
});

module.exports = router;
module.exports.normalizeTelemetry = normalizeTelemetry;
