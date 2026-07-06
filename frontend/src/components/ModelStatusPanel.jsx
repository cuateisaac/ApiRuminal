import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBrain,
  faChartLine,
  faDatabase,
  faFileCircleCheck,
  faMagnifyingGlassChart,
  faPlayCircle
} from '@fortawesome/free-solid-svg-icons';
import { StatusPill } from './StatusPill.jsx';

function percent(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `${(number * 100).toFixed(1)}%` : 'N/D';
}

function labelSummary(labels = {}) {
  const entries = Object.entries(labels);

  if (!entries.length) {
    return 'Sin etiquetas';
  }

  return entries.map(([label, count]) => `${label}: ${count}`).join(' / ');
}

function statusTone(value) {
  return value ? 'normal' : 'warning';
}

function modelState(status, model, features) {
  if (status?.modelReady) {
    return {
      tone: 'normal',
      label: 'IA activa',
      title: 'El modelo ya esta integrado al analisis',
      detail: 'Cada ventana de datos puede recibir una prediccion automatica junto con las reglas preventivas.'
    };
  }

  if (features.exists && features.csvExists) {
    return {
      tone: 'warning',
      label: 'Entrenamiento pendiente',
      title: 'Los datos ya estan preparados',
      detail: 'Falta entrenar el modelo para que el API pueda entregar predicciones supervisadas.'
    };
  }

  return {
    tone: 'muted',
    label: 'En preparacion',
    title: 'Aun faltan datos entrenables',
    detail: 'El sistema necesita ventanas etiquetadas y features antes de activar la prediccion supervisada.'
  };
}

export function ModelStatusPanel({ status }) {
  const dataset = status?.dataset || {};
  const features = dataset.features || {};
  const validation = dataset.validation || {};
  const labelsFile = dataset.labelsFile || {};
  const model = status?.model || {};
  const anomalyModel = status?.anomalyModel || {};
  const metrics = status?.metrics || {};
  const state = modelState(status, model, features);

  return (
    <article className="model-card">
      <div className="section-heading">
        <div>
          <span>IA supervisada</span>
          <strong>Estado operativo</strong>
        </div>
        <FontAwesomeIcon icon={faBrain} />
      </div>

      <div className={`model-operational-summary tone-${state.tone}`}>
        <FontAwesomeIcon icon={faChartLine} />
        <div>
          <StatusPill tone={state.tone}>{state.label}</StatusPill>
          <strong>{state.title}</strong>
          <p>{state.detail}</p>
        </div>
      </div>

      <div className="model-status-grid">
        <div className="model-status-item">
          <FontAwesomeIcon icon={faDatabase} />
          <span>Dataset</span>
          <StatusPill tone={statusTone(labelsFile.exists)}>
            {labelsFile.exists ? 'Listo' : 'Pendiente'}
          </StatusPill>
          <strong>{labelsFile.trainingReadySegments || 0} segmentos</strong>
          <small>{labelSummary(labelsFile.labels)}</small>
        </div>

        <div className="model-status-item">
          <FontAwesomeIcon icon={faFileCircleCheck} />
          <span>Features</span>
          <StatusPill tone={statusTone(features.exists && features.csvExists)}>
            {features.exists && features.csvExists ? 'Listas' : 'Pendientes'}
          </StatusPill>
          <strong>{features.totalFeatureRows || 0} ventanas</strong>
          <small>{labelSummary(features.labels)}</small>
        </div>

        <div className="model-status-item">
          <FontAwesomeIcon icon={faPlayCircle} />
          <span>Modelo</span>
          <StatusPill tone={model.exists ? 'normal' : 'muted'}>
            {model.exists ? 'Entrenado' : 'Sin entrenar'}
          </StatusPill>
          <strong>{model.modelType || 'Pendiente'}</strong>
          <small>{model.modelVersion || metrics.splitMode || 'Esperando ejecucion manual'}</small>
        </div>

        <div className="model-status-item">
          <FontAwesomeIcon icon={faMagnifyingGlassChart} />
          <span>Anomalias</span>
          <StatusPill tone={anomalyModel.exists ? 'normal' : 'muted'}>
            {anomalyModel.exists ? 'Activas' : 'Sin entrenar'}
          </StatusPill>
          <strong>{anomalyModel.modelType || 'Isolation Forest'}</strong>
          <small>{anomalyModel.modelVersion || 'Deteccion de comportamiento atipico'}</small>
        </div>
      </div>

      <div className="model-metrics-row">
        <div>
          <span>Validacion</span>
          <strong>{validation.exists ? `${validation.passedGroups}/${validation.totalGroups}` : 'N/D'}</strong>
        </div>
        <div>
          <span>Exactitud</span>
          <strong>{percent(validation.accuracy)}</strong>
        </div>
        <div>
          <span>Uso actual</span>
          <strong>{model.exists ? 'Prediccion y anomalias disponibles' : 'Solo reglas preventivas'}</strong>
        </div>
      </div>
    </article>
  );
}
