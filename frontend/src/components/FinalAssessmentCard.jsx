import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleCheck, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { severityFromAlert } from '../lib/telemetry';
import { StatusPill } from './StatusPill.jsx';

function plainMessage(assessment) {
  if (assessment.estado === 'POSIBLE_POSTRACION') {
    return 'Hay señales importantes que requieren revisar al animal de inmediato.';
  }

  if (assessment.estado === 'REVISION_REQUERIDA') {
    return 'Hay señales mixtas o fuera de lo normal. Conviene revisar al animal antes de considerarlo estable.';
  }

  if (assessment.estado === 'INACTIVA') {
    return 'El animal muestra baja actividad. Revisa si corresponde a descanso normal o a un cambio de comportamiento.';
  }

  return 'La ventana actual no muestra señales prioritarias.';
}

function priorityText(priority) {
  if (priority === 'alta') return 'Atencion prioritaria';
  if (priority === 'media') return 'Seguimiento preventivo';
  return 'Monitoreo normal';
}

export function FinalAssessmentCard({ assessment, compact = false }) {
  if (!assessment?.estado) {
    return null;
  }

  const tone = severityFromAlert(assessment.alertLevel);

  return (
    <article className={`final-assessment-card tone-${tone} ${compact ? 'compact' : ''}`}>
      <div className="final-assessment-heading">
        <div>
          <span>Estado del animal</span>
          <strong>{assessment.label || assessment.estado}</strong>
        </div>
        <FontAwesomeIcon icon={tone === 'normal' ? faCircleCheck : faTriangleExclamation} />
      </div>

      <div className="final-assessment-status">
        <StatusPill tone={tone}>{assessment.priority || assessment.alertLevel || 'normal'}</StatusPill>
        <strong>{priorityText(assessment.priority)}</strong>
      </div>

      <p>{plainMessage(assessment)}</p>
    </article>
  );
}
