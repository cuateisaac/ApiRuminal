import { createDemoApiClient } from './demoData';

const DEFAULT_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://api.monitorruminal.com';

function trimBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function buildUrl(baseUrl, path, params = {}) {
  const url = new URL(`${trimBaseUrl(baseUrl)}${path}`);

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, value);
    }
  });

  return url;
}

async function requestJson(baseUrl, path, { params, dashboardKey, signal } = {}) {
  const headers = { Accept: 'application/json' };

  if (dashboardKey) {
    headers['x-dashboard-key'] = dashboardKey;
  }

  const response = await fetch(buildUrl(baseUrl, path, params), {
    method: 'GET',
    headers,
    signal
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message = payload?.message || `HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  return payload;
}

async function postJson(baseUrl, path, body, { dashboardKey, signal } = {}) {
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json'
  };

  if (dashboardKey) {
    headers['x-dashboard-key'] = dashboardKey;
  }

  const response = await fetch(buildUrl(baseUrl, path), {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify(body)
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message = payload?.message || `HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  return payload;
}

export function createApiClient({ baseUrl, dashboardKey, demoMode = false, assistantModel = '' }) {
  const url = trimBaseUrl(baseUrl || DEFAULT_BASE_URL);

  function withAssistantModel(body) {
    return assistantModel
      ? { ...(body || {}), model: body?.model || assistantModel }
      : body || {};
  }

  if (demoMode) {
    return createDemoApiClient({ assistantBaseUrl: url, dashboardKey, assistantModel });
  }

  return {
    baseUrl: url,
    health: (signal) => requestJson(url, '/health', { signal }),
    ready: (signal) => requestJson(url, '/ready', { dashboardKey, signal }),
    devices: (signal) => requestJson(url, '/livestock/devices', { dashboardKey, signal }),
    lastTelemetry: (deviceId, signal) =>
      requestJson(url, `/livestock/last/${encodeURIComponent(deviceId)}`, { dashboardKey, signal }),
    history: (deviceId, limit, signal, cursor) =>
      requestJson(url, `/livestock/history/${encodeURIComponent(deviceId)}`, {
        params: { limit, cursor },
        dashboardKey,
        signal
      }),
    analysis: (deviceId, limit, signal) =>
      requestJson(url, `/livestock/analysis/${encodeURIComponent(deviceId)}`, {
        params: { limit },
        dashboardKey,
        signal
      }),
    mlStatus: (signal) => requestJson(url, '/livestock/ml/status', { dashboardKey, signal }),
    assistantModels: (signal) => requestJson(url, '/livestock/assistant/models', { dashboardKey, signal }),
    aiAnomalies: (signal) => requestJson(url, '/livestock/ai/anomalies', { dashboardKey, signal }),
    aiLabels: (signal) => requestJson(url, '/livestock/ai/labels', { dashboardKey, signal }),
    aiModelComparison: (deviceId, limit = 120, signal) =>
      requestJson(url, `/livestock/ai/model-comparison/${encodeURIComponent(deviceId)}`, {
        params: { limit },
        dashboardKey,
        signal
      }),
    modelInterpretation: (body, signal) =>
      postJson(url, '/livestock/ai/models/interpretation', withAssistantModel(body), {
        dashboardKey,
        signal
      }),
    labelAnomaly: (body, signal) =>
      postJson(url, '/livestock/ai/anomalies/label', body || {}, {
        dashboardKey,
        signal
      }),
    trainModel: (body, signal) =>
      postJson(url, '/livestock/ml/train', body || {}, {
        dashboardKey,
        signal
      }),
    simulateTelemetry: (body, signal) =>
      postJson(url, '/livestock/simulator/generate', body || {}, {
        dashboardKey,
        signal
      }),
    testAlert: (deviceId, body, signal) =>
      postJson(url, `/livestock/alerts/test/${encodeURIComponent(deviceId)}`, body, {
        dashboardKey,
        signal
      }),
    assistant: (deviceId, body, signal) =>
      postJson(url, `/livestock/assistant/${encodeURIComponent(deviceId)}`, withAssistantModel(body), {
        dashboardKey,
        signal
      }),
    assistantGlobal: (body, signal) =>
      postJson(url, '/livestock/assistant', withAssistantModel(body), {
        dashboardKey,
        signal
      })
  };
}

export { DEFAULT_BASE_URL };
