import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

export function MetricCard({ label, value, helper, tone = 'default', icon: Icon }) {
  return (
    <article className={`metric-card tone-${tone}`}>
      <div className="metric-topline">
        <span>{label}</span>
        {Icon ? <FontAwesomeIcon icon={Icon} /> : null}
      </div>
      <strong>{value}</strong>
      {helper ? <small>{helper}</small> : null}
    </article>
  );
}
