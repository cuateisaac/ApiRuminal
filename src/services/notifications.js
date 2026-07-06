const nodemailer = require('nodemailer');

const DEFAULT_SMTP_HOST = 'smtp.gmail.com';
const DEFAULT_SMTP_PORT = 465;
const DEFAULT_COOLDOWN_MINUTES = 60;

function normalizeBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;

  return fallback;
}

function readRecipients() {
  return String(
    process.env.ALERT_EMAIL_TO ||
    process.env.CORREO_DESTINATARIO ||
    process.env.NOTIFICATION_EMAIL_TO ||
    ''
  )
    .split(',')
    .map((email) => email.trim())
    .filter(Boolean);
}

function readNotificationConfig() {
  const sender = process.env.CORREO_REMITENTE || process.env.SMTP_USER || '';
  const password = process.env.CORREO_PASSWORD || process.env.SMTP_PASSWORD || '';
  const recipients = readRecipients();
  const dryRun = normalizeBoolean(process.env.NOTIFICATIONS_DRY_RUN, false);
  const enabled = normalizeBoolean(process.env.NOTIFICATIONS_ENABLED, Boolean(sender && password && recipients.length));
  const cooldownMinutes = Number(process.env.ALERT_COOLDOWN_MINUTES || DEFAULT_COOLDOWN_MINUTES);

  return {
    enabled,
    dryRun,
    sender,
    password,
    recipients,
    smtpHost: process.env.SMTP_HOST || DEFAULT_SMTP_HOST,
    smtpPort: Number(process.env.SMTP_PORT || DEFAULT_SMTP_PORT),
    smtpSecure: normalizeBoolean(process.env.SMTP_SECURE, true),
    cooldownMinutes: Number.isFinite(cooldownMinutes) && cooldownMinutes > 0
      ? cooldownMinutes
      : DEFAULT_COOLDOWN_MINUTES
  };
}

function hasAnomalyAlert(analysis) {
  return analysis?.anomalyDetection?.status === 'ok' && analysis.anomalyDetection.isAnomaly === true;
}

function hasPreventiveAlert(analysis) {
  return analysis?.estado === 'POSIBLE_POSTRACION' || hasAnomalyAlert(analysis);
}

function formatPercent(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 'N/D';
  }

  return `${number.toFixed(1)}%`;
}

function formatValue(value, suffix = '') {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 'N/D';
  }

  return `${number.toFixed(2)}${suffix}`;
}

function buildAlertSubject({ deviceId, analysis }) {
  if (analysis?.estado !== 'POSIBLE_POSTRACION' && hasAnomalyAlert(analysis)) {
    return `[APIRuminal] Anomalia detectada - ${deviceId}`;
  }

  return `[APIRuminal] Alerta ${analysis?.estado || 'SIN_DATOS'} - ${deviceId}`;
}

function buildMlPredictionLines(analysis) {
  const prediction = analysis?.mlPrediction;

  if (!prediction || prediction.status !== 'ok') {
    return [];
  }

  return [
    '',
    'Prediccion IA:',
    `- Estado: ${prediction.estado || 'N/D'}`,
    `- Confianza: ${formatPercent(Number(prediction.confidence || 0) * 100)}`,
    `- Modelo: ${prediction.modelType || 'N/D'}`
  ];
}

function buildAnomalyLines(analysis) {
  const anomaly = analysis?.anomalyDetection;

  if (!anomaly || anomaly.status !== 'ok') {
    return [];
  }

  return [
    '',
    'Deteccion de anomalias:',
    `- Estado: ${anomaly.estado || 'N/D'}`,
    `- Nivel: ${anomaly.severity || 'N/D'}`,
    `- Score: ${formatValue(anomaly.anomalyScore)}`,
    hasAnomalyAlert(analysis)
      ? '- Accion: revisar comportamiento y etiquetar esta ventana.'
      : '- Accion: sin anomalia activa.'
  ];
}

function buildAlertText({ deviceId, analysis, recommendations, latestRecord }) {
  const indicators = analysis?.indicators || {};
  const reasons = analysis?.reasons?.length
    ? analysis.reasons.map((reason) => `- ${reason}`).join('\n')
    : '- Sin razones adicionales reportadas.';
  const actions = recommendations?.suggestedActions?.length
    ? recommendations.suggestedActions.slice(0, 5).map((action) => `- ${action}`).join('\n')
    : '- Ubicar al animal y confirmar su estado visualmente.';

  return [
    'APIRuminal detecto una alerta preventiva.',
    '',
    `Dispositivo: ${deviceId}`,
    `Estado: ${analysis?.estado || 'SIN_DATOS'}`,
    `Nivel: ${analysis?.alertLevel || 'none'}`,
    `Registros analizados: ${analysis?.total ?? 'N/D'}`,
    '',
    'Indicadores:',
    `- Inmovilidad: ${formatPercent(indicators.porcentajeInmovil)}`,
    `- Postura lateral: ${formatPercent(indicators.porcentajeAcostado)}`,
    `- Temperatura alta: ${formatPercent(indicators.porcentajeFiebre)}`,
    `- Temperatura baja: ${formatPercent(indicators.porcentajeHipotermia)}`,
    '',
    'Ultima lectura:',
    `- Temperatura: ${formatValue(latestRecord?.temperature, ' C')}`,
    `- Magnitud: ${formatValue(latestRecord?.magnitud ?? latestRecord?.magnitude)}`,
    `- Pitch/Roll: ${formatValue(latestRecord?.pitch, ' deg')} / ${formatValue(latestRecord?.roll, ' deg')}`,
    ...buildMlPredictionLines(analysis),
    ...buildAnomalyLines(analysis),
    '',
    'Razones del sistema:',
    reasons,
    '',
    'Acciones sugeridas:',
    actions,
    '',
    'Esta alerta es preventiva y no sustituye diagnostico veterinario.'
  ].join('\n');
}

function createTransport(config) {
  return nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    auth: {
      user: config.sender,
      pass: config.password
    }
  });
}

function readDate(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value.toDate === 'function') return value.toDate();

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isCoolingDown(lastSentAt, cooldownMinutes, now = new Date()) {
  const lastDate = readDate(lastSentAt);

  if (!lastDate) {
    return false;
  }

  return now.getTime() - lastDate.getTime() < cooldownMinutes * 60 * 1000;
}

function notificationStateRef(db, deviceId) {
  return db
    .collection('livestock')
    .doc(deviceId)
    .collection('notificationState')
    .doc('postration-email');
}

async function getLastNotificationState(db, deviceId) {
  if (!db) {
    return null;
  }

  const snapshot = await notificationStateRef(db, deviceId).get();

  return snapshot.exists ? snapshot.data() : null;
}

async function saveNotificationState({ db, FieldValue, deviceId, analysis, dryRun, messageId }) {
  if (!db || dryRun) {
    return;
  }

  await notificationStateRef(db, deviceId).set({
    deviceId,
    estado: analysis?.estado || null,
    alertLevel: analysis?.alertLevel || null,
    lastSentAt: FieldValue?.serverTimestamp ? FieldValue.serverTimestamp() : new Date().toISOString(),
    lastMessageId: messageId || null
  }, { merge: true });
}

async function sendAlertEmail({ config, deviceId, analysis, recommendations, latestRecord }) {
  const subject = buildAlertSubject({ deviceId, analysis });
  const text = buildAlertText({ deviceId, analysis, recommendations, latestRecord });

  if (config.dryRun) {
    return {
      dryRun: true,
      subject,
      text
    };
  }

  const transporter = createTransport(config);
  const result = await transporter.sendMail({
    from: config.sender,
    to: config.recipients.join(','),
    subject,
    text
  });

  return {
    dryRun: false,
    subject,
    messageId: result.messageId || null,
    accepted: result.accepted || []
  };
}

async function evaluateAlertNotification({
  db,
  FieldValue,
  deviceId,
  analysis,
  recommendations,
  latestRecord,
  force = false,
  dryRun = undefined
}) {
  const baseConfig = readNotificationConfig();
  const config = {
    ...baseConfig,
    dryRun: dryRun === undefined ? baseConfig.dryRun : Boolean(dryRun)
  };

  if (!hasPreventiveAlert(analysis)) {
    return {
      status: 'skipped',
      reason: 'no_preventive_alert',
      estado: analysis?.estado || 'SIN_DATOS'
    };
  }

  if (!config.enabled && !config.dryRun) {
    return {
      status: 'skipped',
      reason: 'notifications_disabled',
      requiredEnv: ['NOTIFICATIONS_ENABLED=true', 'CORREO_REMITENTE', 'CORREO_PASSWORD', 'ALERT_EMAIL_TO']
    };
  }

  if ((!config.sender || !config.password || !config.recipients.length) && !config.dryRun) {
    return {
      status: 'skipped',
      reason: 'email_not_configured',
      requiredEnv: ['CORREO_REMITENTE', 'CORREO_PASSWORD', 'ALERT_EMAIL_TO']
    };
  }

  if (!force) {
    const state = await getLastNotificationState(db, deviceId);

    if (isCoolingDown(state?.lastSentAt, config.cooldownMinutes)) {
      return {
        status: 'skipped',
        reason: 'cooldown_active',
        cooldownMinutes: config.cooldownMinutes,
        lastSentAt: readDate(state.lastSentAt)?.toISOString() || null
      };
    }
  }

  const result = await sendAlertEmail({
    config,
    deviceId,
    analysis,
    recommendations,
    latestRecord
  });

  await saveNotificationState({
    db,
    FieldValue,
    deviceId,
    analysis,
    dryRun: config.dryRun,
    messageId: result.messageId
  });

  return {
    status: config.dryRun ? 'dry_run' : 'sent',
    provider: 'smtp',
    recipients: config.dryRun ? config.recipients : result.accepted,
    subject: result.subject,
    messageId: result.messageId || null,
    cooldownMinutes: config.cooldownMinutes
  };
}

module.exports = {
  buildAlertText,
  evaluateAlertNotification,
  hasAnomalyAlert,
  hasPreventiveAlert,
  isCoolingDown,
  readNotificationConfig
};
