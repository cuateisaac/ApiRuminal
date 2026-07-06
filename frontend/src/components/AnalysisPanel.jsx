import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCircleCheck,
  faClipboardCheck,
  faClockRotateLeft,
  faGaugeHigh,
  faMagnifyingGlassChart,
  faTemperatureHalf,
  faTriangleExclamation
} from '@fortawesome/free-solid-svg-icons';
import { severityFromAlert } from '../lib/telemetry';
import { MetricCard } from './MetricCard.jsx';
import { StatusPill } from './StatusPill.jsx';

function PercentBar({ label, value, tone = 'normal' }) {
  const width = Math.max(0, Math.min(100, Number(value) || 0));

  return (
    <div className="percent-row">
      <div>
        <span>{label}</span>
        <strong>{width.toFixed(1)}%</strong>
      </div>
      <div className="percent-track">
        <span className={`percent-fill tone-${tone}`} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

function toneFromUrgency(urgency) {
  if (urgency === 'alta') return 'critical';
  if (urgency === 'media') return 'warning';
  if (urgency === 'baja') return 'normal';
  return 'muted';
}

function RecommendationList({ title, items, limit = 4 }) {
  const visibleItems = Array.isArray(items) ? items.slice(0, limit) : [];

  return (
    <div className="recommendation-block">
      <span>{title}</span>
      {visibleItems.length ? (
        <ul>
          {visibleItems.map((item) => <li key={item}>{item}</li>)}
        </ul>
      ) : (
        <p>Sin datos suficientes.</p>
      )}
    </div>
  );
}

function MlPredictionBlock({ prediction }) {
  if (!prediction) {
    return null;
  }

  if (prediction.status !== 'ok') {
    return (
      <div className="ml-prediction-block">
        <span>Prediccion IA</span>
        <strong>Modelo no disponible</strong>
        <p>{prediction.status || 'Sin estado'}</p>
      </div>
    );
  }

  return (
    <div className="ml-prediction-block">
      <span>Prediccion IA</span>
      <strong>{prediction.estado}</strong>
      <p>
        {prediction.modelType} · confianza {((prediction.confidence || 0) * 100).toFixed(1)}%
      </p>
    </div>
  );
}

function AnomalyBlock({ anomaly }) {
  if (!anomaly) {
    return null;
  }

  if (anomaly.status !== 'ok') {
    return (
      <div className="anomaly-block tone-muted">
        <div>
          <span>Deteccion de anomalias</span>
          <strong>No disponible</strong>
        </div>
        <p>{anomaly.status || 'Sin estado'}</p>
      </div>
    );
  }

  return (
    <div className={`anomaly-block tone-${anomaly.isAnomaly ? 'warning' : 'normal'}`}>
      <div>
        <span>Deteccion de anomalias</span>
        <strong>{anomaly.isAnomaly ? 'ANOMALIA_DETECTADA' : 'SIN_ANOMALIA'}</strong>
      </div>
      <p>
        Nivel {anomaly.severity || 'normal'} / score {(anomaly.anomalyScore || 0).toFixed(3)}
      </p>
      {anomaly.isAnomaly ? (
        <small>Revisar comportamiento y etiquetar esta ventana para futuros entrenamientos.</small>
      ) : (
        <small>La ventana coincide con patrones conocidos.</small>
      )}
    </div>
  );
}

export function AnalysisPanel({ analysis }) {
  const indicators = analysis?.indicators || {};
  const severity = severityFromAlert(analysis?.alertLevel);
  const recommendations = analysis?.recommendations;
  const sources = recommendations?.sources || [];

  return (
    <section className="analysis-grid">
      <article className={`risk-card tone-${severity}`}>
        <div className="risk-header">
          <div>
            <span>Estado analitico</span>
            <strong>{analysis?.estado || 'SIN_DATOS'}</strong>
          </div>
          <FontAwesomeIcon icon={severity === 'critical' ? faTriangleExclamation : faCircleCheck} />
        </div>
        <StatusPill tone={severity}>{analysis?.alertLevel || 'none'}</StatusPill>
        <div className="risk-reasons">
          {analysis?.reasons?.length ? (
            analysis.reasons.map((reason) => <p key={reason}>{reason}</p>)
          ) : (
            <p>No hay razones de alerta para la ventana seleccionada.</p>
          )}
        </div>
        <MlPredictionBlock prediction={analysis?.mlPrediction} />
        <AnomalyBlock anomaly={analysis?.anomalyDetection} />
      </article>

      <div className="metric-grid compact">
        <MetricCard
          label="Registros analizados"
          value={analysis?.total ?? 0}
          helper="Ventana activa"
          icon={faGaugeHigh}
        />
        <MetricCard
          label="Con temperatura"
          value={indicators.registrosConTemperatura ?? 0}
          helper="Lecturas utiles"
          icon={faTemperatureHalf}
        />
        <MetricCard
          label="Persistencia"
          value={`${(indicators.porcentajeInmovil ?? 0).toFixed(1)}%`}
          helper="Baja actividad"
          tone={indicators.porcentajeInmovil > 50 ? 'warning' : 'default'}
          icon={faClockRotateLeft}
        />
        <MetricCard
          label="Anomalias"
          value={analysis?.anomalyDetection?.isAnomaly ? 'Detectada' : 'Sin anomalia'}
          helper={analysis?.anomalyDetection?.severity || 'Isolation Forest'}
          tone={analysis?.anomalyDetection?.isAnomaly ? 'warning' : 'default'}
          icon={faMagnifyingGlassChart}
        />
      </div>

      <article className="percent-card">
        <div className="section-heading">
          <div>
            <span>Indicadores de riesgo</span>
            <strong>Composicion de la ventana</strong>
          </div>
        </div>
        <PercentBar label="Inmovilidad" value={indicators.porcentajeInmovil} tone="warning" />
        <PercentBar label="Postura lateral" value={indicators.porcentajeAcostado} tone="critical" />
        <PercentBar label="Temperatura alta" value={indicators.porcentajeFiebre} tone="warning" />
        <PercentBar label="Temperatura baja" value={indicators.porcentajeHipotermia} tone="critical" />
      </article>

      <article className="recommendations-card">
        <div className="section-heading">
          <div>
            <span>Recomendaciones</span>
            <strong>Acciones preventivas</strong>
          </div>
          <FontAwesomeIcon icon={faClipboardCheck} />
        </div>

        <div className="recommendation-summary">
          <StatusPill tone={toneFromUrgency(recommendations?.urgency)}>
            {recommendations?.urgency || 'sin datos'}
          </StatusPill>
          <p>{recommendations?.summary || 'No hay recomendaciones disponibles para esta ventana.'}</p>
        </div>

        <div className="recommendation-grid">
          <RecommendationList title="Que puede significar" items={recommendations?.possibleCauses} />
          <RecommendationList title="Que hacer ahora" items={recommendations?.suggestedActions} />
        </div>

        <div className="recommendation-notes">
          <p><strong>Productor:</strong> {recommendations?.producerNote || 'Confirmar el estado del animal en campo.'}</p>
          <p><strong>Veterinario:</strong> {recommendations?.veterinarianNote || 'Usar como apoyo preventivo, no como diagnostico final.'}</p>
        </div>

        {sources.length ? (
          <div className="recommendation-sources">
            <span>Fuentes internas</span>
            <p>{sources.map((source) => source.title).join(' / ')}</p>
          </div>
        ) : null}
      </article>
    </section>
  );
}
