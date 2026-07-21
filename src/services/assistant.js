const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434';

function ollamaBaseUrl() {
  return String(process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, '');
}

function formatPercent(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 'N/D';
  }

  return `${number.toFixed(1)}%`;
}

function summarizeMlPrediction(analysis) {
  const prediction = analysis?.mlPrediction;

  if (!prediction || prediction.status !== 'ok') {
    return 'Prediccion IA: no disponible en esta ventana.';
  }

  return [
    `Prediccion IA: ${prediction.estado}.`,
    `Confianza: ${formatPercent(Number(prediction.confidence || 0) * 100)}.`,
    `Modelo: ${prediction.modelType || 'N/D'}.`
  ].join(' ');
}

function summarizeAnomaly(analysis) {
  const anomaly = analysis?.anomalyDetection;

  if (!anomaly || anomaly.status !== 'ok') {
    return 'Anomalias: no disponible.';
  }

  if (!anomaly.isAnomaly) {
    return 'Anomalias: sin comportamiento atipico detectado.';
  }

  return `Anomalias: ${anomaly.estado}, nivel ${anomaly.severity}, score ${anomaly.anomalyScore}. Revisar y etiquetar la ventana.`;
}

function summarizeAnalysis(analysis) {
  const indicators = analysis?.indicators || {};

  return [
    `Estado por reglas: ${analysis?.estado || 'SIN_DATOS'}.`,
    summarizeMlPrediction(analysis),
    summarizeAnomaly(analysis),
    `Nivel de alerta: ${analysis?.alertLevel || 'none'}.`,
    `Inmovilidad: ${formatPercent(indicators.porcentajeInmovil)}.`,
    `Postura lateral: ${formatPercent(indicators.porcentajeAcostado)}.`,
    `Temperatura alta: ${formatPercent(indicators.porcentajeFiebre)}.`,
    `Temperatura baja: ${formatPercent(indicators.porcentajeHipotermia)}.`
  ].join(' ');
}

function buildOllamaMessages({ deviceId, question, analysis, extraContext = [], history = [] }) {
  const fullContext = [...extraContext];
  const contextText = fullContext.length
    ? fullContext.map((item) => `${item.title}: ${item.content}`).join('\n')
    : 'Sin contexto adicional.';
  const system = [
    'Eres un asistente de apoyo para monitoreo ruminal bovino.',
    'Responde en espanol claro, practico y breve.',
    'No presentes el resultado como diagnostico veterinario definitivo.',
    'Contesta directamente la pregunta del usuario.',
    'No repitas datos internos, JSON, etiquetas crudas, nombres de variables ni el texto de entrada.',
    'No uses encabezados como Lectura del sistema, Datos disponibles o Respuesta a la consulta.',
    'Si preguntan que revisar en campo, entrega un checklist accionable de maximo siete puntos.',
    'Si hay alerta critica, prioriza accion preventiva e inspeccion directa.',
    'Cierra con una sola frase corta sobre registrar la observacion si aplica.'
  ].join(' ');
  const user = [
    `Dispositivo: ${deviceId}`,
    summarizeAnalysis(analysis),
    `Razones del sistema: ${(analysis?.reasons || []).join(' ') || 'sin razones activas'}`,
    '',
    'Contexto adicional:',
    contextText,
    '',
    `Pregunta del usuario: ${question}`
  ].join('\n');
  const safeHistory = Array.isArray(history)
    ? history.slice(-6).filter((message) => ['user', 'assistant'].includes(message.role))
    : [];

  return [
    { role: 'system', content: system },
    ...safeHistory.map((message) => ({
      role: message.role,
      content: String(message.content || '').slice(0, 1200)
    })),
    { role: 'user', content: user }
  ];
}

async function callOllama(messages, selectedModel) {
  const model = String(selectedModel || process.env.OLLAMA_MODEL || '').trim();

  if (!model) {
    throw new Error('Falta OLLAMA_MODEL');
  }

  const baseUrl = ollamaBaseUrl();
  const timeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS || 20000);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        options: {
          temperature: Number(process.env.OLLAMA_TEMPERATURE || 0.2)
        }
      })
    });
    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(payload?.error || `Ollama respondio HTTP ${response.status}`);
    }

    return {
      answer: payload?.message?.content?.trim() || '',
      model
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function listOllamaModels() {
  const response = await fetch(`${ollamaBaseUrl()}/api/tags`);
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.error || `Ollama respondio HTTP ${response.status}`);
  }

  const models = Array.isArray(payload?.models)
    ? payload.models.map((model) => ({
      name: model.name,
      modifiedAt: model.modified_at || null,
      size: model.size || null
    })).filter((model) => model.name)
    : [];

  return {
    status: 'ok',
    provider: 'ollama',
    currentModel: process.env.OLLAMA_MODEL || '',
    models
  };
}

async function generateAssistantReply({ deviceId, question, analysis, history, extraContext = [], model }) {
  const safeQuestion = String(question || '').trim().slice(0, 6000);

  if (!safeQuestion) {
    const error = new Error('La pregunta no puede estar vacia.');
    error.statusCode = 400;
    error.expose = true;
    throw error;
  }

  const contextSummary = extraContext.map(({ id, title }) => ({ id, title: title || id || 'contexto' }));

  try {
    const result = await callOllama(buildOllamaMessages({
      deviceId,
      question: safeQuestion,
      analysis,
      extraContext,
      history
    }), model);

    return {
      status: 'ok',
      provider: 'ollama',
      model: result.model,
      answer: result.answer,
      context: contextSummary
    };
  } catch (error) {
    const assistantError = new Error(`Ollama no esta disponible: ${error.message}`);
    assistantError.statusCode = 503;
    assistantError.expose = true;
    throw assistantError;
  }
}

function buildModelInterpretationMessages({ trainingStatus, models }) {
  const system = [
    'Eres un especialista en aprendizaje automatico aplicado a monitoreo ruminal bovino.',
    'Responde solo sobre la comparacion de modelos de IA supervisada.',
    'No incluyas diagnostico veterinario, recomendaciones clinicas ni resumen del hato.',
    'No repitas el JSON recibido.',
    'Estructura la respuesta en cuatro bloques cortos: lectura general, papel de cada modelo, discrepancias, uso para entrenamiento.'
  ].join(' ');
  const user = [
    'Datos de entrenamiento:',
    JSON.stringify(trainingStatus || {}),
    '',
    'Resultados por modelo:',
    JSON.stringify(models || []),
    '',
    'Genera una interpretacion breve, util para explicar el modulo de IA en una exposicion tecnica.'
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];
}

async function generateModelInterpretation({ trainingStatus, models, model }) {
  try {
    const result = await callOllama(buildModelInterpretationMessages({ trainingStatus, models }), model);

    return {
      status: 'ok',
      provider: 'ollama',
      model: result.model,
      answer: result.answer
    };
  } catch (error) {
    const assistantError = new Error(`Ollama no esta disponible: ${error.message}`);
    assistantError.statusCode = 503;
    assistantError.expose = true;
    throw assistantError;
  }
}

module.exports = {
  generateAssistantReply,
  generateModelInterpretation,
  listOllamaModels,
  summarizeAnalysis
};
