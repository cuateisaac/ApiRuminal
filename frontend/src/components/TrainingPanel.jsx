import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faClock,
  faDatabase,
  faLayerGroup,
  faRotate,
  faWandMagicSparkles
} from '@fortawesome/free-solid-svg-icons';
import { StatusPill } from './StatusPill.jsx';

function formatDuration(ms) {
  const number = Number(ms);

  if (!Number.isFinite(number)) {
    return 'N/D';
  }

  if (number < 1000) {
    return `${number} ms`;
  }

  return `${(number / 1000).toFixed(1)} s`;
}

function countCompletedSteps(run) {
  return Array.isArray(run?.steps)
    ? run.steps.filter((step) => step.exitCode === 0).length
    : 0;
}

export function TrainingPanel({ status, lastRun, training, onTrain }) {
  const model = status?.model || {};
  const features = status?.dataset?.features || {};
  const labels = status?.dataset?.labelsFile || {};

  return (
    <article className="training-card">
      <div className="section-heading">
        <div>
          <span>Entrenamiento IA</span>
          <strong>Actualizar modelo con la base de datos</strong>
        </div>
        <FontAwesomeIcon icon={faWandMagicSparkles} />
      </div>

      <div className="training-action-row">
        <div>
          <StatusPill tone={training ? 'warning' : 'normal'}>
            {training ? 'Entrenando' : 'Disponible'}
          </StatusPill>
          <p>
            Al iniciar, el sistema consulta Firestore, reconstruye las ventanas de entrenamiento y actualiza el modelo usado por el API.
          </p>
        </div>
        <button className="primary-button" disabled={training} onClick={onTrain} type="button">
          <FontAwesomeIcon className={training ? 'spin' : ''} icon={faRotate} />
          {training ? 'Entrenando' : 'Entrenar modelo'}
        </button>
      </div>

      <div className="training-summary-grid">
        <div>
          <FontAwesomeIcon icon={faDatabase} />
          <span>Base actual</span>
          <strong>{labels.totalInputRecords || 0} registros</strong>
          <small>{labels.trainingReadySegments || 0} segmentos entrenables</small>
        </div>
        <div>
          <FontAwesomeIcon icon={faLayerGroup} />
          <span>Ventanas</span>
          <strong>{features.totalFeatureRows || 0}</strong>
          <small>Features listas para IA</small>
        </div>
        <div>
          <FontAwesomeIcon icon={faClock} />
          <span>Ultimo entrenamiento</span>
          <strong>{lastRun ? formatDuration(lastRun.durationMs) : 'Sin ejecutar'}</strong>
          <small>{model.modelVersion || 'Modelo pendiente'}</small>
        </div>
      </div>

      {lastRun ? (
        <div className="training-result">
          <span>Resultado</span>
          <strong>{countCompletedSteps(lastRun)}/{lastRun.steps?.length || 0} pasos completados</strong>
          <p>
            Modelo actualizado desde {lastRun.source || 'base de datos'}.
            {lastRun.trainingStatus?.model?.modelType ? ` Tipo: ${lastRun.trainingStatus.model.modelType}.` : ''}
          </p>
        </div>
      ) : null}
    </article>
  );
}
