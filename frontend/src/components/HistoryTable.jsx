import { describeTelemetry, formatDateTime, formatMetric, newestFirst } from '../lib/telemetry';
import { StatusPill } from './StatusPill.jsx';

export function HistoryTable({ records, hasMore, onLoadMore, loadingMore }) {
  const rows = newestFirst(records).slice(0, 18);

  return (
    <article className="history-card">
      <div className="section-heading">
        <div>
          <span>Bitacora reciente</span>
          <strong>Lecturas crudas del bolo</strong>
        </div>
        <small>{records.length} registros cargados</small>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Hora</th>
              <th>Temp.</th>
              <th>Magnitud</th>
              <th>Pitch</th>
              <th>Roll</th>
              <th>RSSI</th>
              <th>Evento</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((record) => {
              const labels = describeTelemetry(record);
              const isAlert = labels.some((label) => label !== 'Lectura normal');

              return (
                <tr key={record.id || `${record.receivedAt?._seconds}-${record.roll}-${record.magnitud}`}>
                  <td>{formatDateTime(record.receivedAt)}</td>
                  <td>{formatMetric(record.temperature, 1, ' °C')}</td>
                  <td>{formatMetric(record.magnitud, 2)}</td>
                  <td>{formatMetric(record.pitch, 1, '°')}</td>
                  <td>{formatMetric(record.roll, 1, '°')}</td>
                  <td>{formatMetric(record.rssi, 0, ' dBm')}</td>
                  <td>
                    <StatusPill tone={isAlert ? 'warning' : 'normal'}>{labels[0]}</StatusPill>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {hasMore ? (
        <div className="table-actions">
          <button className="ghost-button" onClick={onLoadMore} disabled={loadingMore} type="button">
            {loadingMore ? 'Cargando...' : 'Cargar mas historial'}
          </button>
        </div>
      ) : null}
    </article>
  );
}
