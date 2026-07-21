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
);

CREATE INDEX IF NOT EXISTS idx_training_labels_device_time ON training_labels(device_id, start_at, end_at);
CREATE INDEX IF NOT EXISTS idx_training_labels_estado ON training_labels(estado_esperado);
