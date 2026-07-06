const DEFAULT_RULES = {
  gravityMagnitude: 9.81,
  gravityTolerance: 0.45,
  legacyImmobileMagnitude: 0.5,
  magnitudeDeltaThreshold: 0.18,
  postureDeltaDegrees: 3,
  lyingRollDegrees: 45,
  inactivePercent: 50,
  downerImmobilePercent: 70,
  downerLyingPercent: 50,
  feverTemperature: 39.5,
  hypothermiaTemperature: 37.5,
  temperatureCalibrationOffset: Number(process.env.TEMPERATURE_CALIBRATION_OFFSET || 0),
  windowSeconds: 60,
  fallbackWindowRecords: 20,
  maxWindows: 20
};

function round(value, decimals = 2) {
  if (!Number.isFinite(value)) {
    return null;
  }

  return Number(value.toFixed(decimals));
}

function numberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function readTimestamp(value) {
  if (!value) return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }

  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const seconds = value._seconds ?? value.seconds;
  const nanos = value._nanoseconds ?? value.nanoseconds ?? 0;

  if (typeof seconds === 'number') {
    return new Date(seconds * 1000 + Math.floor(nanos / 1000000));
  }

  if (typeof value.toDate === 'function') {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }

  return null;
}

function average(values) {
  const clean = values.filter((value) => Number.isFinite(value));

  if (!clean.length) {
    return null;
  }

  return clean.reduce((sum, value) => sum + value, 0) / clean.length;
}

function standardDeviation(values) {
  const clean = values.filter((value) => Number.isFinite(value));

  if (clean.length < 2) {
    return 0;
  }

  const mean = average(clean);
  const variance = average(clean.map((value) => (value - mean) ** 2));

  return Math.sqrt(variance);
}

function normalizeRecords(records, rules) {
  const normalized = records
    .map((record, index) => {
      const temperature = numberOrNull(record.temperature);
      const calibratedTemperature = record.temperatureCalibratedValue !== undefined
        ? numberOrNull(record.temperatureCalibratedValue)
        : temperature === null
          ? null
          : temperature + rules.temperatureCalibrationOffset;

      return {
        ...record,
        index,
        ax: numberOrNull(record.ax),
        ay: numberOrNull(record.ay),
        az: numberOrNull(record.az),
        pitch: numberOrNull(record.pitch),
        roll: numberOrNull(record.roll),
        magnitud: numberOrNull(record.magnitud ?? record.magnitude),
        temperature,
        calibratedTemperature,
        timestamp: readTimestamp(record.receivedAt)
      };
    })
    .filter((record) => record.magnitud !== null || record.roll !== null || record.temperature !== null);

  const hasTimestamps = normalized.some((record) => record.timestamp);

  if (hasTimestamps) {
    return normalized.sort((a, b) => {
      const aTime = a.timestamp?.getTime() ?? 0;
      const bTime = b.timestamp?.getTime() ?? 0;
      return aTime - bTime;
    });
  }

  return normalized.reverse();
}

function isLegacyLowMagnitude(record, rules) {
  return record.magnitud !== null && record.magnitud < rules.legacyImmobileMagnitude;
}

function isStableAroundGravity(record, previous, rules) {
  if (record.magnitud === null) {
    return false;
  }

  const nearGravity = Math.abs(record.magnitud - rules.gravityMagnitude) <= rules.gravityTolerance;

  if (!nearGravity) {
    return false;
  }

  if (!previous) {
    return true;
  }

  const magnitudeDelta = previous.magnitud === null
    ? 0
    : Math.abs(record.magnitud - previous.magnitud);
  const rollDelta = record.roll === null || previous.roll === null
    ? 0
    : Math.abs(record.roll - previous.roll);
  const pitchDelta = record.pitch === null || previous.pitch === null
    ? 0
    : Math.abs(record.pitch - previous.pitch);

  return (
    magnitudeDelta <= rules.magnitudeDeltaThreshold &&
    rollDelta <= rules.postureDeltaDegrees &&
    pitchDelta <= rules.postureDeltaDegrees
  );
}

function classifyRecords(records, rules) {
  return records.map((record, index) => {
    const previous = index > 0 ? records[index - 1] : null;
    const immobile = isLegacyLowMagnitude(record, rules) || isStableAroundGravity(record, previous, rules);
    const lying = record.roll !== null && Math.abs(record.roll) > rules.lyingRollDegrees;
    const movementIntensity = record.magnitud === null
      ? null
      : Math.abs(record.magnitud - rules.gravityMagnitude);

    return {
      ...record,
      immobile,
      lying,
      movementIntensity
    };
  });
}

function buildWindows(records, rules) {
  if (!records.length) {
    return [];
  }

  const hasTimestamps = records.every((record) => record.timestamp);
  const windows = [];

  if (hasTimestamps) {
    let current = [];
    let windowStart = records[0].timestamp.getTime();

    records.forEach((record) => {
      const recordTime = record.timestamp.getTime();
      const outsideWindow = recordTime - windowStart >= rules.windowSeconds * 1000;

      if (outsideWindow && current.length) {
        windows.push(current);
        current = [];
        windowStart = recordTime;
      }

      current.push(record);
    });

    if (current.length) {
      windows.push(current);
    }
  } else {
    for (let index = 0; index < records.length; index += rules.fallbackWindowRecords) {
      windows.push(records.slice(index, index + rules.fallbackWindowRecords));
    }
  }

  return windows.slice(-rules.maxWindows);
}

function summarizeRecords(records, rules = DEFAULT_RULES) {
  const magnitudes = records.map((record) => record.magnitud).filter(Number.isFinite);
  const temperatures = records.map((record) => record.calibratedTemperature).filter(Number.isFinite);
  const movement = records.map((record) => record.movementIntensity).filter(Number.isFinite);
  const rollAbs = records.map((record) => Math.abs(record.roll)).filter(Number.isFinite);
  const pitch = records.map((record) => record.pitch).filter(Number.isFinite);
  const immobileCount = records.filter((record) => record.immobile).length;
  const lyingCount = records.filter((record) => record.lying).length;
  const feverCount = records.filter((record) => (
    Number.isFinite(record.calibratedTemperature) && record.calibratedTemperature >= rules.feverTemperature
  )).length;
  const hypothermiaCount = records.filter((record) => (
    Number.isFinite(record.calibratedTemperature) && record.calibratedTemperature <= rules.hypothermiaTemperature
  )).length;

  return {
    count: records.length,
    startAt: records[0]?.timestamp?.toISOString() || null,
    endAt: records.at(-1)?.timestamp?.toISOString() || null,
    avgMagnitude: round(average(magnitudes)),
    magnitudeStdDev: round(standardDeviation(magnitudes), 3),
    avgMovementIntensity: round(average(movement), 3),
    avgTemperature: round(average(temperatures)),
    minTemperature: round(Math.min(...temperatures)),
    maxTemperature: round(Math.max(...temperatures)),
    avgRollAbs: round(average(rollAbs)),
    maxRollAbs: round(Math.max(...rollAbs)),
    avgPitch: round(average(pitch)),
    immobilePercent: round((immobileCount / records.length) * 100),
    lyingPercent: round((lyingCount / records.length) * 100),
    feverPercent: temperatures.length ? round((feverCount / temperatures.length) * 100) : 0,
    hypothermiaPercent: temperatures.length ? round((hypothermiaCount / temperatures.length) * 100) : 0
  };
}

function summarizeWindows(records, rules) {
  return buildWindows(records, rules).map((windowRecords, index) => ({
    windowIndex: index + 1,
    ...summarizeRecords(windowRecords, rules)
  }));
}

function analyzeTelemetry(records, rules = DEFAULT_RULES) {
  const normalized = classifyRecords(normalizeRecords(records, rules), rules);

  if (!normalized.length) {
    return {
      status: 'sin_datos',
      total: 0,
      estado: 'SIN_DATOS',
      alertLevel: 'none',
      indicators: {},
      mlFeatures: {
        summary: {},
        windows: [],
        modelReady: false
      }
    };
  }

  const immobile = normalized.filter((record) => record.immobile);
  const lying = normalized.filter((record) => record.lying);
  const withTemperature = normalized.filter((record) => Number.isFinite(record.calibratedTemperature));
  const fever = withTemperature.filter((record) => record.calibratedTemperature >= rules.feverTemperature);
  const hypothermia = withTemperature.filter((record) => record.calibratedTemperature <= rules.hypothermiaTemperature);
  const uncalibratedTemperature = withTemperature.filter((record) => record.temperatureCalibrated !== true);

  const porcentajeInmovil = round((immobile.length / normalized.length) * 100);
  const porcentajeAcostado = round((lying.length / normalized.length) * 100);
  const porcentajeFiebre = withTemperature.length
    ? round((fever.length / withTemperature.length) * 100)
    : 0;
  const porcentajeHipotermia = withTemperature.length
    ? round((hypothermia.length / withTemperature.length) * 100)
    : 0;

  let estado = 'NORMAL';
  let alertLevel = 'normal';
  const reasons = [];

  if (
    porcentajeInmovil > rules.downerImmobilePercent &&
    porcentajeAcostado > rules.downerLyingPercent
  ) {
    estado = 'POSIBLE_POSTRACION';
    alertLevel = 'critical';
    reasons.push('Alta inmovilidad combinada con postura lateral anomala.');
  } else if (porcentajeInmovil > rules.inactivePercent) {
    estado = 'INACTIVA';
    alertLevel = 'warning';
    reasons.push('Actividad fisica inferior al umbral esperado.');
  }

  if (porcentajeFiebre > 30) {
    alertLevel = alertLevel === 'critical' ? alertLevel : 'warning';
    reasons.push('Temperatura superior al umbral fisiologico configurado.');
  }

  if (porcentajeHipotermia > 30) {
    alertLevel = alertLevel === 'critical' ? alertLevel : 'warning';
    reasons.push('Temperatura inferior al umbral fisiologico configurado.');
  }

  const windowFeatures = summarizeWindows(normalized, rules);

  return {
    status: 'ok',
    total: normalized.length,
    estado,
    alertLevel,
    indicators: {
      porcentajeInmovil,
      porcentajeAcostado,
      porcentajeFiebre,
      porcentajeHipotermia,
      registrosConTemperatura: withTemperature.length,
      registrosTemperaturaSinCalibracion: uncalibratedTemperature.length,
      registrosLegacyMagnitudBaja: normalized.filter((record) => isLegacyLowMagnitude(record, rules)).length
    },
    quality: {
      temperatureSource: 'mpu6050_sensor',
      temperatureRequiresCalibration: uncalibratedTemperature.length > 0,
      temperatureCalibrationOffset: rules.temperatureCalibrationOffset,
      immobilityModel: 'gravity_stability_with_legacy_low_magnitude_compatibility'
    },
    mlFeatures: {
      summary: summarizeRecords(normalized, rules),
      windows: windowFeatures,
      modelReady: windowFeatures.length >= 3,
      recommendedLabels: ['NORMAL', 'INACTIVA', 'POSTURA_ANOMALA', 'POSIBLE_POSTRACION']
    },
    rules,
    reasons
  };
}

module.exports = { analyzeTelemetry, DEFAULT_RULES };
