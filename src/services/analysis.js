const DEFAULT_RULES = {
  immobileMagnitude: 0.5,
  lyingRollDegrees: 45,
  inactivePercent: 50,
  downerImmobilePercent: 70,
  downerLyingPercent: 50,
  feverTemperature: 39.5,
  hypothermiaTemperature: 37.5
};

function round(value, decimals = 2) {
  return Number(value.toFixed(decimals));
}

function analyzeTelemetry(records, rules = DEFAULT_RULES) {
  if (!records.length) {
    return {
      status: 'sin_datos',
      total: 0,
      estado: 'SIN_DATOS',
      alertLevel: 'none',
      indicators: {}
    };
  }

  const immobile = records.filter((record) => record.magnitud < rules.immobileMagnitude);
  const lying = records.filter((record) => Math.abs(record.roll) > rules.lyingRollDegrees);
  const withTemperature = records.filter((record) => typeof record.temperature === 'number');
  const fever = withTemperature.filter((record) => record.temperature >= rules.feverTemperature);
  const hypothermia = withTemperature.filter((record) => record.temperature <= rules.hypothermiaTemperature);

  const porcentajeInmovil = round((immobile.length / records.length) * 100);
  const porcentajeAcostado = round((lying.length / records.length) * 100);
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

  return {
    status: 'ok',
    total: records.length,
    estado,
    alertLevel,
    indicators: {
      porcentajeInmovil,
      porcentajeAcostado,
      porcentajeFiebre,
      porcentajeHipotermia,
      registrosConTemperatura: withTemperature.length
    },
    rules,
    reasons
  };
}

module.exports = { analyzeTelemetry, DEFAULT_RULES };
