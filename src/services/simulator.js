const { ValidationError, normalizeText, validateDeviceId } = require('../utils/validation');

const SCENARIOS = new Set([
  'normal',
  'inactiva',
  'postracion',
  'temperatura_alta',
  'temperatura_baja',
  'anomalia',
  'ciclo'
]);
const DEFAULT_API_URL = 'https://api.monitorruminal.com';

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

  if (!scenario || scenario.length > 80 || !/^[a-z0-9_-]+$/i.test(scenario)) {
    throw new ValidationError('scenario no es valido');
  }

  return scenario;
}

function readNonNegativeInteger(value, fallback, fieldName) {
  const number = value === undefined || value === null || value === ''
    ? fallback
    : Number(value);

  if (!Number.isInteger(number) || number < 0) {
    throw new ValidationError(`${fieldName} debe ser un entero no negativo`);
  }

  return number;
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

function toIsoDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function wave(index, size = 6) {
  return Math.sin((index / size) * Math.PI * 2);
}

function effectiveScenario(scenario, index) {
  if (scenario !== 'ciclo') {
    return scenario;
  }

  const phase = Math.floor(index / 30) % 3;

  if (phase === 1) {
    return 'inactiva';
  }

  if (phase === 2) {
    return 'postracion';
  }

  return 'normal';
}

function baseScenario(scenario) {
  return SCENARIOS.has(scenario) ? scenario : 'anomalia';
}

function scenarioValues(scenario, index) {
  const effective = baseScenario(scenario);

  if (effective === 'inactiva') {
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

  if (effective === 'postracion') {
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

  if (effective === 'anomalia') {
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

  if (effective === 'temperatura_alta') {
    return {
      ax: round(0.2 + wave(index, 5) * 0.08),
      ay: round(0.12 + wave(index, 7) * 0.08),
      az: round(9.45 + wave(index, 9) * 0.18),
      magnitud: round(9.6 + wave(index, 6) * 0.24),
      pitch: round(-2 + wave(index, 8) * 6, 2),
      roll: round(-4 + wave(index, 10) * 8, 2),
      temperature: round(40.1 + Math.abs(wave(index, 8)) * 0.9, 2)
    };
  }

  if (effective === 'temperatura_baja') {
    return {
      ax: round(0.16 + wave(index, 5) * 0.06),
      ay: round(0.1 + wave(index, 7) * 0.05),
      az: round(9.5 + wave(index, 9) * 0.14),
      magnitud: round(9.55 + wave(index, 6) * 0.22),
      pitch: round(-1 + wave(index, 8) * 5, 2),
      roll: round(-3 + wave(index, 10) * 7, 2),
      temperature: round(35.6 + wave(index, 8) * 0.35, 2)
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

function buildRecords({ deviceId, animalId, siniiga, scenario, records, intervalSeconds, startAt, sampleIndex }) {
  return Array.from({ length: records }, (_, index) => {
    const receivedAt = new Date(startAt.getTime() + index * intervalSeconds * 1000);
    const absoluteIndex = sampleIndex + index;
    const behaviorState = effectiveScenario(scenario, absoluteIndex);

    return {
      deviceId,
      animalId,
      siniiga,
      ...scenarioValues(behaviorState, absoluteIndex),
      temperatureCalibrated: true,
      temperatureCalibrationOffset: 0,
      temperatureSource: 'simulador-virtual',
      battery: round(3.92 - index * 0.0008, 3),
      rssi: -58 - (index % 12),
      firmwareVersion: 'bolo-virtual-1.0.0',
      source: 'virtual-simulator',
      scenario,
      behaviorState,
      sampleIndex: absoluteIndex,
      receivedAt
    };
  });
}

async function generateVirtualTelemetry({ repository, body = {} }) {
  const deviceId = validateDeviceId(body.deviceId || 'BOLO-VIRTUAL-001');
  const scenario = readScenario(body.scenario);
  const records = Math.min(readPositiveInteger(body.records, 120, 'records'), 1000);
  const intervalSeconds = Math.min(readPositiveInteger(body.intervalSeconds, 5, 'intervalSeconds'), 3600);
  const sampleIndex = readNonNegativeInteger(body.sampleIndex, 0, 'sampleIndex');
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
    startAt,
    sampleIndex
  });

  if (!repository) {
    return sendTelemetryToApi({
      telemetry,
      deviceId,
      animalId,
      siniiga,
      scenario
    });
  }

  const saved = [];

  for (const record of telemetry) {
    saved.push(await repository.insertTelemetry(record));
  }

  const lastTelemetry = saved.at(-1) || telemetry.at(-1);

  return {
    status: 'ok',
    deviceId,
    animalId,
    siniiga,
    scenario,
    behaviorState: lastTelemetry?.behaviorState || scenario,
    recordsCreated: telemetry.length,
    lastTelemetry,
    startAt: toIsoDate(telemetry[0]?.receivedAt),
    endAt: toIsoDate(lastTelemetry?.receivedAt),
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
    behaviorState: telemetry.at(-1)?.behaviorState || scenario,
    recordsCreated: telemetry.length,
    source: 'api',
    apiUrl: baseUrl,
    lastTelemetry: telemetry.at(-1) || null,
    startAt: telemetry[0]?.receivedAt.toISOString() || null,
    endAt: telemetry.at(-1)?.receivedAt.toISOString() || null,
    message: 'Bolo virtual generado por API'
  };
}

module.exports = {
  generateVirtualTelemetry
};
