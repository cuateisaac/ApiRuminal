import { createDemoApiClient } from './demoData';

const DEFAULT_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://apiruminal.onrender.com';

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
    throw new Error(message);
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
    throw new Error(message);
  }

  return payload;
}

export function createApiClient({ baseUrl, dashboardKey, demoMode = false }) {
  const url = trimBaseUrl(baseUrl || DEFAULT_BASE_URL);

  if (demoMode) {
    return createDemoApiClient({ assistantBaseUrl: url, dashboardKey });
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
      postJson(url, `/livestock/assistant/${encodeURIComponent(deviceId)}`, body, {
        dashboardKey,
        signal
      })
  };
}

export { DEFAULT_BASE_URL };
