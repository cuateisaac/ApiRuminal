class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = 400;
  }
}

function assertObject(value, fieldName = 'body') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ValidationError(`${fieldName} debe ser un objeto JSON`);
  }
}

function toNumber(value, fieldName) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    throw new ValidationError(`${fieldName} debe ser numerico`);
  }

  return number;
}

function optionalNumber(value, fieldName) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  return toNumber(value, fieldName);
}

function normalizeText(value, fieldName, { required = false, maxLength = 120 } = {}) {
  if (value === undefined || value === null) {
    if (required) {
      throw new ValidationError(`${fieldName} es obligatorio`);
    }

    return null;
  }

  const text = String(value).trim();

  if (!text) {
    if (required) {
      throw new ValidationError(`${fieldName} es obligatorio`);
    }

    return null;
  }

  if (text.length > maxLength) {
    throw new ValidationError(`${fieldName} no debe exceder ${maxLength} caracteres`);
  }

  return text;
}

function validateDeviceId(value) {
  const deviceId = normalizeText(value, 'deviceId', { required: true, maxLength: 64 });

  if (!/^[A-Za-z0-9_-]+$/.test(deviceId)) {
    throw new ValidationError('deviceId solo puede contener letras, numeros, guion y guion bajo');
  }

  return deviceId;
}

function parseLimit(value, { defaultValue, max }) {
  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }

  const limit = Number(value);

  if (!Number.isInteger(limit) || limit < 1) {
    throw new ValidationError('limit debe ser un entero positivo');
  }

  return Math.min(limit, max);
}

function parseCursor(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const cursor = String(value).trim();

  if (!/^[A-Za-z0-9_-]{1,180}$/.test(cursor)) {
    throw new ValidationError('cursor no tiene un formato valido');
  }

  return cursor;
}

module.exports = {
  ValidationError,
  assertObject,
  normalizeText,
  optionalNumber,
  parseCursor,
  parseLimit,
  toNumber,
  validateDeviceId
};
