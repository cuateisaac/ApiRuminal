CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT PRIMARY KEY,
  name TEXT,
  status TEXT DEFAULT 'active',
  animal_id TEXT,
  siniiga TEXT,
  last_seen_at TIMESTAMPTZ,
  last_payload JSONB,
  last_telemetry_id BIGINT,
  virtual BOOLEAN DEFAULT false,
  virtual_scenario TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS telemetry (
  id BIGSERIAL,
  device_id TEXT NOT NULL REFERENCES devices(device_id) ON DELETE CASCADE,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ax DOUBLE PRECISION,
  ay DOUBLE PRECISION,
  az DOUBLE PRECISION,
  pitch DOUBLE PRECISION,
  roll DOUBLE PRECISION,
  magnitude DOUBLE PRECISION,
  temperature DOUBLE PRECISION,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (id, received_at)
);

SELECT create_hypertable('telemetry', 'received_at', if_not_exists => TRUE);

CREATE TABLE IF NOT EXISTS notification_state (
  device_id TEXT NOT NULL REFERENCES devices(device_id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  estado TEXT,
  alert_level TEXT,
  last_sent_at TIMESTAMPTZ,
  last_message_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (device_id, channel)
);

CREATE INDEX IF NOT EXISTS idx_devices_last_seen_at ON devices(last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_device_received_at ON telemetry(device_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_received_at ON telemetry(received_at DESC);
