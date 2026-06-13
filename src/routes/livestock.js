const express = require('express');
const { db, FieldValue } = require('../firebase');
const { requireApiKey } = require('../middleware/apiKey');
const { analyzeTelemetry } = require('../services/analysis');

const router = express.Router();

function toNumber(value, fieldName) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    throw new Error(`${fieldName} debe ser numerico`);
  }

  return number;
}

function readTemperature(body) {
  if (body.temperature !== undefined) {
    return toNumber(body.temperature, 'temperature');
  }

  if (body.temp !== undefined) {
    return toNumber(body.temp, 'temp');
  }

  return null;
}

function normalizeTelemetry(body) {
  const deviceId = String(body.deviceId || '').trim();

  if (!deviceId) {
    throw new Error('deviceId es obligatorio');
  }

  const ax = toNumber(body.ax, 'ax');
  const ay = toNumber(body.ay, 'ay');
  const az = toNumber(body.az, 'az');
  const pitch = toNumber(body.pitch, 'pitch');
  const roll = toNumber(body.roll, 'roll');
  const magnitud = body.magnitud !== undefined
    ? toNumber(body.magnitud, 'magnitud')
    : toNumber(body.magnitude, 'magnitude');
  const temperature = readTemperature(body);

  const data = {
    deviceId,
    animalId: body.animalId ? String(body.animalId).trim() : null,
    siniiga: body.siniiga ? String(body.siniiga).trim() : null,
    ax,
    ay,
    az,
    pitch,
    roll,
    magnitud,
    temperature,
    battery: body.battery !== undefined ? toNumber(body.battery, 'battery') : null,
    rssi: body.rssi !== undefined ? toNumber(body.rssi, 'rssi') : null,
    firmwareVersion: body.firmwareVersion ? String(body.firmwareVersion).trim() : null,
    source: body.source ? String(body.source).trim() : 'esp32-wifi',
    receivedAt: FieldValue.serverTimestamp()
  };

  return data;
}

function serializeDoc(doc) {
  const data = doc.data();

  return {
    id: doc.id,
    ...data
  };
}

router.post('/telemetry', requireApiKey, async (req, res) => {
  try {
    const data = normalizeTelemetry(req.body);

    const deviceRef = db.collection('livestock').doc(data.deviceId);
    const telemetryRef = await deviceRef.collection('telemetry').add(data);

    await deviceRef.set({
      deviceId: data.deviceId,
      animalId: data.animalId,
      siniiga: data.siniiga,
      lastSeenAt: FieldValue.serverTimestamp(),
      lastTelemetryId: telemetryRef.id,
      lastTelemetry: {
        ax: data.ax,
        ay: data.ay,
        az: data.az,
        pitch: data.pitch,
        roll: data.roll,
        magnitud: data.magnitud,
        temperature: data.temperature,
        battery: data.battery
      }
    }, { merge: true });

    return res.status(201).json({
      status: 'ok',
      id: telemetryRef.id,
      deviceId: data.deviceId
    });
  } catch (error) {
    return res.status(400).json({
      status: 'error',
      message: error.message
    });
  }
});

router.get('/devices', async (req, res) => {
  try {
    const snapshot = await db.collection('livestock').orderBy('lastSeenAt', 'desc').get();
    const devices = snapshot.docs.map(serializeDoc);

    return res.json({
      status: 'ok',
      total: devices.length,
      data: devices
    });
  } catch (error) {
    return res.status(500).json({ status: 'error', message: error.message });
  }
});

router.get('/last/:device', async (req, res) => {
  try {
    const snapshot = await db
      .collection('livestock')
      .doc(req.params.device)
      .collection('telemetry')
      .orderBy('receivedAt', 'desc')
      .limit(1)
      .get();

    return res.json({
      status: 'ok',
      data: snapshot.docs.map(serializeDoc)[0] || null
    });
  } catch (error) {
    return res.status(500).json({ status: 'error', message: error.message });
  }
});

router.get('/history/:device', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit || 200), 1000);

    const snapshot = await db
      .collection('livestock')
      .doc(req.params.device)
      .collection('telemetry')
      .orderBy('receivedAt', 'desc')
      .limit(limit)
      .get();

    return res.json({
      status: 'ok',
      total: snapshot.size,
      data: snapshot.docs.map(serializeDoc)
    });
  } catch (error) {
    return res.status(500).json({ status: 'error', message: error.message });
  }
});

router.get('/analysis/:device', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit || 100), 500);

    const snapshot = await db
      .collection('livestock')
      .doc(req.params.device)
      .collection('telemetry')
      .orderBy('receivedAt', 'desc')
      .limit(limit)
      .get();

    const records = snapshot.docs.map((doc) => doc.data());
    const analysis = analyzeTelemetry(records);

    return res.json({
      deviceId: req.params.device,
      ...analysis
    });
  } catch (error) {
    return res.status(500).json({ status: 'error', message: error.message });
  }
});

module.exports = router;
