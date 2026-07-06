const SOURCE_DOCUMENTS = {
  animal_sick_actions: {
    id: 'animal_sick_actions',
    title: 'Recomendaciones para actuar ante un animal enfermo',
    fileName: 'RECOMENDACICONES ACTUAR A UN ANIMAL ENFERMO.txt'
  },
  data_based_recommendations: {
    id: 'data_based_recommendations',
    title: 'Recomendaciones basadas en datos',
    fileName: 'RECOMENDACIONES BASADAS EN DATOS.txt'
  },
  precision_livestock_summary: {
    id: 'precision_livestock_summary',
    title: 'Resumen tecnico de ganaderia de precision',
    fileName: 'RESUMEN DE TEXTOS.txt'
  }
};

const RECOMMENDATION_LIBRARY = [
  {
    id: 'normal-monitoring',
    title: 'Seguimiento preventivo sin alerta',
    statuses: ['NORMAL'],
    alertLevels: ['normal'],
    keywords: ['normal', 'monitoreo', 'rutina', 'seguimiento', 'sensor'],
    urgency: 'baja',
    possibleCauses: [
      'La ventana analizada no muestra inmovilidad persistente ni postura lateral anomala.',
      'El patron puede corresponder a actividad y descanso dentro de lo esperado para el animal.'
    ],
    suggestedActions: [
      'Mantener observacion rutinaria del animal y del grupo.',
      'Confirmar que el sensor siga transmitiendo con lecturas recientes.',
      'Usar este estado como referencia historica para comparar cambios posteriores.'
    ],
    interpretation: 'El sistema no detecta una senal fuerte de riesgo en la ventana seleccionada.',
    producerNote: 'No requiere intervencion inmediata; conviene seguir observando alimentacion, rumia y desplazamiento.',
    veterinarianNote: 'Sin hallazgos criticos por reglas. Mantener registro como linea base para comparar futuras desviaciones.',
    sourceIds: ['data_based_recommendations', 'precision_livestock_summary']
  },
  {
    id: 'inactive-behavior',
    title: 'Baja actividad o inmovilidad prolongada',
    statuses: ['INACTIVA'],
    alertLevels: ['warning'],
    keywords: ['inactiva', 'inmovilidad', 'baja', 'actividad', 'descanso', 'rumia', 'alimentacion'],
    urgency: 'media',
    possibleCauses: [
      'Descanso normal, especialmente si el animal conserva alimentacion y rumia.',
      'Sensor quieto, mal colocado o sin variacion suficiente.',
      'Reduccion real de actividad asociada a malestar, cojera, metritis, mastitis o trastornos metabolicos.'
    ],
    suggestedActions: [
      'Ubicar visualmente al animal y verificar si esta comiendo, rumiando, caminando y permaneciendo con el grupo.',
      'Revisar si hay separacion del rebanio, retrasos al desplazarse o postura anormal sostenida.',
      'Comparar contra el historial del mismo animal antes de concluir enfermedad.',
      'Registrar la observacion y la accion tomada para fortalecer el dataset etiquetado.'
    ],
    interpretation: 'La alerta indica baja actividad, pero no confirma por si sola una condicion clinica.',
    producerNote: 'Primero descarta descanso normal y problemas del sensor; si la baja actividad persiste, pide revision.',
    veterinarianNote: 'Conviene valorar alimentacion, rumia, locomocion, ubre, temperatura clinica y signos compatibles con enfermedad temprana.',
    sourceIds: ['animal_sick_actions', 'data_based_recommendations', 'precision_livestock_summary']
  },
  {
    id: 'possible-downer',
    title: 'Posible postracion o postura lateral persistente',
    statuses: ['POSIBLE_POSTRACION'],
    alertLevels: ['critical'],
    keywords: ['postracion', 'postura', 'lateral', 'critica', 'acostado', 'inmovil'],
    urgency: 'alta',
    possibleCauses: [
      'Inmovilidad alta combinada con inclinacion lateral anomala.',
      'Dolor, cojera severa, trastorno metabolico, agotamiento, metritis, mastitis u otra condicion que requiere inspeccion.',
      'Sensor desprendido o colocado en una posicion que simula postura lateral.'
    ],
    suggestedActions: [
      'Ubicar al animal de inmediato y verificar si puede incorporarse por si mismo.',
      'Confirmar respiracion, reaccion, postura, temperatura clinica y signos visibles de dolor o debilidad.',
      'Separar o contener al animal si existe riesgo para el rebanio o para su manejo.',
      'Solicitar revision del productor responsable o personal veterinario cuando la postura persista.'
    ],
    interpretation: 'Es una alerta preventiva de prioridad alta; debe confirmarse con inspeccion directa.',
    producerNote: 'La accion principal es ir al animal, revisar si se levanta y pedir apoyo si no responde normalmente.',
    veterinarianNote: 'Priorizar exploracion fisica, temperatura con instrumento confiable, estado metabolico, locomocion y posibles causas de decubito.',
    sourceIds: ['animal_sick_actions', 'precision_livestock_summary']
  },
  {
    id: 'temperature-high',
    title: 'Temperatura alta como indicador complementario',
    statuses: ['NORMAL', 'INACTIVA', 'POSIBLE_POSTRACION'],
    alertLevels: ['warning', 'critical'],
    keywords: ['temperatura', 'fiebre', 'calor', 'alta'],
    when: (analysis) => Number(analysis?.indicators?.porcentajeFiebre || 0) > 0,
    urgency: 'media',
    possibleCauses: [
      'La temperatura del sensor puede estar elevada por ambiente, montaje o falta de calibracion.',
      'Si se confirma clinicamente, puede acompanar procesos inflamatorios o infecciosos.'
    ],
    suggestedActions: [
      'Confirmar temperatura con un instrumento veterinario confiable antes de tomar decisiones clinicas.',
      'Revisar condiciones ambientales como estres por calor, barro o exposicion prolongada.',
      'Usar la temperatura junto con actividad, postura e historial, no como diagnostico aislado.'
    ],
    interpretation: 'La temperatura del MPU6050 es experimental en este MVP y debe tratarse como dato auxiliar.',
    producerNote: 'Si el sensor marca temperatura alta, confirma manualmente y observa apetito, rumia y actitud.',
    veterinarianNote: 'Interpretar temperatura del dispositivo con cautela; requiere calibracion y confirmacion clinica.',
    sourceIds: ['animal_sick_actions', 'data_based_recommendations']
  },
  {
    id: 'temperature-low',
    title: 'Temperatura baja como indicador complementario',
    statuses: ['NORMAL', 'INACTIVA', 'POSIBLE_POSTRACION'],
    alertLevels: ['warning', 'critical'],
    keywords: ['temperatura', 'hipotermia', 'frio', 'baja'],
    when: (analysis) => Number(analysis?.indicators?.porcentajeHipotermia || 0) > 0,
    urgency: 'media',
    possibleCauses: [
      'La lectura puede verse afectada por calibracion, ambiente o ubicacion del sensor.',
      'Si se confirma clinicamente, una temperatura baja junto con inmovilidad requiere atencion.'
    ],
    suggestedActions: [
      'Confirmar temperatura con instrumento confiable.',
      'Revisar si el animal esta mojado, expuesto a frio o separado del grupo.',
      'Priorizar inspeccion si coincide con baja actividad o postura lateral persistente.'
    ],
    interpretation: 'La lectura baja es un indicador auxiliar; debe validarse antes de inferir condicion clinica.',
    producerNote: 'Combina esta senal con observacion directa del animal y del ambiente.',
    veterinarianNote: 'Validar medicion y correlacionar con estado general, perfusion, hidratacion y movilidad.',
    sourceIds: ['animal_sick_actions', 'data_based_recommendations']
  },
  {
    id: 'data-quality',
    title: 'Calidad del dato y calibracion',
    statuses: ['NORMAL', 'INACTIVA', 'POSIBLE_POSTRACION', 'SIN_DATOS'],
    alertLevels: ['none', 'normal', 'warning', 'critical'],
    keywords: ['calibracion', 'sensor', 'datos', 'calidad', 'muestra'],
    when: (analysis) => (
      analysis?.estado === 'SIN_DATOS' ||
      analysis?.quality?.temperatureRequiresCalibration === true ||
      Number(analysis?.total || 0) < 20
    ),
    urgency: 'operativa',
    possibleCauses: [
      'Muestra pequena, datos incompletos o temperatura sin calibracion.',
      'Sensor mal colocado, sin bateria suficiente o sin transmision reciente.'
    ],
    suggestedActions: [
      'Verificar montaje del bolo o sensor, bateria, senal y hora del ultimo registro.',
      'Aumentar la ventana de analisis si hay pocos registros.',
      'Marcar manualmente observaciones reales para mejorar el dataset experimental.'
    ],
    interpretation: 'La confiabilidad mejora cuando hay suficientes registros y calibracion consistente.',
    producerNote: 'Antes de interpretar una alerta, confirma que el dispositivo este funcionando bien.',
    veterinarianNote: 'Considerar calidad de senal y representatividad temporal antes de usar la salida como apoyo clinico.',
    sourceIds: ['data_based_recommendations', 'precision_livestock_summary']
  }
];

const URGENCY_RANK = {
  alta: 4,
  media: 3,
  operativa: 2,
  baja: 1
};

const STOP_WORDS = new Set([
  'que',
  'debo',
  'esta',
  'este',
  'para',
  'por',
  'con',
  'los',
  'las',
  'una',
  'uno',
  'del',
  'de',
  'el',
  'la',
  'en',
  'un'
]);

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokenize(value) {
  return normalizeText(value)
    .split(/[^a-z0-9_]+/i)
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function formatPercent(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 'N/D';
  }

  return `${number.toFixed(1)}%`;
}

function scoreRecommendation(item, { analysis, question }) {
  const estado = analysis?.estado || 'SIN_DATOS';
  const alertLevel = analysis?.alertLevel || 'none';
  const questionTokens = tokenize(question);
  const tokens = tokenize([
    question,
    estado,
    alertLevel,
    ...(analysis?.reasons || [])
  ].join(' '));
  const haystack = normalizeText([
    item.title,
    item.keywords.join(' '),
    item.interpretation,
    item.possibleCauses.join(' '),
    item.suggestedActions.join(' ')
  ].join(' '));
  let score = 0;
  const hasCondition = typeof item.when === 'function';
  const conditionMatches = hasCondition ? item.when(analysis) : false;
  const statusMatches = item.statuses.includes(estado);
  const alertMatches = item.alertLevels.includes(alertLevel);
  const questionScore = questionTokens.reduce((total, token) => (
    haystack.includes(token) ? total + 1 : total
  ), 0);

  if (hasCondition && !conditionMatches) {
    return questionScore >= 2 ? questionScore : 0;
  }

  if (!statusMatches && !alertMatches && !conditionMatches) {
    return questionScore >= 2 ? questionScore : 0;
  }

  if (statusMatches) score += 8;
  if (alertMatches) score += 3;
  if (conditionMatches) score += 6;

  tokens.forEach((token) => {
    if (haystack.includes(token)) score += 1;
  });

  return score;
}

function pickUrgency(items, fallback = 'baja') {
  return items.reduce((current, item) => (
    (URGENCY_RANK[item.urgency] || 0) > (URGENCY_RANK[current] || 0)
      ? item.urgency
      : current
  ), fallback);
}

function sourceDetails(sourceIds) {
  return unique(sourceIds).map((sourceId) => SOURCE_DOCUMENTS[sourceId]).filter(Boolean);
}

function compactItem(item) {
  return {
    id: item.id,
    title: item.title,
    urgency: item.urgency,
    possibleCauses: item.possibleCauses,
    suggestedActions: item.suggestedActions,
    interpretation: item.interpretation,
    producerNote: item.producerNote,
    veterinarianNote: item.veterinarianNote,
    sources: sourceDetails(item.sourceIds)
  };
}

function buildSummary(analysis, items) {
  const indicators = analysis?.indicators || {};
  const estado = analysis?.estado || 'SIN_DATOS';
  const alertLevel = analysis?.alertLevel || 'none';
  const topItem = items[0];

  return [
    `Estado ${estado} con nivel ${alertLevel}.`,
    `Inmovilidad ${formatPercent(indicators.porcentajeInmovil)} y postura lateral ${formatPercent(indicators.porcentajeAcostado)}.`,
    topItem?.interpretation || 'No hay suficientes datos para generar una interpretacion robusta.'
  ].join(' ');
}

function getRecommendations({ question = '', analysis = {}, limit = 4 } = {}) {
  const scored = RECOMMENDATION_LIBRARY
    .map((item) => ({
      item,
      score: scoreRecommendation(item, { analysis, question })
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || (URGENCY_RANK[b.item.urgency] || 0) - (URGENCY_RANK[a.item.urgency] || 0));
  const items = scored.slice(0, limit).map(({ item }) => item);
  const fallbackItems = items.length ? items : RECOMMENDATION_LIBRARY.filter((item) => item.id === 'data-quality');
  const compactItems = fallbackItems.map(compactItem);
  const allSourceIds = fallbackItems.flatMap((item) => item.sourceIds);

  return {
    status: 'ok',
    estado: analysis?.estado || 'SIN_DATOS',
    alertLevel: analysis?.alertLevel || 'none',
    urgency: pickUrgency(fallbackItems, analysis?.alertLevel === 'critical' ? 'alta' : 'baja'),
    summary: buildSummary(analysis, fallbackItems),
    possibleCauses: unique(fallbackItems.flatMap((item) => item.possibleCauses)).slice(0, 8),
    suggestedActions: unique(fallbackItems.flatMap((item) => item.suggestedActions)).slice(0, 10),
    interpretation: fallbackItems[0]?.interpretation || '',
    producerNote: fallbackItems[0]?.producerNote || '',
    veterinarianNote: fallbackItems[0]?.veterinarianNote || '',
    items: compactItems,
    sources: sourceDetails(allSourceIds),
    disclaimer: 'Recomendaciones preventivas de apoyo; no sustituyen diagnostico veterinario.'
  };
}

function recommendationsToKnowledge(recommendations) {
  return (recommendations?.items || []).map((item) => ({
    id: item.id,
    title: item.title,
    content: [
      item.interpretation,
      `Causas posibles: ${item.possibleCauses.join(' ')}`,
      `Acciones sugeridas: ${item.suggestedActions.join(' ')}`,
      `Nota productor: ${item.producerNote}`,
      `Nota veterinaria: ${item.veterinarianNote}`
    ].join(' ')
  }));
}

module.exports = {
  SOURCE_DOCUMENTS,
  getRecommendations,
  recommendationsToKnowledge
};
