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

  return entries.map(([label, count]) => `${friendlyLabel(label)}: ${count}`).join(' / ');
}

function friendlyLabel(value) {
  const labels = {
    NORMAL: 'Normal',
    INACTIVA: 'Baja actividad',
    POSIBLE_POSTRACION: 'Riesgo de postracion',
    TEMPERATURA_ALTA: 'Temperatura alta',
    TEMPERATURA_BAJA: 'Temperatura baja',
    POSTURA_ANOMALA: 'Postura anormal',
    ANOMALIA_ATIPICA: 'Comportamiento atipico'
  };

  return labels[value] || value || 'Sin etiqueta';
}

function statusTone(value) {
  return value ? 'normal' : 'warning';
}

function modelState(status, model, features) {
  if (status?.modelReady) {
    return {
      tone: 'normal',
      label: 'IA activa',
      title: 'Monitoreo inteligente activo',
      detail: 'Las ventanas de datos se clasifican automaticamente y se revisan contra comportamientos atipicos.'
    };
  }

  if (features.exists && features.csvExists) {
    return {
      tone: 'warning',
      label: 'Datos listos',
      title: 'Los datos ya estan preparados',
      detail: 'El entrenamiento actualiza la clasificacion usada por el monitoreo.'
    };
  }

  return {
    tone: 'muted',
      label: 'Sin dataset',
      title: 'Sin ventanas entrenables',
      detail: 'Agrega etiquetas desde el control IA para preparar nuevas ventanas de aprendizaje.'
  };
}

export function ModelStatusPanel({ status }) {
  const dataset = status?.dataset || {};
  const features = dataset.features || {};
  const validation = dataset.validation || {};
  const labelsFile = dataset.labelsFile || {};
  const model = status?.model || {};
  const anomalyModel = status?.anomalyModel || {};
  const state = modelState(status, model, features);

  return (
    <article className="model-card">
      <div className="section-heading">
        <div>
          <span>Monitoreo IA</span>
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
          <span>Base de aprendizaje</span>
          <StatusPill tone={statusTone(labelsFile.exists)}>
            {labelsFile.exists ? 'Listo' : 'Sin archivo'}
          </StatusPill>
          <strong>{labelsFile.trainingReadySegments || 0} segmentos</strong>
          <small>{labelSummary(labelsFile.labels)}</small>
        </div>

        <div className="model-status-item">
          <FontAwesomeIcon icon={faFileCircleCheck} />
          <span>Ventanas listas</span>
          <StatusPill tone={statusTone(features.exists && features.csvExists)}>
            {features.exists && features.csvExists ? 'Listas' : 'Sin archivo'}
          </StatusPill>
          <strong>{features.totalFeatureRows || 0} ventanas</strong>
          <small>{labelSummary(features.labels)}</small>
        </div>

        <div className="model-status-item">
          <FontAwesomeIcon icon={faPlayCircle} />
          <span>Clasificacion</span>
          <StatusPill tone={model.exists ? 'normal' : 'muted'}>
            {model.exists ? 'Entrenado' : 'Sin entrenar'}
          </StatusPill>
          <strong>{model.exists ? 'Activa' : 'Sin entrenar'}</strong>
          <small>{model.updatedAt ? `Actualizado ${new Date(model.updatedAt).toLocaleString()}` : 'Sin ejecucion registrada'}</small>
        </div>

        <div className="model-status-item">
          <FontAwesomeIcon icon={faMagnifyingGlassChart} />
          <span>Datos atipicos</span>
          <StatusPill tone={anomalyModel.exists ? 'normal' : 'muted'}>
            {anomalyModel.exists ? 'Activas' : 'Sin entrenar'}
          </StatusPill>
          <strong>{anomalyModel.exists ? 'Activo' : 'Sin entrenar'}</strong>
          <small>{anomalyModel.exists ? 'Revisa ventanas fuera del patron conocido' : 'Deteccion de comportamiento atipico'}</small>
        </div>
      </div>

      <div className="model-metrics-row">
        <div>
          <span>Revision</span>
          <strong>{validation.exists ? `${validation.passedGroups}/${validation.totalGroups}` : 'N/D'}</strong>
        </div>
        <div>
          <span>Aciertos</span>
          <strong>{percent(validation.accuracy)}</strong>
        </div>
        <div>
          <span>Uso actual</span>
          <strong>{model.exists ? 'Clasificacion y anomalias disponibles' : 'Solo reglas preventivas'}</strong>
        </div>
      </div>
    </article>
  );
}
