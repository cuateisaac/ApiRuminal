import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCow, faPlay, faWaveSquare } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';
import { closeLoadingAlert, showErrorAlert, showLoadingAlert, showSuccessAlert } from '../lib/alerts';
import { StatusPill } from './StatusPill.jsx';

const SCENARIOS = [
  { value: 'normal', label: 'Normal' },
  { value: 'inactiva', label: 'Inactividad' },
  { value: 'postracion', label: 'Postracion' },
  { value: 'anomalia', label: 'Anomalia no registrada' }
];

function scenarioDetail(value) {
  if (value === 'postracion') return 'Genera inmovilidad con postura lateral.';
  if (value === 'inactiva') return 'Genera baja actividad sin postura lateral.';
  if (value === 'anomalia') return 'Genera comportamiento atipico para Isolation Forest.';
  return 'Genera actividad dentro de rango esperado.';
}

export function SimulatorPanel({ api, onGenerated }) {
  const [deviceId, setDeviceId] = useState('BOLO-VIRTUAL-001');
  const [animalId, setAnimalId] = useState('VACA-VIRTUAL-001');
  const [scenario, setScenario] = useState('normal');
  const [records, setRecords] = useState(120);
  const [intervalSeconds, setIntervalSeconds] = useState(5);
  const [loading, setLoading] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  async function generateTelemetry(event) {
    event.preventDefault();

    setLoading(true);
    showLoadingAlert('Generando bolo virtual', 'Escribiendo telemetria simulada en la base de datos...');

    try {
      const payload = await api.simulateTelemetry({
        deviceId,
        animalId,
        scenario,
        records: Number(records),
        intervalSeconds: Number(intervalSeconds)
      });

      setLastResult(payload);
      await onGenerated?.(payload.deviceId);
      closeLoadingAlert();
      showSuccessAlert('Simulacion generada', `${payload.recordsCreated} registros para ${payload.deviceId}`);
    } catch (error) {
      closeLoadingAlert();
      showErrorAlert('Error en simulador', error.message || 'No se pudo generar telemetria virtual');
    } finally {
      setLoading(false);
    }
  }

  return (
    <article className="simulator-card">
      <div className="section-heading">
        <div>
          <span>Simulador</span>
          <strong>Bolo virtual</strong>
        </div>
        <FontAwesomeIcon icon={faCow} />
      </div>

      <form className="simulator-form" onSubmit={generateTelemetry}>
        <label className="field">
          <span>Dispositivo virtual</span>
          <input value={deviceId} onChange={(event) => setDeviceId(event.target.value)} />
        </label>

        <label className="field">
          <span>Animal</span>
          <input value={animalId} onChange={(event) => setAnimalId(event.target.value)} />
        </label>

        <label className="field">
          <span>Comportamiento</span>
          <select value={scenario} onChange={(event) => setScenario(event.target.value)}>
            {SCENARIOS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Registros</span>
          <input
            max="1000"
            min="20"
            onChange={(event) => setRecords(event.target.value)}
            type="number"
            value={records}
          />
        </label>

        <label className="field">
          <span>Intervalo segundos</span>
          <input
            max="3600"
            min="1"
            onChange={(event) => setIntervalSeconds(event.target.value)}
            type="number"
            value={intervalSeconds}
          />
        </label>

        <div className="simulator-preview">
          <FontAwesomeIcon icon={faWaveSquare} />
          <div>
            <StatusPill tone={scenario === 'anomalia' ? 'warning' : 'normal'}>
              {SCENARIOS.find((item) => item.value === scenario)?.label}
            </StatusPill>
            <p>{scenarioDetail(scenario)}</p>
          </div>
        </div>

        <button className="primary-button" disabled={loading} type="submit">
          <FontAwesomeIcon icon={faPlay} />
          {loading ? 'Generando' : 'Generar datos'}
        </button>
      </form>

      {lastResult ? (
        <div className="simulator-result">
          <span>Ultima simulacion</span>
          <strong>{lastResult.deviceId}</strong>
          <p>{lastResult.recordsCreated} registros / {lastResult.scenario}</p>
        </div>
      ) : null}
    </article>
  );
}
