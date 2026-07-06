import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTowerBroadcast } from '@fortawesome/free-solid-svg-icons';

export function EmptyState({ title, detail }) {
  return (
    <div className="empty-state">
      <FontAwesomeIcon icon={faTowerBroadcast} />
      <h2>{title}</h2>
      <p>{detail}</p>
    </div>
  );
}
