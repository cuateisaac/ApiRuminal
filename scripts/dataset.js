#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { closePool } = require('../src/db/postgres');
const livestockRepository = require('../src/repositories/livestockRepository');
const { analyzeTelemetry } = require('../src/services/analysis');

const DEFAULT_API_URL = 'https://api.monitorruminal.com';

const REQUIRED_FIELDS = [
  'deviceId',
  'animalId',
  'siniiga',
  'timestamp',
  'ax',
  'ay',
  'az',
  'magnitud',
  'pitch',
  'roll',
  'temperature'
];

const DATASET_FIELDS = [
  'recordId',
  'deviceId',
  'animalId',
  'siniiga',
  'timestamp',
  'ax',
  'ay',
  'az',
  'magnitud',
  'pitch',
  'roll',
  'temperature',
  'battery',
  'rssi',
  'firmwareVersion',
  'source',
  'estadoEsperado',
  'segmentName'
];

const FEATURE_FIELDS = [
  'featureId',
  'deviceId',
  'segmentName',
  'estadoEsperado',
  'estadoGenerado',
  'alertLevel',
  'windowIndex',
  'windowSeconds',
  'startAt',
  'endAt',
  'durationSeconds',
  'recordCount',
  'avgMagnitude',
  'magnitudeStdDev',
  'avgMovementIntensity',
  'avgTemperature',
  'minTemperature',
  'maxTemperature',
  'avgRollAbs',
  'maxRollAbs',
  'avgPitch',
  'immobilePercent',
  'lyingPercent',
  'feverPercent',
  'hypothermiaPercent',
  'temperatureRecords',
  'reasons'
];

function printUsage() {
  console.log(`
Uso:
  node scripts/dataset.js sample [--out dataset/output/sample-telemetry.json] [--records-per-state 120]
  node scripts/dataset.js audit [--device BOLO-001] [--limit-per-device 5000] [--labels dataset/labels.json] [--out dataset/output/audit.json]
  node scripts/dataset.js export --labels dataset/labels.json --out dataset/output/telemetry-dataset.json [--format json|csv]
  node scripts/dataset.js validate --input dataset/output/telemetry-dataset.json [--out dataset/output/validation-report.json]
  node scripts/dataset.js features --input dataset/output/sample-telemetry.json [--window-seconds 60] [--out dataset/output/features.json] [--csv-out dataset/output/features.csv]
  node scripts/dataset.js suggest-labels [--source api] [--out dataset/output/suggested-labels.json] [--confidence-threshold 0.65] [--min-records-per-window 20]

Comandos:
  sample     Crea un dataset local con NORMAL, INACTIVA y POSIBLE_POSTRACION.
  audit      Resume los registros existentes en PostgreSQL por dispositivo.
  export     Exporta telemetria de PostgreSQL y agrega estadoEsperado si hay etiquetas.
  validate   Compara estadoEsperado contra la clasificacion generada por analyzeTelemetry.
  features   Convierte registros etiquetados en ventanas de tiempo con variables para IA.
  suggest-labels Propone segmentos candidatos con nivel de confianza.

Opciones utiles:
  --source postgres|api              Fuente de datos.
  --api-url https://...              URL base de APIRuminal cuando --source api.
  --dashboard-key token              Token x-dashboard-key si la API protege lecturas.
  --device BOLO-001,BOLO-002       Limita la operacion a uno o varios dispositivos.
  --limit-per-device 5000          Maximo de registros leidos por dispositivo.
  --labels dataset/labels.json     Archivo JSON con segmentos etiquetados.
  --input dataset/output/file.json  Dataset exportado en JSON para validar.
  --format json|csv                Formato de exportacion.
  --out ruta                       Archivo de salida.
  --records-per-state 120          Registros generados por estado en sample.
  --window-seconds 60              Tamano de ventana para features.
  --min-records-per-window 5       Minimo de registros para conservar una ventana.
  --confidence-threshold 0.65      Confianza minima para proponer un segmento entrenable.
  --csv-out ruta                   Salida CSV adicional para features.
`);
}

function parseArgs(argv) {
  const [command, ...tokens] = argv.slice(2);
  const options = { _: [] };

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];

    if (!token.startsWith('--')) {
      options._.push(token);
      continue;
    }

    const equalsIndex = token.indexOf('=');

    if (equalsIndex >= 0) {
      options[token.slice(2, equalsIndex)] = token.slice(equalsIndex + 1);
      continue;
    }

    const key = token.slice(2);
    const next = tokens[index + 1];

    if (next && !next.startsWith('--')) {
      options[key] = next;
      index += 1;
    } else {
      options[key] = true;
    }
  }

  return { command, options };
}

function getOption(options, names, fallback = undefined) {
  for (const name of names) {
    if (options[name] !== undefined) {
      return options[name];
    }
  }

  return fallback;
}

function readPositiveInteger(value, fallback) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const number = Number(value);

  if (!Number.isInteger(number) || number <= 0) {
    throw new Error('El limite debe ser un entero positivo.');
  }

  return number;
}

function splitCsvOption(value) {
  if (!value) return [];

  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function trimBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function loadEnvFile() {
  const envPath = path.resolve(process.cwd(), '.env');

  if (!fs.existsSync(envPath)) {
    return;
  }

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);

  lines.forEach((line) => {
    const clean = line.trim();

    if (!clean || clean.startsWith('#')) {
      return;
    }

    const equalsIndex = clean.indexOf('=');

    if (equalsIndex <= 0) {
      return;
    }

    const key = clean.slice(0, equalsIndex).trim();
    let value = clean.slice(equalsIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  });
}

function normalizeState(value) {
  const state = String(value || 'SIN_ETIQUETA')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();

  if (state === 'POSIBLE_POSTRACION_BOVINA') {
    return 'POSIBLE_POSTRACION';
  }

  if (!state || state.length > 80) {
    throw new Error(`estadoEsperado invalido: ${value}`);
  }

  return state;
}

function toNumberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function toIsoTimestamp(value) {
  if (!value) return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  if (typeof value.toDate === 'function') {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  const seconds = value._seconds ?? value.seconds;
  const nanos = value._nanoseconds ?? value.nanoseconds ?? 0;

  if (typeof seconds === 'number') {
    return new Date(seconds * 1000 + Math.floor(nanos / 1000000)).toISOString();
  }

  return null;
}

function timestampMs(value) {
  const iso = toIsoTimestamp(value);
  if (!iso) return null;

  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function normalizeRecord(data, { recordId, fallbackDeviceId } = {}) {
  const timestamp = toIsoTimestamp(data.receivedAt || data.timestamp || data.createdAt);

  return {
    recordId: recordId || data.recordId || null,
    deviceId: data.deviceId || fallbackDeviceId || null,
    animalId: data.animalId || null,
    siniiga: data.siniiga || null,
    timestamp,
    ax: toNumberOrNull(data.ax),
    ay: toNumberOrNull(data.ay),
    az: toNumberOrNull(data.az),
    magnitud: toNumberOrNull(data.magnitud ?? data.magnitude),
    pitch: toNumberOrNull(data.pitch),
    roll: toNumberOrNull(data.roll),
    temperature: toNumberOrNull(data.temperature ?? data.temp),
    battery: toNumberOrNull(data.battery),
    rssi: toNumberOrNull(data.rssi),
    firmwareVersion: data.firmwareVersion || null,
    source: data.source || null,
    estadoEsperado: normalizeState(data.estadoEsperado),
    segmentName: data.segmentName || null
  };
}

function parseDateOption(value, fieldName) {
  if (!value) return null;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`${fieldName} no contiene una fecha valida: ${value}`);
  }

  return date.getTime();
}

function readLabels(labelsPath) {
  if (!labelsPath) {
    return [];
  }

  const absolutePath = path.resolve(process.cwd(), labelsPath);
  const raw = fs.readFileSync(absolutePath, 'utf8');
  const parsed = JSON.parse(raw);
  const segments = Array.isArray(parsed) ? parsed : parsed.segments;

  if (!Array.isArray(segments)) {
    throw new Error('El archivo de etiquetas debe contener un arreglo segments.');
  }

  return segments.map((segment, index) => {
    if (!segment.deviceId) {
      throw new Error(`El segmento ${index + 1} no tiene deviceId.`);
    }

    const recordIds = Array.isArray(segment.recordIds)
      ? new Set(segment.recordIds.map((id) => String(id)))
      : null;

    return {
      name: segment.name || `segmento-${index + 1}`,
      deviceId: String(segment.deviceId),
      estadoEsperado: normalizeState(segment.estadoEsperado),
      startAt: parseDateOption(segment.startAt, 'startAt'),
      endAt: parseDateOption(segment.endAt, 'endAt'),
      recordIds
    };
  });
}

function applyLabels(records, segments) {
  if (!segments.length) {
    return records.map((record) => ({
      ...record,
      estadoEsperado: 'SIN_ETIQUETA',
      segmentName: null
    }));
  }

  return records.map((record) => {
    const recordTime = timestampMs(record.timestamp);
    const match = segments.find((segment) => {
      if (segment.deviceId !== record.deviceId) {
        return false;
      }

      if (segment.recordIds && !segment.recordIds.has(String(record.recordId))) {
        return false;
      }

      if ((segment.startAt || segment.endAt) && recordTime === null) {
        return false;
      }

      if (segment.startAt && recordTime < segment.startAt) {
        return false;
      }

      if (segment.endAt && recordTime > segment.endAt) {
        return false;
      }

      return true;
    });

    if (!match) {
      return {
        ...record,
        estadoEsperado: 'SIN_ETIQUETA',
        segmentName: null
      };
    }

    return {
      ...record,
      estadoEsperado: match.estadoEsperado,
      segmentName: match.name
    };
  });
}

async function getDeviceIds(options) {
  const requested = splitCsvOption(getOption(options, ['device']));

  if (requested.length) {
    return requested;
  }

  const deviceIds = [];
  let cursor = null;

  do {
    const page = await livestockRepository.listDevices({ limit: 1000, cursor });
    const pageIds = Array.isArray(page.data)
      ? page.data.map((device) => device.deviceId || device.id).filter(Boolean)
      : [];

    deviceIds.push(...pageIds);
    cursor = page.nextCursor || null;
  } while (cursor);

  return [...new Set(deviceIds)];
}

async function fetchTelemetryForDevice(deviceId, limitPerDevice) {
  const records = await livestockRepository.getTelemetryForDataset({
    deviceId,
    limit: limitPerDevice
  });

  return records.map((record) => normalizeRecord(record, {
    recordId: record.id || record.recordId,
    fallbackDeviceId: deviceId
  }));
}

async function fetchDatasetFromPostgres(options) {
  const limitPerDevice = readPositiveInteger(
    getOption(options, ['limit-per-device', 'limitPerDevice']),
    5000
  );
  const deviceIds = await getDeviceIds(options);
  const recordsByDevice = await Promise.all(
    deviceIds.map(async (deviceId) => ({
      deviceId,
      records: await fetchTelemetryForDevice(deviceId, limitPerDevice)
    }))
  );

  return recordsByDevice.flatMap((entry) => entry.records);
}

async function requestApiJson(baseUrl, pathName, { dashboardKey, params = {} } = {}) {
  const url = new URL(`${trimBaseUrl(baseUrl)}${pathName}`);

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, value);
    }
  });

  const headers = { Accept: 'application/json' };

  if (dashboardKey) {
    headers['x-dashboard-key'] = dashboardKey;
  }

  const response = await fetch(url, { headers });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.message || `HTTP ${response.status} en ${url}`);
  }

  return payload;
}

async function fetchDevicesFromApi({ baseUrl, dashboardKey, requestedDevices }) {
  if (requestedDevices.length) {
    return requestedDevices;
  }

  const devices = [];
  let cursor = null;

  do {
    const payload = await requestApiJson(baseUrl, '/livestock/devices', {
      dashboardKey,
      params: { limit: 1000, cursor }
    });

    const pageDevices = Array.isArray(payload.data) ? payload.data : [];
    devices.push(...pageDevices.map((device) => device.deviceId || device.id).filter(Boolean));
    cursor = payload.nextCursor || null;
  } while (cursor);

  return [...new Set(devices)];
}

async function fetchTelemetryForDeviceFromApi({ baseUrl, dashboardKey, deviceId, limitPerDevice }) {
  const records = [];
  let cursor = null;

  do {
    const remaining = limitPerDevice - records.length;
    const pageLimit = Math.min(1000, remaining);

    if (pageLimit <= 0) {
      break;
    }

    const payload = await requestApiJson(
      baseUrl,
      `/livestock/history/${encodeURIComponent(deviceId)}`,
      {
        dashboardKey,
        params: { limit: pageLimit, cursor }
      }
    );

    const pageRecords = Array.isArray(payload.data) ? payload.data : [];
    records.push(...pageRecords.map((record) => normalizeRecord(record, {
      recordId: record.id || record.recordId,
      fallbackDeviceId: deviceId
    })));
    cursor = payload.nextCursor || null;
  } while (cursor && records.length < limitPerDevice);

  return records;
}

async function fetchDatasetFromApi(options) {
  const baseUrl = getOption(
    options,
    ['api-url', 'apiUrl'],
    process.env.DATASET_API_URL || process.env.VITE_API_BASE_URL || DEFAULT_API_URL
  );
  const dashboardKey = getOption(
    options,
    ['dashboard-key', 'dashboardKey'],
    process.env.DASHBOARD_API_KEY || ''
  );
  const limitPerDevice = readPositiveInteger(
    getOption(options, ['limit-per-device', 'limitPerDevice']),
    5000
  );
  const requestedDevices = splitCsvOption(getOption(options, ['device']));
  const deviceIds = await fetchDevicesFromApi({ baseUrl, dashboardKey, requestedDevices });
  const recordsByDevice = await Promise.all(
    deviceIds.map(async (deviceId) => ({
      deviceId,
      records: await fetchTelemetryForDeviceFromApi({
        baseUrl,
        dashboardKey,
        deviceId,
        limitPerDevice
      })
    }))
  );

  return recordsByDevice.flatMap((entry) => entry.records);
}

async function fetchDataset(options) {
  const source = String(getOption(options, ['source'], '')).toLowerCase();

  if (source === 'api' || getOption(options, ['api-url', 'apiUrl'])) {
    return fetchDatasetFromApi(options);
  }

  if (source && source !== 'postgres') {
    throw new Error('Fuente no soportada. Usa postgres o api.');
  }

  return fetchDatasetFromPostgres(options);
}

function hasValue(value) {
  return value !== undefined && value !== null && value !== '';
}

function countBy(records, fieldName) {
  return records.reduce((counts, record) => {
    const key = record[fieldName] || 'SIN_ETIQUETA';
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
}

function summarizeDataset(records) {
  const byDevice = new Map();

  records.forEach((record) => {
    if (!byDevice.has(record.deviceId)) {
      byDevice.set(record.deviceId, []);
    }

    byDevice.get(record.deviceId).push(record);
  });

  const devices = [...byDevice.entries()].map(([deviceId, deviceRecords]) => {
    const timestamps = deviceRecords
      .map((record) => record.timestamp)
      .filter(Boolean)
      .sort();

    return {
      deviceId,
      total: deviceRecords.length,
      firstTimestamp: timestamps[0] || null,
      lastTimestamp: timestamps.at(-1) || null,
      estadosEsperados: countBy(deviceRecords, 'estadoEsperado')
    };
  });

  const fieldCompleteness = REQUIRED_FIELDS.reduce((summary, fieldName) => {
    const present = records.filter((record) => hasValue(record[fieldName])).length;

    summary[fieldName] = {
      present,
      missing: records.length - present,
      percent: records.length ? Number(((present / records.length) * 100).toFixed(2)) : 0
    };

    return summary;
  }, {});

  return {
    generatedAt: new Date().toISOString(),
    totalRecords: records.length,
    totalDevices: devices.length,
    devices,
    estadosEsperados: countBy(records, 'estadoEsperado'),
    fieldCompleteness
  };
}

function printAudit(summary) {
  console.log(`Registros leidos: ${summary.totalRecords}`);
  console.log(`Dispositivos: ${summary.totalDevices}`);
  console.log('');

  summary.devices.forEach((device) => {
    console.log(`- ${device.deviceId}: ${device.total} registros`);
    console.log(`  rango: ${device.firstTimestamp || 'sin fecha'} -> ${device.lastTimestamp || 'sin fecha'}`);
    console.log(`  etiquetas: ${JSON.stringify(device.estadosEsperados)}`);
  });

  console.log('');
  console.log('Campos minimos:');
  REQUIRED_FIELDS.forEach((fieldName) => {
    const field = summary.fieldCompleteness[fieldName];
    console.log(`- ${fieldName}: ${field.present}/${summary.totalRecords} (${field.percent}%)`);
  });
}

function ensureOutputDir(filePath) {
  const dir = path.dirname(path.resolve(process.cwd(), filePath));
  fs.mkdirSync(dir, { recursive: true });
}

function writeJson(filePath, value) {
  ensureOutputDir(filePath);
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function csvEscape(value) {
  if (value === null || value === undefined) {
    return '';
  }

  const text = String(value);

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

function writeCsv(filePath, records) {
  ensureOutputDir(filePath);

  const lines = [
    DATASET_FIELDS.join(','),
    ...records.map((record) => DATASET_FIELDS.map((field) => csvEscape(record[field])).join(','))
  ];

  fs.writeFileSync(filePath, `${lines.join('\n')}\n`);
}

function writeRowsCsv(filePath, fields, rows) {
  ensureOutputDir(filePath);

  const lines = [
    fields.join(','),
    ...rows.map((row) => fields.map((field) => csvEscape(row[field])).join(','))
  ];

  fs.writeFileSync(filePath, `${lines.join('\n')}\n`);
}

function readDatasetInput(inputPath) {
  const absolutePath = path.resolve(process.cwd(), inputPath);
  const parsed = JSON.parse(fs.readFileSync(absolutePath, 'utf8'));
  const records = Array.isArray(parsed) ? parsed : parsed.records;

  if (!Array.isArray(records)) {
    throw new Error('El dataset JSON debe ser un arreglo o un objeto con records.');
  }

  return records.map((record) => normalizeRecord(record, {
    recordId: record.recordId,
    fallbackDeviceId: record.deviceId
  }));
}

function roundSample(value, decimals = 3) {
  return Number(value.toFixed(decimals));
}

function buildSampleRecord({ deviceId, animalId, siniiga, estadoEsperado, segmentName, index, startAt }) {
  const timestamp = new Date(startAt.getTime() + index * 1000).toISOString();
  let ax;
  let ay;
  let az;
  let magnitud;
  let pitch;
  let roll;
  let temperature;

  if (estadoEsperado === 'NORMAL') {
    const phase = index % 6;
    magnitud = 9.38 + phase * 0.16;
    ax = 0.22 + phase * 0.08;
    ay = 0.14 + (phase % 3) * 0.09;
    az = 9.12 + phase * 0.12;
    pitch = -8 + phase * 3.4;
    roll = -12 + phase * 4.2;
    temperature = 38.5 + (phase % 2) * 0.12;
  } else if (estadoEsperado === 'INACTIVA') {
    const phase = index % 4;
    magnitud = 9.79 + phase * 0.015;
    ax = 0.04 + phase * 0.005;
    ay = 0.03 + phase * 0.004;
    az = 9.79 + phase * 0.01;
    pitch = 1.1 + phase * 0.12;
    roll = 2.2 + phase * 0.11;
    temperature = 38.7;
  } else {
    const phase = index % 4;
    magnitud = 9.8 + phase * 0.012;
    ax = 0.05 + phase * 0.004;
    ay = 0.08 + phase * 0.006;
    az = 9.79 + phase * 0.008;
    pitch = 2.4 + phase * 0.13;
    roll = 62 + phase * 0.6;
    temperature = 38.9 + (phase % 2) * 0.1;
  }

  return {
    recordId: `${deviceId}-${String(index + 1).padStart(4, '0')}`,
    deviceId,
    animalId,
    siniiga,
    timestamp,
    ax: roundSample(ax),
    ay: roundSample(ay),
    az: roundSample(az),
    magnitud: roundSample(magnitud),
    pitch: roundSample(pitch, 2),
    roll: roundSample(roll, 2),
    temperature: roundSample(temperature, 2),
    battery: 3.85,
    rssi: -64,
    firmwareVersion: 'dataset-simulado-1.0.0',
    source: 'sample-local',
    estadoEsperado,
    segmentName
  };
}

function buildSampleDataset(recordsPerState) {
  const scenarios = [
    {
      deviceId: 'BOLO-SIM-NORMAL',
      animalId: 'VACA-SIM-001',
      siniiga: 'SIM-NORMAL',
      estadoEsperado: 'NORMAL',
      segmentName: 'Escenario simulado normal',
      startAt: new Date('2026-07-02T10:00:00.000Z')
    },
    {
      deviceId: 'BOLO-SIM-INACTIVA',
      animalId: 'VACA-SIM-002',
      siniiga: 'SIM-INACTIVA',
      estadoEsperado: 'INACTIVA',
      segmentName: 'Escenario simulado inactiva',
      startAt: new Date('2026-07-02T10:15:00.000Z')
    },
    {
      deviceId: 'BOLO-SIM-POSTRACION',
      animalId: 'VACA-SIM-003',
      siniiga: 'SIM-POSTRACION',
      estadoEsperado: 'POSIBLE_POSTRACION',
      segmentName: 'Escenario simulado posible postracion',
      startAt: new Date('2026-07-02T10:30:00.000Z')
    }
  ];

  return scenarios.flatMap((scenario) => (
    Array.from({ length: recordsPerState }, (_, index) => buildSampleRecord({
      ...scenario,
      index
    }))
  ));
}

function toAnalysisRecord(record) {
  return {
    ...record,
    receivedAt: record.timestamp,
    magnitude: record.magnitud
  };
}

function readRecordsForCommand(options) {
  const input = getOption(options, ['input']);

  if (input) {
    return Promise.resolve(readDatasetInput(input));
  }

  const labels = readLabels(getOption(options, ['labels']));
  return fetchDataset(options).then((records) => applyLabels(records, labels));
}

function groupRecordsForFeatures(records, { includeUnlabeled = false } = {}) {
  const groups = new Map();

  records
    .filter((record) => includeUnlabeled || record.estadoEsperado !== 'SIN_ETIQUETA')
    .filter((record) => record.deviceId && record.timestamp)
    .forEach((record) => {
      const key = [
        record.deviceId,
        record.segmentName || 'sin-segmento',
        record.estadoEsperado
      ].join('|');

      if (!groups.has(key)) {
        groups.set(key, {
          deviceId: record.deviceId,
          segmentName: record.segmentName || null,
          estadoEsperado: record.estadoEsperado,
          records: []
        });
      }

      groups.get(key).records.push(record);
    });

  return [...groups.values()].map((group) => ({
    ...group,
    records: group.records.sort((a, b) => timestampMs(a.timestamp) - timestampMs(b.timestamp))
  }));
}

function buildTimeWindows(records, windowSeconds) {
  if (!records.length) {
    return [];
  }

  const windows = [];
  let current = [];
  let windowStart = timestampMs(records[0].timestamp);

  records.forEach((record) => {
    const recordTime = timestampMs(record.timestamp);

    if (recordTime === null) {
      return;
    }

    const outsideWindow = current.length && recordTime - windowStart >= windowSeconds * 1000;

    if (outsideWindow) {
      windows.push(current);
      current = [];
      windowStart = recordTime;
    }

    current.push(record);
  });

  if (current.length) {
    windows.push(current);
  }

  return windows;
}

function secondsBetween(startAt, endAt) {
  const start = timestampMs(startAt);
  const end = timestampMs(endAt);

  if (start === null || end === null) {
    return null;
  }

  return Number(((end - start) / 1000).toFixed(3));
}

function buildFeatureRow({ group, windowRecords, windowIndex, windowSeconds }) {
  const analysis = analyzeTelemetry(windowRecords.map(toAnalysisRecord));
  const summary = analysis.mlFeatures?.summary || {};
  const indicators = analysis.indicators || {};
  const first = windowRecords[0];
  const last = windowRecords.at(-1);

  return {
    featureId: `${group.deviceId}-${group.estadoEsperado}-${String(windowIndex).padStart(3, '0')}`,
    deviceId: group.deviceId,
    segmentName: group.segmentName,
    estadoEsperado: group.estadoEsperado,
    estadoGenerado: analysis.estado,
    alertLevel: analysis.alertLevel,
    windowIndex,
    windowSeconds,
    startAt: summary.startAt || first?.timestamp || null,
    endAt: summary.endAt || last?.timestamp || null,
    durationSeconds: secondsBetween(first?.timestamp, last?.timestamp),
    recordCount: summary.count ?? windowRecords.length,
    avgMagnitude: summary.avgMagnitude,
    magnitudeStdDev: summary.magnitudeStdDev,
    avgMovementIntensity: summary.avgMovementIntensity,
    avgTemperature: summary.avgTemperature,
    minTemperature: summary.minTemperature,
    maxTemperature: summary.maxTemperature,
    avgRollAbs: summary.avgRollAbs,
    maxRollAbs: summary.maxRollAbs,
    avgPitch: summary.avgPitch,
    immobilePercent: indicators.porcentajeInmovil ?? summary.immobilePercent,
    lyingPercent: indicators.porcentajeAcostado ?? summary.lyingPercent,
    feverPercent: indicators.porcentajeFiebre ?? summary.feverPercent,
    hypothermiaPercent: indicators.porcentajeHipotermia ?? summary.hypothermiaPercent,
    temperatureRecords: indicators.registrosConTemperatura ?? null,
    reasons: Array.isArray(analysis.reasons) ? analysis.reasons.join(' | ') : ''
  };
}

function buildFeatureDataset(records, { windowSeconds, minRecordsPerWindow, includeUnlabeled = false }) {
  const groups = groupRecordsForFeatures(records, { includeUnlabeled });
  const skippedUnlabeled = records.filter((record) => record.estadoEsperado === 'SIN_ETIQUETA').length;
  const rows = [];
  let skippedSmallWindows = 0;

  groups.forEach((group) => {
    const windows = buildTimeWindows(group.records, windowSeconds);

    windows.forEach((windowRecords, index) => {
      if (windowRecords.length < minRecordsPerWindow) {
        skippedSmallWindows += 1;
        return;
      }

      rows.push(buildFeatureRow({
        group,
        windowRecords,
        windowIndex: index + 1,
        windowSeconds
      }));
    });
  });

  return {
    generatedAt: new Date().toISOString(),
    windowSeconds,
    minRecordsPerWindow,
    totalInputRecords: records.length,
    skippedUnlabeled,
    skippedSmallWindows,
    totalFeatureRows: rows.length,
    labels: countBy(rows, 'estadoEsperado'),
    rows
  };
}

function readDecimalOption(value, fallback, fieldName) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const number = Number(value);

  if (!Number.isFinite(number) || number < 0 || number > 1) {
    throw new Error(`${fieldName} debe ser un decimal entre 0 y 1.`);
  }

  return number;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function roundDecimal(value, decimals = 2) {
  return Number(value.toFixed(decimals));
}

function confidenceLevel(confidence) {
  if (confidence >= 0.8) return 'alta';
  if (confidence >= 0.65) return 'media';
  return 'baja';
}

function calculateSuggestionConfidence(analysis, recordCount, minRecordsPerWindow) {
  if (analysis.status !== 'ok' || recordCount < minRecordsPerWindow) {
    return 0;
  }

  const indicators = analysis.indicators || {};
  const immobile = Number(indicators.porcentajeInmovil || 0);
  const lying = Number(indicators.porcentajeAcostado || 0);
  const fever = Number(indicators.porcentajeFiebre || 0);
  const hypothermia = Number(indicators.porcentajeHipotermia || 0);
  let confidence;

  if (analysis.estado === 'POSIBLE_POSTRACION') {
    confidence = 0.56 + Math.max(0, immobile - 70) * 0.006 + Math.max(0, lying - 50) * 0.006;
    if (immobile >= 90 && lying >= 75) confidence += 0.08;
  } else if (analysis.estado === 'INACTIVA') {
    confidence = 0.52 + Math.max(0, immobile - 50) * 0.007 + Math.max(0, 45 - lying) * 0.003;
    if (lying > 25) confidence -= 0.08;
  } else if (analysis.estado === 'NORMAL') {
    confidence = 0.55 + Math.max(0, 50 - immobile) * 0.004 + Math.max(0, 45 - lying) * 0.004;
    if (immobile > 40) confidence -= 0.12;
    if (lying > 30) confidence -= 0.12;
  } else {
    confidence = 0;
  }

  if (fever > 30 || hypothermia > 30) {
    confidence -= 0.08;
  }

  if (recordCount < minRecordsPerWindow * 2) {
    confidence -= 0.08;
  }

  return roundDecimal(clamp(confidence, 0, 0.98));
}

function buildSuggestionReasons(analysis, confidence, minConfidence) {
  const indicators = analysis.indicators || {};
  const reasons = [
    ...(analysis.reasons || []),
    `Inmovilidad ${indicators.porcentajeInmovil ?? 'N/D'}%.`,
    `Postura lateral ${indicators.porcentajeAcostado ?? 'N/D'}%.`,
    `Confianza automatica ${confidenceLevel(confidence)} (${confidence}).`
  ];

  if (confidence < minConfidence) {
    reasons.push('No se propone como entrenable porque la confianza esta por debajo del umbral configurado.');
  }

  return reasons;
}

function recordsByDevice(records) {
  const groups = new Map();

  records
    .filter((record) => record.deviceId && record.timestamp)
    .forEach((record) => {
      if (!groups.has(record.deviceId)) {
        groups.set(record.deviceId, []);
      }

      groups.get(record.deviceId).push(record);
    });

  return [...groups.entries()].map(([deviceId, deviceRecords]) => ({
    deviceId,
    records: deviceRecords.sort((a, b) => timestampMs(a.timestamp) - timestampMs(b.timestamp))
  }));
}

function buildSuggestedSegment({ deviceId, windowRecords, windowIndex, windowSeconds, minRecordsPerWindow, minConfidence }) {
  const analysis = analyzeTelemetry(windowRecords.map(toAnalysisRecord));
  const confidence = calculateSuggestionConfidence(analysis, windowRecords.length, minRecordsPerWindow);
  const first = windowRecords[0];
  const last = windowRecords.at(-1);
  const estadoEsperado = analysis.estado === 'SIN_DATOS' ? 'SIN_ETIQUETA' : analysis.estado;

  return {
    name: `${deviceId} auto ${estadoEsperado.toLowerCase()} ventana ${String(windowIndex).padStart(3, '0')}`,
    deviceId,
    estadoEsperado,
    startAt: first?.timestamp || null,
    endAt: last?.timestamp || null,
    labelType: 'pseudo_label',
    useForTraining: confidence >= minConfidence && estadoEsperado !== 'SIN_ETIQUETA',
    confidence,
    confidenceLevel: confidenceLevel(confidence),
    windowSeconds,
    recordCount: windowRecords.length,
    sourceDetail: 'dataset_suggest_labels',
    indicators: analysis.indicators || {},
    alertLevel: analysis.alertLevel,
    reasons: buildSuggestionReasons(analysis, confidence, minConfidence)
  };
}

function buildSuggestedLabelsReport(records, { windowSeconds, minRecordsPerWindow, minConfidence }) {
  const allSegments = [];
  let skippedSmallWindows = 0;

  recordsByDevice(records).forEach((group) => {
    const windows = buildTimeWindows(group.records, windowSeconds);

    windows.forEach((windowRecords, index) => {
      if (windowRecords.length < minRecordsPerWindow) {
        skippedSmallWindows += 1;
        return;
      }

      allSegments.push(buildSuggestedSegment({
        deviceId: group.deviceId,
        windowRecords,
        windowIndex: index + 1,
        windowSeconds,
        minRecordsPerWindow,
        minConfidence
      }));
    });
  });

  const segments = allSegments.filter((segment) => segment.useForTraining);
  const excludedSegments = allSegments.filter((segment) => !segment.useForTraining);

  return {
    generatedAt: new Date().toISOString(),
    labelType: 'pseudo_label',
    status: 'ready',
    source: 'automatic_behavior_rules',
    windowSeconds,
    minRecordsPerWindow,
    confidenceThreshold: minConfidence,
    totalInputRecords: records.length,
    totalWindowsEvaluated: allSegments.length,
    skippedSmallWindows,
    trainingReadySegments: segments.length,
    excludedSegments: excludedSegments.length,
    labels: countBy(segments, 'estadoEsperado'),
    excludedLabels: countBy(excludedSegments, 'estadoEsperado'),
    segments,
    excluded: excludedSegments
  };
}

function segmentFromStoredLabel(label) {
  return {
    name: `revision ${label.deviceId} ${label.estadoEsperado}`.toLowerCase(),
    deviceId: label.deviceId,
    estadoEsperado: normalizeState(label.estadoEsperado),
    startAt: label.startAt,
    endAt: label.endAt,
    labelType: 'manual_review',
    useForTraining: true,
    confidence: 1,
    confidenceLevel: 'alta',
    windowSeconds: null,
    recordCount: null,
    sourceDetail: 'dashboard_review',
    indicators: label.payload?.indicators || {},
    alertLevel: null,
    reasons: label.notes ? [label.notes] : []
  };
}

async function readStoredTrainingSegments() {
  const labels = await livestockRepository.listTrainingLabels({ limit: 5000 });

  return labels.map(segmentFromStoredLabel);
}

function mergeStoredSegments(report, storedSegments) {
  if (!storedSegments.length) {
    return {
      ...report,
      manualSegments: 0
    };
  }

  const segments = [...storedSegments, ...report.segments];

  return {
    ...report,
    source: 'automatic_behavior_rules_and_manual_reviews',
    manualSegments: storedSegments.length,
    trainingReadySegments: segments.length,
    labels: countBy(segments, 'estadoEsperado'),
    segments
  };
}

function groupForValidation(records) {
  const groups = new Map();

  records
    .filter((record) => record.estadoEsperado !== 'SIN_ETIQUETA')
    .forEach((record) => {
      const key = [
        record.segmentName || 'sin-segmento',
        record.deviceId,
        record.estadoEsperado
      ].join('|');

      if (!groups.has(key)) {
        groups.set(key, {
          segmentName: record.segmentName || null,
          deviceId: record.deviceId,
          estadoEsperado: record.estadoEsperado,
          records: []
        });
      }

      groups.get(key).records.push(record);
    });

  return [...groups.values()];
}

function validateDataset(records) {
  const groups = groupForValidation(records);
  const results = groups.map((group) => {
    const analysis = analyzeTelemetry(group.records.map(toAnalysisRecord));

    return {
      segmentName: group.segmentName,
      deviceId: group.deviceId,
      estadoEsperado: group.estadoEsperado,
      estadoGenerado: analysis.estado,
      ok: analysis.estado === group.estadoEsperado,
      totalRecords: group.records.length,
      alertLevel: analysis.alertLevel,
      indicators: analysis.indicators,
      reasons: analysis.reasons
    };
  });

  const confusionMatrix = results.reduce((matrix, result) => {
    if (!matrix[result.estadoEsperado]) {
      matrix[result.estadoEsperado] = {};
    }

    matrix[result.estadoEsperado][result.estadoGenerado] =
      (matrix[result.estadoEsperado][result.estadoGenerado] || 0) + 1;

    return matrix;
  }, {});

  const passedGroups = results.filter((result) => result.ok).length;

  return {
    generatedAt: new Date().toISOString(),
    totalRecords: records.length,
    labeledRecords: records.filter((record) => record.estadoEsperado !== 'SIN_ETIQUETA').length,
    unlabeledRecords: records.filter((record) => record.estadoEsperado === 'SIN_ETIQUETA').length,
    totalGroups: results.length,
    passedGroups,
    failedGroups: results.length - passedGroups,
    accuracy: results.length ? Number((passedGroups / results.length).toFixed(4)) : 0,
    confusionMatrix,
    results
  };
}

function printValidation(report) {
  console.log(`Registros totales: ${report.totalRecords}`);
  console.log(`Registros etiquetados: ${report.labeledRecords}`);
  console.log(`Registros sin etiqueta: ${report.unlabeledRecords}`);
  console.log(`Escenarios evaluados: ${report.totalGroups}`);
  console.log(`Correctos: ${report.passedGroups}`);
  console.log(`Fallidos: ${report.failedGroups}`);
  console.log(`Exactitud por escenario: ${(report.accuracy * 100).toFixed(2)}%`);
  console.log('');

  report.results.forEach((result) => {
    const status = result.ok ? 'OK' : 'FALLA';
    console.log(`- ${status} ${result.segmentName || result.deviceId}: esperado=${result.estadoEsperado}, generado=${result.estadoGenerado}, registros=${result.totalRecords}`);
  });
}

async function commandSample(options) {
  const recordsPerState = readPositiveInteger(
    getOption(options, ['records-per-state', 'recordsPerState']),
    120
  );
  const out = getOption(options, ['out'], 'dataset/output/sample-telemetry.json');
  const records = buildSampleDataset(recordsPerState);
  const summary = summarizeDataset(records);

  writeJson(out, {
    generatedAt: new Date().toISOString(),
    source: 'sample-local',
    totalRecords: records.length,
    records
  });

  console.log(`Dataset simulado escrito en ${out}`);
  console.log(`Registros: ${records.length}`);
  console.log(`Etiquetas: ${JSON.stringify(summary.estadosEsperados)}`);
  console.log('');
  console.log(`Valida con: npm run dataset:validate -- --input ${out} --out dataset/output/sample-validation-report.json`);
}

async function commandAudit(options) {
  const labels = readLabels(getOption(options, ['labels']));
  const records = applyLabels(await fetchDataset(options), labels);
  const summary = summarizeDataset(records);
  const out = getOption(options, ['out']);

  printAudit(summary);

  if (out) {
    writeJson(out, summary);
    console.log(`\nAuditoria escrita en ${out}`);
  }
}

async function commandExport(options) {
  const labelsPath = getOption(options, ['labels']);
  const labels = readLabels(labelsPath);
  const records = applyLabels(await fetchDataset(options), labels);
  const format = String(getOption(options, ['format'], 'json')).toLowerCase();
  const out = getOption(
    options,
    ['out'],
    format === 'csv'
      ? 'dataset/output/telemetry-dataset.csv'
      : 'dataset/output/telemetry-dataset.json'
  );

  if (format === 'csv') {
    writeCsv(out, records);
  } else if (format === 'json') {
    writeJson(out, {
      generatedAt: new Date().toISOString(),
      source: getOption(options, ['source'], getOption(options, ['api-url', 'apiUrl']) ? 'api' : 'postgres'),
      labelsPath: labelsPath || null,
      totalRecords: records.length,
      records
    });
  } else {
    throw new Error('Formato no soportado. Usa json o csv.');
  }

  console.log(`Registros exportados: ${records.length}`);
  console.log(`Etiquetas: ${JSON.stringify(countBy(records, 'estadoEsperado'))}`);
  console.log(`Archivo: ${out}`);
}

async function commandValidate(options) {
  const input = getOption(options, ['input']);
  let records;

  if (input) {
    records = readDatasetInput(input);
  } else {
    const labels = readLabels(getOption(options, ['labels']));
    records = applyLabels(await fetchDataset(options), labels);
  }

  const report = validateDataset(records);
  const out = getOption(options, ['out']);

  printValidation(report);

  if (out) {
    writeJson(out, report);
    console.log(`\nReporte escrito en ${out}`);
  }

  if (report.totalGroups === 0) {
    throw new Error('No hay escenarios etiquetados para validar.');
  }
}

async function commandFeatures(options) {
  const records = await readRecordsForCommand(options);
  const windowSeconds = readPositiveInteger(
    getOption(options, ['window-seconds', 'windowSeconds']),
    60
  );
  const minRecordsPerWindow = readPositiveInteger(
    getOption(options, ['min-records-per-window', 'minRecordsPerWindow']),
    5
  );
  const includeUnlabeled = Boolean(getOption(options, ['include-unlabeled', 'includeUnlabeled'], false));
  const report = buildFeatureDataset(records, {
    windowSeconds,
    minRecordsPerWindow,
    includeUnlabeled
  });
  const out = getOption(options, ['out'], 'dataset/output/features.json');
  const csvOut = getOption(options, ['csv-out', 'csvOut'], 'dataset/output/features.csv');

  writeJson(out, report);
  writeRowsCsv(csvOut, FEATURE_FIELDS, report.rows);

  console.log(`Registros de entrada: ${report.totalInputRecords}`);
  console.log(`Ventana: ${windowSeconds} segundos`);
  console.log(`Features generadas: ${report.totalFeatureRows}`);
  console.log(`Etiquetas: ${JSON.stringify(report.labels)}`);
  console.log(`Sin etiqueta omitidos: ${report.skippedUnlabeled}`);
  console.log(`Ventanas pequenas omitidas: ${report.skippedSmallWindows}`);
  console.log(`JSON: ${out}`);
  console.log(`CSV: ${csvOut}`);

  if (!report.rows.length) {
    throw new Error('No se generaron ventanas de features. Revisa etiquetas, fechas o min-records-per-window.');
  }
}

async function commandSuggestLabels(options) {
  const input = getOption(options, ['input']);
  const records = input ? readDatasetInput(input) : await fetchDataset(options);
  const windowSeconds = readPositiveInteger(
    getOption(options, ['window-seconds', 'windowSeconds']),
    60
  );
  const minRecordsPerWindow = readPositiveInteger(
    getOption(options, ['min-records-per-window', 'minRecordsPerWindow']),
    20
  );
  const minConfidence = readDecimalOption(
    getOption(options, ['confidence-threshold', 'confidenceThreshold']),
    0.65,
    'confidence-threshold'
  );
  const out = getOption(options, ['out'], 'dataset/output/suggested-labels.json');
  const report = mergeStoredSegments(buildSuggestedLabelsReport(records, {
    windowSeconds,
    minRecordsPerWindow,
    minConfidence
  }), await readStoredTrainingSegments());

  writeJson(out, report);

  console.log(`Registros de entrada: ${report.totalInputRecords}`);
  console.log(`Ventana: ${report.windowSeconds} segundos`);
  console.log(`Ventanas evaluadas: ${report.totalWindowsEvaluated}`);
  console.log(`Segmentos sugeridos entrenables: ${report.trainingReadySegments}`);
  console.log(`Segmentos fuera de umbral: ${report.excludedSegments}`);
  console.log(`Etiquetas sugeridas: ${JSON.stringify(report.labels)}`);
  console.log(`Archivo: ${out}`);
  console.log('');
  console.log('Importante: son segmentos candidatos. Revisalos visualmente antes de copiarlos a dataset/labels.json para entrenamiento final.');

  if (!report.segments.length) {
    throw new Error('No se encontraron segmentos con el umbral configurado. Ajusta el umbral o la ventana de datos.');
  }
}

async function main() {
  const { command, options } = parseArgs(process.argv);

  if (!command || command === 'help' || command === '--help' || command === '-h') {
    printUsage();
    return;
  }

  loadEnvFile();

  if (command === 'audit') {
    await commandAudit(options);
  } else if (command === 'sample') {
    await commandSample(options);
  } else if (command === 'export') {
    await commandExport(options);
  } else if (command === 'validate') {
    await commandValidate(options);
  } else if (command === 'features') {
    await commandFeatures(options);
  } else if (command === 'suggest-labels') {
    await commandSuggestLabels(options);
  } else {
    printUsage();
    throw new Error(`Comando desconocido: ${command}`);
  }
}

main()
  .catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(closePool);
