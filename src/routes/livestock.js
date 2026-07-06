const express = require('express');
const { getDb, getFieldValue } = require('../firebase');
const { requireDashboardKey, requireTelemetryApiKey } = require('../middleware/apiKey');
const { analyzeTelemetry } = require('../services/analysis');
const { generateAssistantReply } = require('../services/assistant');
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
    source: normalizeText(body.source, 'source', { maxLength: 80 }) || 'esp32-wifi'
  };
}

function serializeDoc(doc) {
  const data = doc.data();

  return {
    id: doc.id,
    ...data
  };
}

function sendError(res, error) {
  const statusCode = error.statusCode || 500;

  return res.status(statusCode).json({
    status: 'error',
    message: statusCode >= 500 && !error.expose ? 'Error interno del servidor' : error.message
  });
}

async function applyCursor(query, collectionRef, cursor) {
  if (!cursor) {
    return query;
  }

  const cursorDoc = await collectionRef.doc(cursor).get();

  if (!cursorDoc.exists) {
    throw new ValidationError('cursor no existe');
  }

  return query.startAfter(cursorDoc);
}

function pageResponse(snapshot, limit, mapper = serializeDoc) {
  const docs = snapshot.docs.map(mapper);
  const hasMore = snapshot.size === limit;

  return {
    status: 'ok',
    total: docs.length,
    limit,
    nextCursor: hasMore ? snapshot.docs.at(-1)?.id || null : null,
    data: docs
  };
}

async function readAnalysisForDevice({ db, deviceId, limit }) {
  const snapshot = await db
    .collection('livestock')
    .doc(deviceId)
    .collection('telemetry')
    .orderBy('receivedAt', 'desc')
    .limit(limit)
    .get();
  const records = snapshot.docs.map((doc) => doc.data());
  const baseAnalysis = analyzeTelemetry(records);
  const analysis = {
    ...baseAnalysis,
    mlPrediction: predictWithModel(baseAnalysis),
    anomalyDetection: predictAnomaly(baseAnalysis)
  };
  const recommendations = getRecommendations({ analysis });

  return {
    records,
    latestRecord: records[0] || null,
    analysis,
    recommendations
  };
}

router.post('/telemetry', requireTelemetryApiKey, async (req, res) => {
  try {
    const db = getDb();
    const FieldValue = getFieldValue();
    const receivedAt = FieldValue.serverTimestamp();
    const data = {
      ...normalizeTelemetry(req.body),
      receivedAt
    };

    const deviceRef = db.collection('livestock').doc(data.deviceId);
    const telemetryRef = deviceRef.collection('telemetry').doc();
    const batch = db.batch();

    batch.set(telemetryRef, data);
    batch.set(deviceRef, {
      deviceId: data.deviceId,
      animalId: data.animalId,
      siniiga: data.siniiga,
      lastSeenAt: receivedAt,
      lastTelemetryId: telemetryRef.id,
      lastTelemetry: {
        ax: data.ax,
        ay: data.ay,
        az: data.az,
        pitch: data.pitch,
        roll: data.roll,
        magnitud: data.magnitud,
        temperature: data.temperature,
        temperatureCalibrated: data.temperatureCalibrated,
        temperatureCalibrationOffset: data.temperatureCalibrationOffset,
        temperatureSource: data.temperatureSource,
        battery: data.battery,
        rssi: data.rssi,
        firmwareVersion: data.firmwareVersion,
        source: data.source,
        receivedAt
      }
    }, { merge: true });

    await batch.commit();

    let alertNotification = null;

    try {
      const evaluated = await readAnalysisForDevice({
        db,
        deviceId: data.deviceId,
        limit: Number(process.env.ALERT_ANALYSIS_LIMIT || 100)
      });

      alertNotification = await evaluateAlertNotification({
        db,
        FieldValue,
        deviceId: data.deviceId,
        analysis: evaluated.analysis,
        recommendations: evaluated.recommendations,
        latestRecord: data
      });
    } catch (alertError) {
      alertNotification = {
        status: 'error',
        message: alertError.message
      };
    }

    return res.status(201).json({
      status: 'ok',
      id: telemetryRef.id,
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
    const db = getDb();
    const collectionRef = db.collection('livestock');
    const query = await applyCursor(
      collectionRef.orderBy('lastSeenAt', 'desc').limit(limit),
      collectionRef,
      cursor
    );
    const snapshot = await query.get();

    return res.json(pageResponse(snapshot, limit));
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/last/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const db = getDb();
    const snapshot = await db
      .collection('livestock')
      .doc(deviceId)
      .collection('telemetry')
      .orderBy('receivedAt', 'desc')
      .limit(1)
      .get();

    return res.json({
      status: 'ok',
      data: snapshot.docs.map(serializeDoc)[0] || null
    });
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/history/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const limit = parseLimit(req.query.limit, { defaultValue: 200, max: 1000 });
    const cursor = parseCursor(req.query.cursor);
    const db = getDb();
    const collectionRef = db
      .collection('livestock')
      .doc(deviceId)
      .collection('telemetry');
    const query = await applyCursor(
      collectionRef.orderBy('receivedAt', 'desc').limit(limit),
      collectionRef,
      cursor
    );
    const snapshot = await query.get();

    return res.json(pageResponse(snapshot, limit));
  } catch (error) {
    return sendError(res, error);
  }
});

router.get('/analysis/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const limit = parseLimit(req.query.limit, { defaultValue: 100, max: 500 });
    const db = getDb();
    const { analysis, recommendations } = await readAnalysisForDevice({ db, deviceId, limit });

    return res.json({
      deviceId,
      analysisMode: 'rules_with_optional_ml',
      ...analysis,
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

router.post('/simulator/generate', requireDashboardKey, async (req, res) => {
  try {
    const db = process.env.FIREBASE_KEY ? getDb() : null;
    const result = await generateVirtualTelemetry({ db, body: req.body || {} });

    return res.status(201).json(result);
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/assistant/:device', requireDashboardKey, async (req, res) => {
  try {
    const deviceId = validateDeviceId(req.params.device);
    const limit = parseLimit(req.body?.limit, { defaultValue: 100, max: 500 });
    const question = normalizeText(req.body?.question, 'question', { required: true, maxLength: 1000 });
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const db = getDb();
    const { analysis } = await readAnalysisForDevice({ db, deviceId, limit });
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
    const limit = parseLimit(req.body?.limit, { defaultValue: 100, max: 500 });
    const force = optionalBoolean(req.body?.force, true);
    const dryRun = optionalBoolean(req.body?.dryRun, true);
    const db = getDb();
    const FieldValue = getFieldValue();
    const { analysis, recommendations, latestRecord } = await readAnalysisForDevice({ db, deviceId, limit });
    const notification = await evaluateAlertNotification({
      db,
      FieldValue,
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
