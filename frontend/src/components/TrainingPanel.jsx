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
          <strong>Actualizar aprendizaje con datos registrados</strong>
        </div>
        <FontAwesomeIcon icon={faWandMagicSparkles} />
      </div>

      <div className="training-action-row">
        <div>
          <StatusPill tone={training ? 'warning' : 'normal'}>
            {training ? 'Entrenando' : 'Disponible'}
          </StatusPill>
          <p>
            Al iniciar, se leen los registros guardados, se preparan ventanas de comportamiento y se actualiza el monitoreo inteligente.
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
          <span>Registros disponibles</span>
          <strong>{labels.totalInputRecords || 0} registros</strong>
          <small>{labels.trainingReadySegments || 0} segmentos entrenables</small>
        </div>
        <div>
          <FontAwesomeIcon icon={faLayerGroup} />
          <span>Ventanas de comportamiento</span>
          <strong>{features.totalFeatureRows || 0}</strong>
          <small>Listas para aprendizaje</small>
        </div>
        <div>
          <FontAwesomeIcon icon={faClock} />
          <span>Ultima actualizacion</span>
          <strong>{lastRun ? formatDuration(lastRun.durationMs) : 'Sin ejecutar'}</strong>
          <small>{model.updatedAt ? 'Monitoreo actualizado' : 'Sin aprendizaje activo'}</small>
        </div>
      </div>

      {lastRun ? (
        <div className="training-result">
          <span>Resultado</span>
          <strong>{countCompletedSteps(lastRun)}/{lastRun.steps?.length || 0} pasos completados</strong>
          <p>
            Aprendizaje actualizado desde los datos registrados.
          </p>
        </div>
      ) : null}
    </article>
  );
}
