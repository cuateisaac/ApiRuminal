export function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function readTimestamp(value) {
  if (!value) return null;

  if (typeof value === 'string') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const seconds = value._seconds ?? value.seconds;
  const nanos = value._nanoseconds ?? value.nanoseconds ?? 0;

  if (typeof seconds === 'number') {
    return new Date(seconds * 1000 + Math.floor(nanos / 1000000));
  }

  return null;
}

export function formatDateTime(value) {
  const date = readTimestamp(value);

  if (!date) return 'Sin fecha';

  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).format(date);
}

export function formatRelative(value) {
  const date = readTimestamp(value);
  if (!date) return 'Sin lectura';

  const diffMs = Date.now() - date.getTime();
  const seconds = Math.max(0, Math.round(diffMs / 1000));

  if (seconds < 60) return `hace ${seconds} s`;

  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;

  const hours = Math.round(minutes / 60);
  if (hours < 48) return `hace ${hours} h`;

  const days = Math.round(hours / 24);
  return `hace ${days} dias`;
}

export function formatMetric(value, decimals = 1, suffix = '') {
  const number = toNumber(value);
  if (number === null) return 'N/D';
  return `${number.toFixed(decimals)}${suffix}`;
}

export function getDeviceLabel(device) {
  return device?.animalId || device?.deviceId || device?.id || 'Dispositivo';
}

export function getDeviceId(device) {
  return device?.deviceId || device?.id || '';
}

export function severityFromAlert(alertLevel) {
  if (alertLevel === 'critical') return 'critical';
  if (alertLevel === 'warning') return 'warning';
  if (alertLevel === 'none') return 'muted';
  return 'normal';
}

export function describeTelemetry(record) {
  const labels = [];
  const temp = toNumber(record?.temperature);
  const roll = Math.abs(toNumber(record?.roll) ?? 0);
  const magnitude = toNumber(record?.magnitud ?? record?.magnitude);

  if (temp !== null && temp >= 39.5) labels.push('Temperatura alta');
  if (temp !== null && temp <= 37.5) labels.push('Temperatura baja');
  if (roll > 45) labels.push('Postura lateral');
  if (magnitude !== null && magnitude < 0.5) labels.push('Baja actividad');

  return labels.length ? labels : ['Lectura normal'];
}

export function newestFirst(records) {
  return [...records].sort((a, b) => {
    const aDate = readTimestamp(a.receivedAt)?.getTime() ?? 0;
    const bDate = readTimestamp(b.receivedAt)?.getTime() ?? 0;
    return bDate - aDate;
  });
}

export function chartPoints(records, field) {
  return newestFirst(records)
    .reverse()
    .map((record) => ({
      value: toNumber(record[field]),
      label: formatDateTime(record.receivedAt)
    }))
    .filter((point) => point.value !== null);
}
