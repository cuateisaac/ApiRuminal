export function StatusPill({ tone = 'muted', children }) {
  return <span className={`status-pill tone-${tone}`}>{children}</span>;
}
