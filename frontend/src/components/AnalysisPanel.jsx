import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCircleCheck,
  faClipboardCheck,
  faMagnifyingGlassChart,
  faTemperatureHalf,
  faTriangleExclamation
} from '@fortawesome/free-solid-svg-icons';
import { severityFromAlert } from '../lib/telemetry';
import { FinalAssessmentCard } from './FinalAssessmentCard.jsx';

function fallbackAssessment(analysis) {
  const indicators = analysis?.indicators || {};
  const hasAnomaly = analysis?.anomalyDetection?.status === 'ok' && analysis.anomalyDetection.isAnomaly;
  const posture = Number(indicators.porcentajeAcostado || 0);
  const immobility = Number(indicators.porcentajeInmovil || 0);
  const fever = Number(indicators.porcentajeFiebre || 0);
  const hypothermia = Number(indicators.porcentajeHipotermia || 0);

  if (analysis?.estado === 'POSIBLE_POSTRACION') {
    return {
      estado: 'POSIBLE_POSTRACION',
      label: 'Revisar de inmediato',
      alertLevel: 'critical',
      priority: 'alta',
      confidence: 0.8
    };
  }

  if (hasAnomaly || posture >= 80 || fever >= 30 || hypothermia >= 30) {
    return {
      estado: 'REVISION_REQUERIDA',
      label: 'Requiere revision',
      alertLevel: 'warning',
      priority: 'alta',
      confidence: 0.68
    };
  }

  if (analysis?.estado === 'INACTIVA' || immobility >= 50) {
    return {
      estado: 'INACTIVA',
      label: 'Baja actividad',
      alertLevel: 'warning',
      priority: 'media',
      confidence: 0.66
    };
  }

  return {
    estado: 'NORMAL',
    label: 'Sin alerta prioritaria',
    alertLevel: 'normal',
    priority: 'baja',
    confidence: 0.7
  };
}

function readAssessment(analysis) {
  return analysis?.finalAssessment || fallbackAssessment(analysis);
}

function buildReasons(analysis, assessment) {
  const indicators = analysis?.indicators || {};
  const anomaly = analysis?.anomalyDetection;
  const prediction = analysis?.mlPrediction;
  const posture = Number(indicators.porcentajeAcostado || 0);
  const immobility = Number(indicators.porcentajeInmovil || 0);
  const fever = Number(indicators.porcentajeFiebre || 0);
  const hypothermia = Number(indicators.porcentajeHipotermia || 0);
  const reasons = [];

  if (posture >= 80) {
    reasons.push('La postura lateral aparece durante casi toda la ventana analizada.');
  } else if (posture >= 50) {
    reasons.push('La postura lateral aparece con frecuencia y conviene confirmarla visualmente.');
  }

  if (immobility >= 50) {
    reasons.push('La actividad se mantiene baja durante una parte importante de la ventana.');
  }

  if (anomaly?.status === 'ok' && anomaly.isAnomaly) {
    reasons.push('El comportamiento no coincide con el patron habitual registrado.');
  }

  if (prediction?.status === 'ok' && prediction.estado === 'POSIBLE_POSTRACION') {
    reasons.push('La evaluacion automatica detecta senales compatibles con riesgo de postracion.');
  }

  if (fever >= 30) {
    reasons.push('La temperatura aparece alta en varias lecturas.');
  } else if (fever > 0) {
    reasons.push('Hay algunas lecturas con temperatura elevada.');
  }

  if (hypothermia >= 30) {
    reasons.push('La temperatura aparece baja en varias lecturas.');
  }

  if (!reasons.length && assessment.estado === 'NORMAL') {
    reasons.push('No se detectan senales prioritarias en la ventana actual.');
  }

  if (!reasons.length) {
    reasons.push('La combinacion de senales recomienda una revision preventiva.');
  }

  return [...new Set(reasons)].slice(0, 3);
}

function buildChecklist(analysis, assessment) {
  const indicators = analysis?.indicators || {};
  const posture = Number(indicators.porcentajeAcostado || 0);
  const immobility = Number(indicators.porcentajeInmovil || 0);
  const fever = Number(indicators.porcentajeFiebre || 0);
  const hypothermia = Number(indicators.porcentajeHipotermia || 0);
  const anomaly = analysis?.anomalyDetection;
  const items = [];

  if (posture >= 50) {
    items.push('Confirmar si la vaca esta acostada de lado o si el sensor se movio.');
  }

  if (assessment.estado === 'POSIBLE_POSTRACION' || analysis?.mlPrediction?.estado === 'POSIBLE_POSTRACION') {
    items.push('Verificar si puede levantarse, caminar y responder normalmente.');
  }

  if (immobility >= 50) {
    items.push('Observar apetito, rumia, desplazamiento y si permanece con el grupo.');
  }

  if (fever > 0 || hypothermia > 0) {
    items.push('Confirmar temperatura con un instrumento externo.');
  }

  if (anomaly?.status === 'ok' && anomaly.isAnomaly) {
    items.push('Registrar lo observado para que esta ventana pueda etiquetarse despues.');
  }

  items.push('Revisar colocacion y transmision del sensor.');

  if (assessment.estado === 'NORMAL') {
    items.unshift('Mantener observacion rutinaria del animal.');
  }

  return [...new Set(items)].slice(0, 4);
}

function buildSignals(analysis) {
  const indicators = analysis?.indicators || {};
  const posture = Number(indicators.porcentajeAcostado || 0);
  const immobility = Number(indicators.porcentajeInmovil || 0);
  const fever = Number(indicators.porcentajeFiebre || 0);
  const hypothermia = Number(indicators.porcentajeHipotermia || 0);
  const anomaly = analysis?.anomalyDetection?.status === 'ok' && analysis.anomalyDetection.isAnomaly;

  return [
    {
      label: 'Postura lateral',
      value: posture >= 80 ? 'Alta' : posture >= 50 ? 'Media' : 'Normal',
      detail: `${posture.toFixed(0)}%`,
      tone: posture >= 50 ? 'warning' : 'normal'
    },
    {
      label: 'Movimiento',
      value: immobility >= 50 ? 'Bajo' : 'Normal',
      detail: `${immobility.toFixed(0)}% bajo`,
      tone: immobility >= 50 ? 'warning' : 'normal'
    },
    {
      label: 'Temperatura',
      value: fever >= 30 ? 'Alta' : hypothermia >= 30 ? 'Baja' : fever > 0 || hypothermia > 0 ? 'Revisar' : 'Normal',
      detail: fever > 0 ? `${fever.toFixed(0)}% alta` : hypothermia > 0 ? `${hypothermia.toFixed(0)}% baja` : 'Estable',
      tone: fever > 0 || hypothermia > 0 ? 'warning' : 'normal'
    },
    {
      label: 'Comportamiento',
      value: anomaly ? 'Fuera de lo normal' : 'Habitual',
      detail: anomaly ? 'Revisar' : 'Estable',
      tone: anomaly ? 'warning' : 'normal'
    }
  ];
}

function SignalCard({ signal }) {
  return (
    <div className={`signal-card tone-${signal.tone}`}>
      <span>{signal.label}</span>
      <strong>{signal.value}</strong>
      <small>{signal.detail}</small>
    </div>
  );
}

export function AnalysisPanel({ analysis }) {
  const assessment = readAssessment(analysis);
  const severity = severityFromAlert(assessment?.alertLevel);
  const reasons = buildReasons(analysis, assessment);
  const checklist = buildChecklist(analysis, assessment);
  const signals = buildSignals(analysis);

  return (
    <section className="analysis-grid final-user-analysis">
      <FinalAssessmentCard assessment={assessment} />

      <article className={`analysis-human-card tone-${severity}`}>
        <div className="section-heading">
          <div>
            <span>Diagnostico preventivo</span>
            <strong>Motivo principal</strong>
          </div>
          <FontAwesomeIcon icon={severity === 'critical' ? faTriangleExclamation : faCircleCheck} />
        </div>
        <div className="plain-reason-list">
          {reasons.map((reason) => <p key={reason}>{reason}</p>)}
        </div>
      </article>

      <article className="field-check-card">
        <div className="section-heading">
          <div>
            <span>Revision en campo</span>
            <strong>Acciones sugeridas</strong>
          </div>
          <FontAwesomeIcon icon={faClipboardCheck} />
        </div>
        <ul className="field-check-list">
          {checklist.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </article>

      <article className="signal-summary-panel">
        <div className="section-heading">
          <div>
            <span>Senales detectadas</span>
            <strong>Resumen de la ventana</strong>
          </div>
          <FontAwesomeIcon icon={faMagnifyingGlassChart} />
        </div>

        <div className="signal-card-grid">
          {signals.map((signal) => <SignalCard key={signal.label} signal={signal} />)}
        </div>

        <div className="signal-footnote">
          <FontAwesomeIcon icon={faTemperatureHalf} />
          <span>{analysis?.total ?? 0} lecturas analizadas en la ventana seleccionada.</span>
        </div>
      </article>
    </section>
  );
}
