const { ValidationError, normalizeText, validateDeviceId } = require('../utils/validation');

const SCENARIOS = new Set(['normal', 'inactiva', 'postracion', 'anomalia']);
const DEFAULT_API_URL = 'https://apiruminal.onrender.com';

function readPositiveInteger(value, fallback, fieldName) {
  const number = value === undefined || value === null || value === ''
    ? fallback
    : Number(value);

  if (!Number.isInteger(number) || number <= 0) {
    throw new ValidationError(`${fieldName} debe ser un entero positivo`);
  }

  return number;
}

function readScenario(value) {
  const scenario = String(value || 'normal').trim().toLowerCase();

  if (!SCENARIOS.has(scenario)) {
    throw new ValidationError('scenario debe ser normal, inactiva, postracion o anomalia');
  }

  return scenario;
}

function readStartAt(value) {
  if (!value) {
    return new Date();
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new ValidationError('startAt debe ser una fecha valida');
  }

  return date;
}

function round(value, decimals = 3) {
  return Number(value.toFixed(decimals));
}

function wave(index, size = 6) {
  return Math.sin((index / size) * Math.PI * 2);
}

function scenarioValues(scenario, index) {
  if (scenario === 'inactiva') {
    return {
      ax: round(0.04 + wave(index, 10) * 0.004),
      ay: round(0.03 + wave(index, 9) * 0.004),
      az: round(9.81 + wave(index, 8) * 0.015),
      magnitud: round(9.81 + wave(index, 12) * 0.02),
      pitch: round(1.2 + wave(index, 20) * 0.2, 2),
      roll: round(2.1 + wave(index, 18) * 0.2, 2),
      temperature: round(38.7 + wave(index, 15) * 0.08, 2)
    };
  }

  if (scenario === 'postracion') {
    return {
      ax: round(0.05 + wave(index, 10) * 0.004),
      ay: round(0.08 + wave(index, 9) * 0.005),
      az: round(9.8 + wave(index, 8) * 0.012),
      magnitud: round(9.8 + wave(index, 12) * 0.02),
      pitch: round(2.5 + wave(index, 20) * 0.25, 2),
      roll: round(63 + wave(index, 18) * 0.7, 2),
      temperature: round(38.9 + wave(index, 16) * 0.1, 2)
    };
  }

  if (scenario === 'anomalia') {
    const direction = index % 2 === 0 ? 1 : -1;

    return {
      ax: round(direction * (4.2 + wave(index, 5) * 1.5)),
      ay: round(-direction * (3.1 + wave(index, 4) * 1.2)),
      az: round(7.2 + wave(index, 3) * 3.4),
      magnitud: round(12.6 + Math.abs(wave(index, 3)) * 3.2),
      pitch: round(direction * (58 + Math.abs(wave(index, 4)) * 20), 2),
      roll: round(-direction * (72 + Math.abs(wave(index, 5)) * 18), 2),
      temperature: round(index % 5 === 0 ? 40.6 : 37.9 + wave(index, 6) * 0.35, 2)
    };
  }

  return {
    ax: round(0.22 + wave(index, 5) * 0.12),
    ay: round(0.14 + wave(index, 7) * 0.1),
    az: round(9.42 + wave(index, 9) * 0.24),
    magnitud: round(9.55 + wave(index, 6) * 0.38),
    pitch: round(-4 + wave(index, 8) * 9, 2),
    roll: round(-6 + wave(index, 10) * 11, 2),
    temperature: round(38.5 + wave(index, 12) * 0.18, 2)
  };
}

function buildRecords({ deviceId, animalId, siniiga, scenario, records, intervalSeconds, startAt }) {
  return Array.from({ length: records }, (_, index) => {
    const receivedAt = new Date(startAt.getTime() + index * intervalSeconds * 1000);

    return {
      deviceId,
      animalId,
      siniiga,
      ...scenarioValues(scenario, index),
      temperatureCalibrated: true,
      temperatureCalibrationOffset: 0,
      temperatureSource: 'simulador-virtual',
      battery: round(3.92 - index * 0.0008, 3),
      rssi: -58 - (index % 12),
      firmwareVersion: 'bolo-virtual-1.0.0',
      source: 'virtual-simulator',
      scenario,
      receivedAt
    };
  });
}

async function commitInChunks(db, writes, chunkSize = 450) {
  for (let index = 0; index < writes.length; index += chunkSize) {
    const batch = db.batch();
    writes.slice(index, index + chunkSize).forEach((write) => {
      batch.set(write.ref, write.data, write.options);
    });
    await batch.commit();
  }
}

async function generateVirtualTelemetry({ db, body = {} }) {
  const deviceId = validateDeviceId(body.deviceId || 'BOLO-VIRTUAL-001');
  const scenario = readScenario(body.scenario);
  const records = Math.min(readPositiveInteger(body.records, 120, 'records'), 1000);
  const intervalSeconds = Math.min(readPositiveInteger(body.intervalSeconds, 5, 'intervalSeconds'), 3600);
  const startAt = readStartAt(body.startAt);
  const animalId = normalizeText(body.animalId, 'animalId', { maxLength: 80 }) || `VACA-${deviceId}`;
  const siniiga = normalizeText(body.siniiga, 'siniiga', { maxLength: 80 }) || `SIM-${deviceId}`;
  const telemetry = buildRecords({
    deviceId,
    animalId,
    siniiga,
    scenario,
    records,
    intervalSeconds,
    startAt
  });

  if (!db) {
    return sendTelemetryToApi({
      telemetry,
      deviceId,
      animalId,
      siniiga,
      scenario
    });
  }

  const deviceRef = db.collection('livestock').doc(deviceId);
  const telemetryCollection = deviceRef.collection('telemetry');
  const writes = telemetry.map((record) => ({
    ref: telemetryCollection.doc(),
    data: record
  }));
  const lastTelemetry = telemetry.at(-1);

  writes.push({
    ref: deviceRef,
    data: {
      deviceId,
      animalId,
      siniiga,
      lastSeenAt: lastTelemetry.receivedAt,
      virtual: true,
      virtualScenario: scenario,
      lastTelemetry
    },
    options: { merge: true }
  });

  await commitInChunks(db, writes);

  return {
    status: 'ok',
    deviceId,
    animalId,
    siniiga,
    scenario,
    recordsCreated: telemetry.length,
    startAt: telemetry[0]?.receivedAt.toISOString() || null,
    endAt: lastTelemetry?.receivedAt.toISOString() || null,
    message: 'Bolo virtual generado correctamente'
  };
}

function trimBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

async function sendTelemetryToApi({ telemetry, deviceId, animalId, siniiga, scenario }) {
  const baseUrl = trimBaseUrl(process.env.SIMULATOR_API_URL || process.env.DATASET_API_URL || DEFAULT_API_URL);
  const apiKey = process.env.SIMULATOR_API_KEY || process.env.API_KEY || '';
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json'
  };

  if (apiKey) {
    headers['x-api-key'] = apiKey;
  }

  for (const record of telemetry) {
    const response = await fetch(`${baseUrl}/livestock/telemetry`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...record,
        receivedAt: record.receivedAt.toISOString()
      })
    });
    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      const error = new Error(payload?.message || `HTTP ${response.status} al enviar telemetria simulada`);
      error.statusCode = response.status;
      error.expose = true;
      throw error;
    }
  }

  return {
    status: 'ok',
    deviceId,
    animalId,
    siniiga,
    scenario,
    recordsCreated: telemetry.length,
    source: 'api',
    apiUrl: baseUrl,
    startAt: telemetry[0]?.receivedAt.toISOString() || null,
    endAt: telemetry.at(-1)?.receivedAt.toISOString() || null,
    message: 'Bolo virtual generado por API'
  };
}

module.exports = {
  generateVirtualTelemetry
};
