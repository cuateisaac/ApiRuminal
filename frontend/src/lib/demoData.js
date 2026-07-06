const DEMO_BASE_TIME = Date.UTC(2026, 6, 2, 17, 0, 0);

const DEMO_SCENARIOS = [
  {
    deviceId: 'BOLO-DEMO-001',
    animalId: 'VACA-DEMO-NORMAL',
    siniiga: 'SIM-NORMAL',
    estado: 'NORMAL',
    alertLevel: 'normal',
    startOffsetMinutes: 0
  },
  {
    deviceId: 'BOLO-DEMO-002',
    animalId: 'VACA-DEMO-INACTIVA',
    siniiga: 'SIM-INACTIVA',
    estado: 'INACTIVA',
    alertLevel: 'warning',
    startOffsetMinutes: 15
  },
  {
    deviceId: 'BOLO-DEMO-003',
    animalId: 'VACA-DEMO-POSTRACION',
    siniiga: 'SIM-POSTRACION',
    estado: 'POSIBLE_POSTRACION',
    alertLevel: 'critical',
    startOffsetMinutes: 30
  }
];

function round(value, decimals = 3) {
  return Number(value.toFixed(decimals));
}

function buildRecord(scenario, index) {
  const timestamp = new Date(DEMO_BASE_TIME + scenario.startOffsetMinutes * 60000 + index * 1000).toISOString();
  const phase = index % 6;
  let ax;
  let ay;
  let az;
  let magnitud;
  let pitch;
  let roll;
  let temperature;

  if (scenario.estado === 'NORMAL') {
    magnitud = 9.38 + phase * 0.16;
    ax = 0.22 + phase * 0.08;
    ay = 0.14 + (phase % 3) * 0.09;
    az = 9.12 + phase * 0.12;
    pitch = -8 + phase * 3.4;
    roll = -12 + phase * 4.2;
    temperature = 38.5 + (phase % 2) * 0.12;
  } else if (scenario.estado === 'INACTIVA') {
    magnitud = 9.79 + (index % 4) * 0.015;
    ax = 0.04 + (index % 4) * 0.005;
    ay = 0.03 + (index % 4) * 0.004;
    az = 9.79 + (index % 4) * 0.01;
    pitch = 1.1 + (index % 4) * 0.12;
    roll = 2.2 + (index % 4) * 0.11;
    temperature = 38.7;
  } else {
    magnitud = 9.8 + (index % 4) * 0.012;
    ax = 0.05 + (index % 4) * 0.004;
    ay = 0.08 + (index % 4) * 0.006;
    az = 9.79 + (index % 4) * 0.008;
    pitch = 2.4 + (index % 4) * 0.13;
    roll = 62 + (index % 4) * 0.6;
    temperature = 38.9 + (index % 2) * 0.1;
  }

  return {
    id: `${scenario.deviceId}-${String(index + 1).padStart(4, '0')}`,
    deviceId: scenario.deviceId,
    animalId: scenario.animalId,
    siniiga: scenario.siniiga,
    receivedAt: timestamp,
    ax: round(ax),
    ay: round(ay),
    az: round(az),
    magnitud: round(magnitud),
    pitch: round(pitch, 2),
    roll: round(roll, 2),
    temperature: round(temperature, 2),
    battery: 3.85,
    rssi: -64,
    firmwareVersion: 'dashboard-demo-1.0.0',
    source: 'demo-local'
  };
}

function summarizeScenario(scenario) {
  if (scenario.estado === 'NORMAL') {
    return {
      porcentajeInmovil: 0,
      porcentajeAcostado: 0,
      porcentajeFiebre: 0,
      porcentajeHipotermia: 0
    };
  }

  if (scenario.estado === 'INACTIVA') {
    return {
      porcentajeInmovil: 100,
      porcentajeAcostado: 0,
      porcentajeFiebre: 0,
      porcentajeHipotermia: 0
    };
  }

  return {
    porcentajeInmovil: 100,
    porcentajeAcostado: 100,
    porcentajeFiebre: 0,
    porcentajeHipotermia: 0
  };
}

function buildDemoRecommendations(scenario) {
  if (!scenario) {
    return {
      status: 'ok',
      estado: 'SIN_DATOS',
      alertLevel: 'none',
      urgency: 'operativa',
      summary: 'Sin datos suficientes para recomendar acciones especificas.',
      possibleCauses: ['Muestra insuficiente o dispositivo sin registros recientes.'],
      suggestedActions: ['Verificar senal, bateria y ultimo registro del dispositivo.'],
      producerNote: 'Confirmar que el dispositivo este transmitiendo.',
      veterinarianNote: 'No usar esta ventana como apoyo clinico hasta contar con datos.',
      sources: [{ id: 'demo', title: 'Recomendaciones demo local' }],
      disclaimer: 'Recomendaciones preventivas de apoyo; no sustituyen diagnostico veterinario.'
    };
  }

  if (scenario.estado === 'POSIBLE_POSTRACION') {
    return {
      status: 'ok',
      estado: scenario.estado,
      alertLevel: scenario.alertLevel,
      urgency: 'alta',
      summary: 'Inmovilidad alta con postura lateral persistente; requiere inspeccion directa.',
      possibleCauses: [
        'Posible postracion, dolor, debilidad o condicion que limita la incorporacion.',
        'Sensor desprendido o colocado en posicion anomala.'
      ],
      suggestedActions: [
        'Ubicar al animal de inmediato y verificar si puede incorporarse.',
        'Confirmar respiracion, reaccion, postura y temperatura clinica.',
        'Solicitar revision del responsable o veterinario si la postura persiste.'
      ],
      producerNote: 'Ir al animal y revisar si se levanta normalmente.',
      veterinarianNote: 'Priorizar exploracion fisica y causas de decubito.',
      sources: [{ id: 'demo', title: 'Recomendaciones demo local' }],
      disclaimer: 'Recomendaciones preventivas de apoyo; no sustituyen diagnostico veterinario.'
    };
  }

  if (scenario.estado === 'INACTIVA') {
    return {
      status: 'ok',
      estado: scenario.estado,
      alertLevel: scenario.alertLevel,
      urgency: 'media',
      summary: 'Baja actividad sostenida sin postura lateral critica.',
      possibleCauses: [
        'Descanso normal o baja actividad real.',
        'Sensor quieto, mal colocado o con poca variacion.',
        'Malestar temprano que requiere observacion.'
      ],
      suggestedActions: [
        'Verificar si el animal come, rumia, camina y permanece con el grupo.',
        'Revisar retrasos al desplazarse, separacion del rebanio o postura anormal.',
        'Registrar la observacion para mejorar el dataset.'
      ],
      producerNote: 'Descartar descanso normal y revisar al animal si la baja actividad persiste.',
      veterinarianNote: 'Valorar alimentacion, rumia, locomocion y signos compatibles con enfermedad temprana.',
      sources: [{ id: 'demo', title: 'Recomendaciones demo local' }],
      disclaimer: 'Recomendaciones preventivas de apoyo; no sustituyen diagnostico veterinario.'
    };
  }

  return {
    status: 'ok',
    estado: scenario.estado,
    alertLevel: scenario.alertLevel,
    urgency: 'baja',
    summary: 'Sin senales fuertes de riesgo en la ventana demo.',
    possibleCauses: ['Actividad y postura dentro de lo esperado para el ejemplo.'],
    suggestedActions: [
      'Mantener observacion rutinaria.',
      'Confirmar que el sensor siga transmitiendo.',
      'Usar esta ventana como referencia historica.'
    ],
    producerNote: 'No requiere intervencion inmediata.',
    veterinarianNote: 'Sin hallazgos criticos por reglas en esta ventana.',
    sources: [{ id: 'demo', title: 'Recomendaciones demo local' }],
    disclaimer: 'Recomendaciones preventivas de apoyo; no sustituyen diagnostico veterinario.'
  };
}

const demoRecordsByDevice = new Map(
  DEMO_SCENARIOS.map((scenario) => [
    scenario.deviceId,
    Array.from({ length: 120 }, (_, index) => buildRecord(scenario, index))
  ])
);

function newestFirst(records) {
  return [...records].sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
}

function paginate(records, limit = 120, cursor) {
  const startIndex = cursor ? records.findIndex((record) => record.id === cursor) + 1 : 0;
  const safeStart = Math.max(0, startIndex);
  const page = records.slice(safeStart, safeStart + limit);
  const hasMore = safeStart + limit < records.length;

  return {
    status: 'ok',
    total: page.length,
    limit,
    nextCursor: hasMore ? page.at(-1)?.id || null : null,
    data: page
  };
}

function buildDeviceSummary(scenario) {
  const records = newestFirst(demoRecordsByDevice.get(scenario.deviceId) || []);
  const lastTelemetry = records[0] || null;

  return {
    id: scenario.deviceId,
    deviceId: scenario.deviceId,
    animalId: scenario.animalId,
    siniiga: scenario.siniiga,
    lastSeenAt: lastTelemetry?.receivedAt || null,
    lastTelemetryId: lastTelemetry?.id || null,
    firmwareVersion: 'dashboard-demo-1.0.0',
    lastTelemetry
  };
}

function buildAnalysis(deviceId) {
  const scenario = DEMO_SCENARIOS.find((item) => item.deviceId === deviceId);
  const records = demoRecordsByDevice.get(deviceId) || [];

  if (!scenario || !records.length) {
    return {
      deviceId,
      status: 'sin_datos',
      total: 0,
      estado: 'SIN_DATOS',
      alertLevel: 'none',
      indicators: {},
      reasons: [],
      recommendations: buildDemoRecommendations(null)
    };
  }

  return {
    deviceId,
    status: 'ok',
    total: records.length,
    estado: scenario.estado,
    alertLevel: scenario.alertLevel,
    indicators: {
      ...summarizeScenario(scenario),
      registrosConTemperatura: records.length,
      registrosTemperaturaSinCalibracion: records.length,
      registrosLegacyMagnitudBaja: 0
    },
    quality: {
      temperatureSource: 'demo-local',
      temperatureRequiresCalibration: true,
      temperatureCalibrationOffset: 0,
      immobilityModel: 'demo_controlado'
    },
    mlFeatures: {
      summary: {
        count: records.length,
        startAt: records[0]?.receivedAt || null,
        endAt: records.at(-1)?.receivedAt || null
      },
      windows: [],
      modelReady: true,
      recommendedLabels: ['NORMAL', 'INACTIVA', 'POSTURA_ANOMALA', 'POSIBLE_POSTRACION']
    },
    reasons: scenario.estado === 'NORMAL'
      ? []
      : scenario.estado === 'INACTIVA'
        ? ['Actividad fisica inferior al umbral esperado.']
        : ['Alta inmovilidad combinada con postura lateral anomala.'],
    recommendations: buildDemoRecommendations(scenario)
  };
}

function buildAssistantAnswer(deviceId, body = {}) {
  const analysis = buildAnalysis(deviceId);
  const recommendations = analysis.recommendations || buildDemoRecommendations(null);
  const question = body.question || 'Que debo revisar?';
  const base = [
    `Estado demo: ${analysis.estado}.`,
    `Nivel de alerta: ${analysis.alertLevel}.`,
    `Consulta: ${question}`,
    ''
  ];

  if (analysis.estado === 'POSIBLE_POSTRACION') {
    base.push('Accion sugerida: ubicar al animal, verificar si puede incorporarse y solicitar revision preventiva.');
  } else if (analysis.estado === 'INACTIVA') {
    base.push('Accion sugerida: confirmar si la baja actividad corresponde a descanso normal, revisar alimentacion, rumia y postura.');
  } else {
    base.push('Accion sugerida: mantener observacion rutinaria y confirmar que el sensor siga transmitiendo.');
  }

  base.push('Esta respuesta es de apoyo y no sustituye diagnostico veterinario.');

  return {
    deviceId,
    analysis: {
      estado: analysis.estado,
      alertLevel: analysis.alertLevel,
      indicators: analysis.indicators,
      reasons: analysis.reasons
    },
    assistant: {
      status: 'ok',
      provider: 'demo-local',
      answer: base.join('\n'),
      context: [{ id: 'demo', title: 'Respuesta demo local' }],
      recommendations,
      fallbackUsed: false,
      disclaimer: 'Modo demo local.'
    }
  };
}

function buildDemoAlert(deviceId, body = {}) {
  const analysis = buildAnalysis(deviceId);
  const notification = analysis.estado === 'POSIBLE_POSTRACION'
    ? {
        status: body.dryRun === false ? 'sent' : 'dry_run',
        provider: 'demo-local',
        recipients: [],
        subject: `[APIRuminal] Alerta POSIBLE_POSTRACION - ${deviceId}`,
        messageId: null,
        cooldownMinutes: 60
      }
    : {
        status: 'skipped',
        reason: 'not_critical_postration',
        estado: analysis.estado
      };

  return {
    deviceId,
    dryRun: body.dryRun !== false,
    force: body.force !== false,
    analysis: {
      estado: analysis.estado,
      alertLevel: analysis.alertLevel,
      indicators: analysis.indicators,
      reasons: analysis.reasons
    },
    notification
  };
}

function buildDemoMlStatus() {
  return {
    status: 'ok',
    readyForManualTraining: true,
    modelReady: false,
    nextStep: 'run_manual_training',
    dataset: {
      labelsFile: {
        exists: true,
        path: 'dataset/output/suggested-labels.json',
        labelType: 'pseudo_label',
        needsHumanReview: true,
        totalInputRecords: 510,
        trainingReadySegments: 3,
        labels: {
          NORMAL: 1,
          INACTIVA: 1,
          POSIBLE_POSTRACION: 1
        }
      },
      validation: {
        exists: true,
        path: 'dataset/output/suggested-validation-report.json',
        totalRecords: 510,
        labeledRecords: 500,
        unlabeledRecords: 10,
        totalGroups: 3,
        passedGroups: 3,
        failedGroups: 0,
        accuracy: 1
      },
      features: {
        exists: true,
        csvExists: true,
        path: 'dataset/output/suggested-features.json',
        csvPath: 'dataset/output/suggested-features.csv',
        totalFeatureRows: 3,
        labels: {
          NORMAL: 1,
          INACTIVA: 1,
          POSIBLE_POSTRACION: 1
        }
      }
    },
    model: {
      exists: false,
      path: 'models/ruminal_model.json',
      classes: []
    },
    metrics: {
      exists: false,
      path: 'models/metrics.json'
    }
  };
}

function trimBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

async function requestDemoAssistant(assistantBaseUrl, dashboardKey, deviceId, body) {
  const baseUrl = trimBaseUrl(assistantBaseUrl);

  if (!baseUrl) {
    throw new Error('Sin URL de asistente');
  }

  const analysis = buildAnalysis(deviceId);
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json'
  };

  if (dashboardKey) {
    headers['x-dashboard-key'] = dashboardKey;
  }

  const response = await fetch(`${baseUrl}/livestock/assistant-demo/${encodeURIComponent(deviceId)}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...body,
      analysis
    })
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.message || `HTTP ${response.status}`);
  }

  return payload;
}

async function requestDemoAlert(assistantBaseUrl, dashboardKey, deviceId, body) {
  const baseUrl = trimBaseUrl(assistantBaseUrl);

  if (!baseUrl) {
    throw new Error('Sin URL de alertas');
  }

  const analysis = buildAnalysis(deviceId);
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json'
  };

  if (dashboardKey) {
    headers['x-dashboard-key'] = dashboardKey;
  }

  const response = await fetch(`${baseUrl}/livestock/alerts-demo/${encodeURIComponent(deviceId)}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...body,
      analysis
    })
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.message || `HTTP ${response.status}`);
  }

  return payload;
}

async function requestDemoMlStatus(assistantBaseUrl, dashboardKey) {
  const baseUrl = trimBaseUrl(assistantBaseUrl);

  if (!baseUrl) {
    throw new Error('Sin URL de estado ML');
  }

  const headers = { Accept: 'application/json' };

  if (dashboardKey) {
    headers['x-dashboard-key'] = dashboardKey;
  }

  const response = await fetch(`${baseUrl}/livestock/ml/status`, { headers });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.message || `HTTP ${response.status}`);
  }

  return payload;
}

async function requestDemoTraining(assistantBaseUrl, dashboardKey, body) {
  const baseUrl = trimBaseUrl(assistantBaseUrl);

  if (!baseUrl) {
    throw new Error('Sin URL de entrenamiento');
  }

  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json'
  };

  if (dashboardKey) {
    headers['x-dashboard-key'] = dashboardKey;
  }

  const response = await fetch(`${baseUrl}/livestock/ml/train`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body || {})
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.message || `HTTP ${response.status}`);
  }

  return payload;
}

async function requestDemoSimulation(assistantBaseUrl, dashboardKey, body) {
  const baseUrl = trimBaseUrl(assistantBaseUrl);

  if (!baseUrl) {
    throw new Error('Sin URL de simulador');
  }

  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json'
  };

  if (dashboardKey) {
    headers['x-dashboard-key'] = dashboardKey;
  }

  const response = await fetch(`${baseUrl}/livestock/simulator/generate`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body || {})
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.message || `HTTP ${response.status}`);
  }

  return payload;
}

export function createDemoApiClient({ assistantBaseUrl, dashboardKey } = {}) {
  return {
    baseUrl: 'demo-local',
    health: async () => ({
      status: 'ok',
      service: 'apiruminal-demo',
      timestamp: new Date().toISOString()
    }),
    ready: async () => ({
      status: 'ok',
      firestore: { reachable: false, mode: 'demo' },
      timestamp: new Date().toISOString()
    }),
    devices: async () => ({
      status: 'ok',
      total: DEMO_SCENARIOS.length,
      data: DEMO_SCENARIOS.map(buildDeviceSummary)
    }),
    lastTelemetry: async (deviceId) => ({
      status: 'ok',
      data: newestFirst(demoRecordsByDevice.get(deviceId) || [])[0] || null
    }),
    history: async (deviceId, limit = 120, signal, cursor) => (
      paginate(newestFirst(demoRecordsByDevice.get(deviceId) || []), limit, cursor)
    ),
    analysis: async (deviceId) => buildAnalysis(deviceId),
    mlStatus: async () => {
      try {
        return await requestDemoMlStatus(assistantBaseUrl, dashboardKey);
      } catch (error) {
        return buildDemoMlStatus();
      }
    },
    trainModel: async (body) => requestDemoTraining(assistantBaseUrl, dashboardKey, body),
    simulateTelemetry: async (body) => requestDemoSimulation(assistantBaseUrl, dashboardKey, body),
    testAlert: async (deviceId, body) => {
      try {
        return await requestDemoAlert(assistantBaseUrl, dashboardKey, deviceId, body);
      } catch (error) {
        return buildDemoAlert(deviceId, body);
      }
    },
    assistant: async (deviceId, body) => {
      try {
        return await requestDemoAssistant(assistantBaseUrl, dashboardKey, deviceId, body);
      } catch (error) {
        return buildAssistantAnswer(deviceId, body);
      }
    }
  };
}
