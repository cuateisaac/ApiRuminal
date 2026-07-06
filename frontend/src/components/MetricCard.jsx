import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

export function MetricCard({ label, value, helper, tone = 'default', icon: Icon }) {
  return (
    <article className={`metric-card tone-${tone}`}>
      <div className="metric-topline">
        <span>{label}</span>
        {Icon ? (
          typeof Icon === 'object'
            ? <FontAwesomeIcon icon={Icon} />
            : <Icon size={18} strokeWidth={1.8} />
        ) : null}
      </div>
      <strong>{value}</strong>
      {helper ? <small>{helper}</small> : null}
    </article>
  );
}
