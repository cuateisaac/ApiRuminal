import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCircleDot, faCow, faSearch } from '@fortawesome/free-solid-svg-icons';
import { getDeviceId, getDeviceLabel, formatRelative, formatMetric } from '../lib/telemetry';
import { StatusPill } from './StatusPill.jsx';

export function DeviceList({ devices, selectedId, onSelect, query, onQueryChange }) {
  const filtered = devices.filter((device) => {
    const haystack = [
      device.deviceId,
      device.animalId,
      device.siniiga,
      device.firmwareVersion
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return haystack.includes(query.trim().toLowerCase());
  });

  return (
    <aside className="device-panel">
      <div className="panel-heading">
        <div>
          <span>Hato monitoreado</span>
          <strong>{devices.length} dispositivos</strong>
        </div>
        <FontAwesomeIcon icon={faCow} />
      </div>

      <label className="search-box">
        <FontAwesomeIcon icon={faSearch} />
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Buscar animal o SINIIGA"
        />
      </label>

      <div className="device-list">
        {filtered.map((device) => {
          const id = getDeviceId(device);
          const last = device.lastTelemetry || {};
          const isSelected = id === selectedId;

          return (
            <button
              className={`device-row ${isSelected ? 'selected' : ''}`}
              key={id}
              onClick={() => onSelect(id)}
              type="button"
            >
              <div className="device-row-main">
                <span className="device-icon">
                  <FontAwesomeIcon icon={faCircleDot} />
                </span>
                <div>
                  <strong>{getDeviceLabel(device)}</strong>
                  <small>{id}</small>
                </div>
              </div>
              <div className="device-row-meta">
                <StatusPill tone="normal">{formatMetric(last.temperature, 1, ' °C')}</StatusPill>
                <span>{formatRelative(device.lastSeenAt)}</span>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
