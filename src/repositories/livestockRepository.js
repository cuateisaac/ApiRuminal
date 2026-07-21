const { query, getPool } = require('../db/postgres');

let trainingLabelsReady = false;

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toDate(value) {
  if (!value) return new Date();
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function offsetFromCursor(cursor) {
  if (!cursor) return 0;

  const offset = Number(cursor);
  return Number.isInteger(offset) && offset >= 0 ? offset : 0;
}

function nextCursor(offset, count, limit) {
  return count === limit ? String(offset + count) : null;
}

function mapTelemetryRow(row) {
  if (!row) return null;

  const payload = row.payload && typeof row.payload === 'object' ? row.payload : {};
  const receivedAt = toIso(row.received_at || payload.receivedAt);

  return {
    id: String(row.id),
    ...payload,
    deviceId: payload.deviceId || row.device_id,
    receivedAt,
    magnitud: payload.magnitud ?? payload.magnitude ?? row.magnitude,
    magnitude: payload.magnitude ?? payload.magnitud ?? row.magnitude,
    temperature: payload.temperature ?? row.temperature,
    ax: payload.ax ?? row.ax,
    ay: payload.ay ?? row.ay,
    az: payload.az ?? row.az,
    pitch: payload.pitch ?? row.pitch,
    roll: payload.roll ?? row.roll
  };
}

function mapDeviceRow(row) {
  if (!row) return null;

  const lastPayload = row.last_payload && typeof row.last_payload === 'object'
    ? row.last_payload
    : null;

  return {
    id: row.device_id,
    deviceId: row.device_id,
    name: row.name || null,
    status: row.status || null,
    animalId: row.animal_id || lastPayload?.animalId || null,
    siniiga: row.siniiga || lastPayload?.siniiga || null,
    lastSeenAt: toIso(row.last_seen_at),
    lastTelemetryId: row.last_telemetry_id ? String(row.last_telemetry_id) : null,
    lastTelemetry: lastPayload
      ? {
          ...lastPayload,
          receivedAt: toIso(lastPayload.receivedAt || row.last_seen_at),
          magnitud: lastPayload.magnitud ?? lastPayload.magnitude,
          magnitude: lastPayload.magnitude ?? lastPayload.magnitud
        }
      : null,
    virtual: row.virtual === true,
    virtualScenario: row.virtual_scenario || null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

function telemetryPayload(data, receivedAt) {
  return {
    ...data,
    receivedAt: toIso(receivedAt)
  };
}

async function ensureTrainingLabelsTable() {
  if (trainingLabelsReady) return;

  await query(`
    CREATE TABLE IF NOT EXISTS training_labels (
      id BIGSERIAL PRIMARY KEY,
      device_id TEXT NOT NULL REFERENCES devices(device_id) ON DELETE CASCADE,
      estado_esperado TEXT NOT NULL,
      start_at TIMESTAMPTZ NOT NULL,
      end_at TIMESTAMPTZ NOT NULL,
      source TEXT DEFAULT 'manual_review',
      notes TEXT,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT now(),
      updated_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE (device_id, start_at, end_at, estado_esperado)
    )
  `);
  await query('CREATE INDEX IF NOT EXISTS idx_training_labels_device_time ON training_labels(device_id, start_at, end_at)');
  await query('CREATE INDEX IF NOT EXISTS idx_training_labels_estado ON training_labels(estado_esperado)');
  trainingLabelsReady = true;
}

function mapTrainingLabelRow(row) {
  if (!row) return null;

  return {
    id: String(row.id),
    deviceId: row.device_id,
    estadoEsperado: row.estado_esperado,
    startAt: toIso(row.start_at),
    endAt: toIso(row.end_at),
    source: row.source || null,
    notes: row.notes || null,
    payload: row.payload && typeof row.payload === 'object' ? row.payload : {},
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

async function insertTelemetry(data) {
  const client = await getPool().connect();
  const receivedAt = toDate(data.receivedAt);
  const payload = telemetryPayload(data, receivedAt);

  try {
    await client.query('BEGIN');
    await client.query(`
      INSERT INTO devices (
        device_id,
        name,
        status,
        animal_id,
        siniiga,
        last_seen_at,
        last_payload,
        virtual,
        virtual_scenario,
        updated_at
      )
      VALUES ($1, $2, COALESCE($3, 'active'), $4, $5, $6, $7::jsonb, $8, $9, now())
      ON CONFLICT (device_id) DO UPDATE SET
        animal_id = COALESCE(EXCLUDED.animal_id, devices.animal_id),
        siniiga = COALESCE(EXCLUDED.siniiga, devices.siniiga),
        last_seen_at = EXCLUDED.last_seen_at,
        last_payload = EXCLUDED.last_payload,
        virtual = COALESCE(EXCLUDED.virtual, devices.virtual),
        virtual_scenario = COALESCE(EXCLUDED.virtual_scenario, devices.virtual_scenario),
        updated_at = now()
    `, [
      data.deviceId,
      data.name || null,
      data.status || 'active',
      data.animalId || null,
      data.siniiga || null,
      receivedAt,
      JSON.stringify(payload),
      data.source === 'virtual-simulator' || data.virtual === true,
      data.scenario || data.virtualScenario || null
    ]);

    const telemetryResult = await client.query(`
      INSERT INTO telemetry (
        device_id,
        received_at,
        ax,
        ay,
        az,
        pitch,
        roll,
        magnitude,
        temperature,
        payload
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
      RETURNING id, received_at, device_id, ax, ay, az, pitch, roll, magnitude, temperature, payload
    `, [
      data.deviceId,
      receivedAt,
      data.ax,
      data.ay,
      data.az,
      data.pitch,
      data.roll,
      data.magnitud ?? data.magnitude,
      data.temperature,
      JSON.stringify(payload)
    ]);

    const row = telemetryResult.rows[0];

    await client.query(`
      UPDATE devices
      SET
        last_telemetry_id = $2,
        last_seen_at = $3,
        last_payload = $4::jsonb,
        updated_at = now()
      WHERE device_id = $1
    `, [data.deviceId, row.id, row.received_at, JSON.stringify(mapTelemetryRow(row))]);

    await client.query('COMMIT');

    return mapTelemetryRow(row);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function listDevices({ limit, cursor }) {
  const offset = offsetFromCursor(cursor);
  const result = await query(`
    SELECT *
    FROM devices
    ORDER BY last_seen_at DESC NULLS LAST, device_id ASC
    LIMIT $1 OFFSET $2
  `, [limit, offset]);
  const data = result.rows.map(mapDeviceRow);

  return {
    status: 'ok',
    total: data.length,
    limit,
    nextCursor: nextCursor(offset, data.length, limit),
    data
  };
}

async function getLastTelemetry(deviceId) {
  const result = await query(`
    SELECT *
    FROM telemetry
    WHERE device_id = $1
    ORDER BY received_at DESC
    LIMIT 1
  `, [deviceId]);

  return mapTelemetryRow(result.rows[0]);
}

async function getTelemetryHistory({ deviceId, limit, cursor }) {
  const offset = offsetFromCursor(cursor);
  const result = await query(`
    SELECT *
    FROM telemetry
    WHERE device_id = $1
    ORDER BY received_at DESC
    LIMIT $2 OFFSET $3
  `, [deviceId, limit, offset]);
  const data = result.rows.map(mapTelemetryRow);

  return {
    status: 'ok',
    total: data.length,
    limit,
    nextCursor: nextCursor(offset, data.length, limit),
    data
  };
}

async function getTelemetryForDataset({ deviceId, limit }) {
  const result = await query(`
    SELECT *
    FROM telemetry
    WHERE device_id = $1
    ORDER BY received_at ASC
    LIMIT $2
  `, [deviceId, limit]);

  return result.rows.map(mapTelemetryRow);
}

async function getNotificationState(deviceId, channel = 'postration-email') {
  const result = await query(`
    SELECT *
    FROM notification_state
    WHERE device_id = $1 AND channel = $2
    LIMIT 1
  `, [deviceId, channel]);
  const row = result.rows[0];

  return row
    ? {
        deviceId: row.device_id,
        channel: row.channel,
        estado: row.estado,
        alertLevel: row.alert_level,
        lastSentAt: toIso(row.last_sent_at),
        lastMessageId: row.last_message_id
      }
    : null;
}

async function saveNotificationState({ deviceId, analysis, messageId, channel = 'postration-email' }) {
  await query(`
    INSERT INTO devices (device_id, status, updated_at)
    VALUES ($1, 'active', now())
    ON CONFLICT (device_id) DO NOTHING
  `, [deviceId]);

  await query(`
    INSERT INTO notification_state (
      device_id,
      channel,
      estado,
      alert_level,
      last_sent_at,
      last_message_id,
      updated_at
    )
    VALUES ($1, $2, $3, $4, now(), $5, now())
    ON CONFLICT (device_id, channel) DO UPDATE SET
      estado = EXCLUDED.estado,
      alert_level = EXCLUDED.alert_level,
      last_sent_at = EXCLUDED.last_sent_at,
      last_message_id = EXCLUDED.last_message_id,
      updated_at = now()
  `, [
    deviceId,
    channel,
    analysis?.estado || null,
    analysis?.alertLevel || null,
    messageId || null
  ]);
}

async function saveTrainingLabel({ deviceId, estadoEsperado, startAt, endAt, source, notes, payload }) {
  await ensureTrainingLabelsTable();

  const labelStart = toDate(startAt);
  const labelEnd = toDate(endAt);

  await query(`
    DELETE FROM training_labels
    WHERE device_id = $1
      AND start_at = $2
      AND end_at = $3
      AND estado_esperado <> $4
  `, [deviceId, labelStart, labelEnd, estadoEsperado]);

  const result = await query(`
    INSERT INTO training_labels (
      device_id,
      estado_esperado,
      start_at,
      end_at,
      source,
      notes,
      payload,
      updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, now())
    ON CONFLICT (device_id, start_at, end_at, estado_esperado) DO UPDATE SET
      source = EXCLUDED.source,
      notes = EXCLUDED.notes,
      payload = EXCLUDED.payload,
      updated_at = now()
    RETURNING *
  `, [
    deviceId,
    estadoEsperado,
    labelStart,
    labelEnd,
    source || 'manual_review',
    notes || null,
    JSON.stringify(payload || {})
  ]);

  return mapTrainingLabelRow(result.rows[0]);
}

async function listTrainingLabels({ limit = 1000 } = {}) {
  await ensureTrainingLabelsTable();

  const result = await query(`
    SELECT *
    FROM training_labels
    ORDER BY created_at DESC
    LIMIT $1
  `, [limit]);

  return result.rows.map(mapTrainingLabelRow);
}

module.exports = {
  getLastTelemetry,
  getNotificationState,
  getTelemetryForDataset,
  getTelemetryHistory,
  listTrainingLabels,
  insertTelemetry,
  listDevices,
  mapTelemetryRow,
  saveTrainingLabel,
  saveNotificationState
};
