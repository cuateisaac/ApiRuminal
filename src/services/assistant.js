const {
  getRecommendations,
  recommendationsToKnowledge
} = require('./recommendations');

const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434';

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

function formatList(title, values) {
  if (!values?.length) {
    return `${title}\n- Sin datos suficientes.`;
  }

  return [
    title,
    ...values.map((value) => `- ${value}`)
  ].join('\n');
}

function buildLocalAnswer({ deviceId, question, analysis, recommendations }) {
  const reasons = analysis?.reasons?.length
    ? analysis.reasons.join(' ')
    : 'No hay razones de alerta activas en la ventana analizada.';

  return [
    `Analisis para ${deviceId}: ${summarizeAnalysis(analysis)}`,
    '',
    `Lectura del sistema: ${reasons}`,
    '',
    `Resumen preventivo: ${recommendations.summary}`,
    '',
    formatList('Causas posibles:', recommendations.possibleCauses),
    '',
    formatList('Acciones sugeridas:', recommendations.suggestedActions),
    '',
    `Para productor: ${recommendations.producerNote}`,
    `Para veterinario: ${recommendations.veterinarianNote}`,
    '',
    `Respuesta a la consulta: ${question}`,
    'Usa esta respuesta como apoyo preventivo. Confirma el estado del animal con observacion directa y criterio veterinario cuando exista alerta.'
  ].join('\n');
}

function buildOllamaMessages({ deviceId, question, analysis, recommendations, context, history = [] }) {
  const contextText = context.length
    ? context.map((item) => `${item.title}: ${item.content}`).join('\n')
    : 'Sin contexto adicional.';
  const actionsText = recommendations.suggestedActions.map((action) => `- ${action}`).join('\n');
  const causesText = recommendations.possibleCauses.map((cause) => `- ${cause}`).join('\n');
  const system = [
    'Eres un asistente de apoyo para monitoreo ruminal bovino.',
    'Responde en espanol claro, practico y estructurado.',
    'No presentes el resultado como diagnostico veterinario definitivo.',
    'Usa el analisis del sistema, los indicadores y las recomendaciones estructuradas.',
    'Si hay alerta critica, prioriza accion preventiva e inspeccion directa.'
  ].join(' ');
  const user = [
    `Dispositivo: ${deviceId}`,
    summarizeAnalysis(analysis),
    `Razones del sistema: ${(analysis?.reasons || []).join(' ') || 'sin razones activas'}`,
    '',
    'Base de conocimiento:',
    contextText,
    '',
    'Recomendaciones estructuradas:',
    `Urgencia: ${recommendations.urgency}`,
    `Resumen: ${recommendations.summary}`,
    'Causas posibles:',
    causesText || '- Sin datos suficientes.',
    'Acciones sugeridas:',
    actionsText || '- Sin datos suficientes.',
    `Nota productor: ${recommendations.producerNote}`,
    `Nota veterinaria: ${recommendations.veterinarianNote}`,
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

async function callOllama(messages) {
  const model = process.env.OLLAMA_MODEL;

  if (!model) {
    throw new Error('Falta OLLAMA_MODEL');
  }

  const baseUrl = String(process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, '');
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

function retrieveKnowledge({ question, analysis, limit = 4 }) {
  const recommendations = getRecommendations({ question, analysis, limit });

  return recommendationsToKnowledge(recommendations);
}

async function generateAssistantReply({ deviceId, question, analysis, history }) {
  const safeQuestion = String(question || '').trim().slice(0, 1000);
  const provider = String(process.env.ASSISTANT_PROVIDER || 'local').toLowerCase();

  if (!safeQuestion) {
    return {
      status: 'error',
      provider,
      message: 'La pregunta no puede estar vacia.'
    };
  }

  const recommendations = getRecommendations({ question: safeQuestion, analysis });
  const context = recommendationsToKnowledge(recommendations);
  const contextSummary = context.map(({ id, title }) => ({ id, title }));

  if (provider === 'ollama') {
    try {
      const result = await callOllama(buildOllamaMessages({
        deviceId,
        question: safeQuestion,
        analysis,
        recommendations,
        context,
        history
      }));

      return {
        status: 'ok',
        provider: 'ollama',
        model: result.model,
        answer: result.answer,
        context: contextSummary,
        recommendations,
        fallbackUsed: false,
        disclaimer: 'Respuesta de apoyo preventivo; no sustituye diagnostico veterinario.'
      };
    } catch (error) {
      return {
        status: 'ok',
        provider: 'local_fallback',
        answer: buildLocalAnswer({ deviceId, question: safeQuestion, analysis, recommendations }),
        context: contextSummary,
        recommendations,
        fallbackUsed: true,
        fallbackReason: error.message,
        disclaimer: 'Ollama no estuvo disponible; se genero una respuesta local de respaldo.'
      };
    }
  }

  return {
    status: 'ok',
    provider: 'local',
    answer: buildLocalAnswer({ deviceId, question: safeQuestion, analysis, recommendations }),
    context: contextSummary,
    recommendations,
    fallbackUsed: false,
    disclaimer: 'Respuesta de apoyo preventivo; no sustituye diagnostico veterinario.'
  };
}

module.exports = {
  generateAssistantReply,
  retrieveKnowledge,
  summarizeAnalysis
};
