import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBell, faPaperPlane, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { useMemo, useState } from 'react';
import { closeLoadingAlert, showErrorAlert, showLoadingAlert, showSuccessAlert } from '../lib/alerts';
import { StatusPill } from './StatusPill.jsx';

function toneFromNotification(status, estado) {
  if (status === 'sent' || status === 'dry_run') return 'normal';
  if (status === 'skipped' && estado === 'POSIBLE_POSTRACION') return 'warning';
  if (estado === 'POSIBLE_POSTRACION') return 'critical';
  return 'muted';
}

function hasAnomaly(analysis) {
  return analysis?.anomalyDetection?.status === 'ok' && analysis.anomalyDetection.isAnomaly === true;
}

function describeNotification(notification) {
  if (!notification) return 'Sin prueba ejecutada';
  if (notification.status === 'dry_run') return 'Simulacion generada';
  if (notification.status === 'sent') return 'Correo enviado';
  if (notification.reason === 'cooldown_active') return 'Cooldown activo';
  if (notification.reason === 'not_critical_postration' || notification.reason === 'no_preventive_alert') return 'Sin alerta preventiva';
  if (notification.reason === 'notifications_disabled') return 'Notificaciones desactivadas';
  if (notification.reason === 'email_not_configured') return 'Correo no configurado';
  return notification.status || 'Sin estado';
}

export function AlertPanel({ api, deviceId, analysis, historyLimit }) {
  const [dryRun, setDryRun] = useState(true);
  const [force, setForce] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const notification = result?.notification || null;
  const tone = useMemo(
    () => toneFromNotification(notification?.status, analysis?.estado),
    [notification, analysis]
  );
  const anomalyReady = hasAnomaly(analysis);
  const alertReady = analysis?.estado === 'POSIBLE_POSTRACION' || anomalyReady;
  const alertLabel = anomalyReady && analysis?.estado !== 'POSIBLE_POSTRACION'
    ? 'ANOMALIA_DETECTADA'
    : analysis?.estado || 'SIN_DATOS';

  async function testAlert() {
    if (!deviceId) return;

    setLoading(true);
    setError('');
    showLoadingAlert('Probando alerta', 'Evaluando estado y preparando notificacion...');

    try {
      const payload = await api.testAlert(deviceId, {
        dryRun,
        force,
        limit: historyLimit
      });

      setResult(payload);
      closeLoadingAlert();
      showSuccessAlert('Prueba terminada', describeNotification(payload.notification));
    } catch (requestError) {
      const message = requestError.message || 'No se pudo probar la alerta';
      setError(message);
      closeLoadingAlert();
      showErrorAlert('Error en alerta', message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <article className={`alert-card tone-${alertReady ? 'critical' : 'normal'}`}>
      <div className="section-heading">
        <div>
          <span>Alertas</span>
          <strong>Notificacion preventiva</strong>
        </div>
        <FontAwesomeIcon icon={alertReady ? faTriangleExclamation : faBell} />
      </div>

      <div className="alert-status-row">
        <StatusPill tone={alertReady ? 'critical' : 'normal'}>
          {alertLabel}
        </StatusPill>
        {anomalyReady ? <StatusPill tone="warning">Requiere etiquetado</StatusPill> : null}
        <StatusPill tone={tone}>{describeNotification(notification)}</StatusPill>
      </div>

      <div className="alert-controls">
        <label className="inline-check">
          <input checked={dryRun} onChange={(event) => setDryRun(event.target.checked)} type="checkbox" />
          <span>Simulacion</span>
        </label>
        <label className="inline-check">
          <input checked={force} onChange={(event) => setForce(event.target.checked)} type="checkbox" />
          <span>Forzar prueba</span>
        </label>
      </div>

      {notification?.subject ? (
        <div className="alert-result">
          <span>Asunto</span>
          <strong>{notification.subject}</strong>
        </div>
      ) : (
        <div className="alert-result">
          <span>Estado</span>
          <strong>{alertReady ? 'Lista para notificar' : 'Sin alerta preventiva activa'}</strong>
        </div>
      )}

      {error ? <div className="assistant-error">{error}</div> : null}

      <button className="primary-button" disabled={loading || !deviceId} onClick={testAlert} type="button">
        <FontAwesomeIcon icon={faPaperPlane} />
        {loading ? 'Probando' : 'Probar alerta'}
      </button>
    </article>
  );
}
