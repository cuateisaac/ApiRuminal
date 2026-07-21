import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faChartLine,
  faCow,
  faGaugeHigh,
  faPlay,
  faShieldHalved,
  faStop,
  faTemperatureHalf,
  faWaveSquare
} from '@fortawesome/free-solid-svg-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  closeLoadingAlert,
  showErrorAlert,
  showInfoToast,
  showLoadingAlert,
  showSuccessAlert
} from '../lib/alerts';
import { formatDateTime, formatMetric } from '../lib/telemetry';
import { StatusPill } from './StatusPill.jsx';

const VIRTUAL_DEVICES = [
  { value: 'BOLO-VIRTUAL-001', label: 'BOLO-VIRTUAL-001' },
  { value: 'BOLO-VIRTUAL-002', label: 'BOLO-VIRTUAL-002' },
  { value: 'BOLO-VIRTUAL-003', label: 'BOLO-VIRTUAL-003' },
  { value: 'BOLO-VIRTUAL-007', label: 'BOLO-VIRTUAL-007' }
];

const VIRTUAL_ANIMALS = [
  { value: 'VACA-VIRTUAL-001', label: 'VACA-VIRTUAL-001', siniiga: 'SIM-VACA-001' },
  { value: 'VACA-VIRTUAL-002', label: 'VACA-VIRTUAL-002', siniiga: 'SIM-VACA-002' },
  { value: 'VACA-VIRTUAL-003', label: 'VACA-VIRTUAL-003', siniiga: 'SIM-VACA-003' },
  { value: 'VACA-VIRTUAL-007', label: 'VACA-VIRTUAL-007', siniiga: 'SIM-VACA-007' }
];

const SCENARIOS = [
  { value: 'normal', label: 'Normal' },
  { value: 'inactiva', label: 'Baja actividad' },
  { value: 'postracion', label: 'Riesgo de postracion' },
  { value: 'temperatura_alta', label: 'Temperatura alta' },
  { value: 'temperatura_baja', label: 'Temperatura baja' },
  { value: 'anomalia', label: 'Dato atipico para IA' },
  { value: 'ciclo', label: 'Ciclo de prueba' }
];

function normalizeLabel(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function friendlyLabel(value) {
  return String(value || '')
    .trim()
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function scenarioDetail(value) {
  if (value === 'postracion') return 'Mantiene inmovilidad con postura lateral para evaluar riesgo de postracion.';
  if (value === 'inactiva') return 'Simula baja actividad sin postura lateral critica.';
  if (value === 'temperatura_alta') return 'Genera lecturas con temperatura por arriba del rango configurado.';
  if (value === 'temperatura_baja') return 'Genera lecturas con temperatura por debajo del rango configurado.';
  if (value === 'anomalia') return 'Genera datos fuera del patron conocido para revisarlos y etiquetarlos.';
  if (value === 'ciclo') return 'Alterna normalidad, inactividad y postracion durante la simulacion en vivo.';
  if (!SCENARIOS.some((item) => item.value === value)) return 'Etiqueta guardada desde IA; simula un comportamiento atipico para seguir probandolo.';
  return 'Genera actividad dentro de rango esperado.';
}

function scenarioLabel(value, scenarios = SCENARIOS) {
  const normalized = normalizeLabel(value);
  return scenarios.find((item) => item.value === value || item.value === normalized)?.label || friendlyLabel(value) || 'N/D';
}

function scenarioTone(value) {
  if (!SCENARIOS.some((item) => item.value === value)) return 'warning';
  if (value === 'postracion' || value === 'anomalia') return 'critical';
  if (value === 'inactiva' || value === 'ciclo' || value === 'temperatura_alta' || value === 'temperatura_baja') return 'warning';
  return 'normal';
}

function statusTone(analysis) {
  if (analysis?.alertLevel === 'critical') return 'critical';
  if (analysis?.alertLevel === 'warning') return 'warning';
  return 'normal';
}

function LiveMetric({ icon, label, value, helper, tone = 'muted' }) {
  return (
    <div className="live-monitor-metric">
      <FontAwesomeIcon icon={icon} />
      <span>{label}</span>
      <strong>{value}</strong>
      <small className={`tone-${tone}`}>{helper}</small>
    </div>
  );
}

export function SimulatorPanel({ api, onGenerated }) {
  const [deviceId, setDeviceId] = useState('BOLO-VIRTUAL-001');
  const [animalId, setAnimalId] = useState('VACA-VIRTUAL-001');
  const [scenario, setScenario] = useState('normal');
  const [records, setRecords] = useState(120);
  const [intervalSeconds, setIntervalSeconds] = useState(5);
  const [loading, setLoading] = useState(false);
  const [liveRunning, setLiveRunning] = useState(false);
  const [liveTickCount, setLiveTickCount] = useState(0);
  const [liveBehavior, setLiveBehavior] = useState('normal');
  const [liveLatest, setLiveLatest] = useState(null);
  const [liveAnalysis, setLiveAnalysis] = useState(null);
  const [liveComparison, setLiveComparison] = useState(null);
  const [liveFinalAssessment, setLiveFinalAssessment] = useState(null);
  const [liveLastResult, setLiveLastResult] = useState(null);
  const [liveError, setLiveError] = useState('');
  const [lastResult, setLastResult] = useState(null);
  const [customScenarios, setCustomScenarios] = useState([]);
  const intervalRef = useRef(null);
  const runningRef = useRef(false);
  const inFlightRef = useRef(false);
  const tickRef = useRef(0);

  const selectedAnimal = useMemo(
    () => VIRTUAL_ANIMALS.find((animal) => animal.value === animalId) || VIRTUAL_ANIMALS[0],
    [animalId]
  );
  const scenarioOptions = useMemo(() => {
    const baseValues = new Set(SCENARIOS.map((item) => item.value));
    const custom = customScenarios.filter((item) => item.value && !baseValues.has(item.value));

    return [...SCENARIOS, ...custom];
  }, [customScenarios]);

  useEffect(() => () => {
    runningRef.current = false;
    window.clearInterval(intervalRef.current);
  }, []);

  useEffect(() => {
    const suffix = deviceId.match(/(\d+)$/)?.[1];
    const matchingAnimal = VIRTUAL_ANIMALS.find((animal) => animal.value.endsWith(suffix || ''));

    if (matchingAnimal && matchingAnimal.value !== animalId) {
      setAnimalId(matchingAnimal.value);
    }
  }, [animalId, deviceId]);

  useEffect(() => {
    let active = true;

    async function loadLabels() {
      if (typeof api.aiLabels !== 'function') return;

      try {
        const payload = await api.aiLabels();
        if (!active) return;

        const labels = Array.isArray(payload?.data)
          ? payload.data.map((item) => item.estadoEsperado)
          : Object.keys(payload?.counts || {});
        const next = [...new Set(labels.map(normalizeLabel).filter(Boolean))]
          .map((value) => ({
            value,
            label: friendlyLabel(value)
          }));

        setCustomScenarios(next);
      } catch {
        if (active) setCustomScenarios([]);
      }
    }

    loadLabels();

    return () => {
      active = false;
    };
  }, [api]);

  async function refreshLiveMonitoring(currentDeviceId) {
    const [lastPayload, analysisPayload, comparisonPayload] = await Promise.all([
      api.lastTelemetry(currentDeviceId),
      api.analysis(currentDeviceId, 120),
      api.aiModelComparison(currentDeviceId, 120).catch(() => null)
    ]);

    setLiveLatest(lastPayload?.data || null);
    setLiveAnalysis(analysisPayload || null);
    setLiveComparison(comparisonPayload?.comparison || null);
    setLiveFinalAssessment(comparisonPayload?.finalAssessment || analysisPayload?.finalAssessment || null);

    return { lastPayload, analysisPayload, comparisonPayload };
  }

  async function generateTelemetry(event) {
    event.preventDefault();

    setLoading(true);
    showLoadingAlert('Generando bolo virtual', 'Escribiendo telemetria simulada en la base de datos...');

    try {
      const payload = await api.simulateTelemetry({
        deviceId,
        animalId,
        siniiga: selectedAnimal.siniiga,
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

  async function sendLiveTick() {
    if (!runningRef.current || inFlightRef.current) return;

    inFlightRef.current = true;
    setLiveError('');

    const sampleIndex = tickRef.current;
    tickRef.current += 1;

    const startAt = new Date().toISOString();

    try {
      const payload = await api.simulateTelemetry({
        deviceId,
        animalId,
        siniiga: selectedAnimal.siniiga,
        scenario,
        records: 1,
        intervalSeconds: 1,
        sampleIndex,
        startAt
      });

      setLiveLastResult(payload);
      setLiveBehavior(payload.behaviorState || scenario);
      setLiveTickCount(sampleIndex + 1);
      await refreshLiveMonitoring(payload.deviceId);
    } catch (error) {
      if (error.status >= 500) {
        try {
          const recovered = await refreshLiveMonitoring(deviceId);
          const latest = recovered.lastPayload?.data;
          const latestTime = latest?.receivedAt ? new Date(latest.receivedAt).getTime() : 0;
          const startTime = new Date(startAt).getTime();

          if (latest?.deviceId === deviceId && latestTime >= startTime - 1000) {
            setLiveLastResult({
              status: 'ok',
              deviceId,
              animalId,
              siniiga: selectedAnimal.siniiga,
              scenario,
              behaviorState: latest.behaviorState || scenario,
              recordsCreated: 1,
              lastTelemetry: latest,
              startAt,
              endAt: latest.receivedAt
            });
            setLiveBehavior(latest.behaviorState || scenario);
            setLiveTickCount(sampleIndex + 1);
            return;
          }
        } catch {
          setLiveError('');
        }
      }

      runningRef.current = false;
      window.clearInterval(intervalRef.current);
      setLiveRunning(false);
      setLiveError(error.message || 'No se pudo enviar lectura en vivo');
      showErrorAlert('Simulacion detenida', error.message || 'No se pudo enviar lectura en vivo');
    } finally {
      inFlightRef.current = false;
    }
  }

  function startLiveSimulation() {
    if (liveRunning) return;

    tickRef.current = 0;
    runningRef.current = true;
    setLiveRunning(true);
    setLiveTickCount(0);
    setLiveBehavior(scenario === 'ciclo' ? 'normal' : scenario);
    setLiveLatest(null);
    setLiveAnalysis(null);
    setLiveComparison(null);
    setLiveFinalAssessment(null);
    setLiveLastResult(null);
    setLiveError('');

    sendLiveTick();
    intervalRef.current = window.setInterval(sendLiveTick, 1000);
    showInfoToast('Simulacion en vivo iniciada');
  }

  async function stopLiveSimulation() {
    runningRef.current = false;
    window.clearInterval(intervalRef.current);
    setLiveRunning(false);

    if (deviceId) {
      await onGenerated?.(deviceId);
    }

    showInfoToast('Simulacion en vivo detenida');
  }

  const behaviorForScene = liveRunning ? liveBehavior : scenario === 'ciclo' ? 'normal' : scenario;
  const mlPrediction = liveAnalysis?.mlPrediction;
  const modelConsensus = liveComparison?.enabled ? liveComparison.consensus : null;
  const finalAssessment = liveFinalAssessment || liveAnalysis?.finalAssessment;
  const anomaly = liveAnalysis?.anomalyDetection;

  return (
    <article className="simulator-card">
      <div className="section-heading">
        <div>
          <span>Simulador</span>
          <strong>Pruebas en vivo con bolo virtual</strong>
        </div>
        <FontAwesomeIcon icon={faCow} />
      </div>

      <form className="live-simulator-controls" onSubmit={generateTelemetry}>
        <label className="field">
          <span>Dispositivo virtual</span>
          <select disabled={liveRunning} value={deviceId} onChange={(event) => setDeviceId(event.target.value)}>
            {VIRTUAL_DEVICES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Animal virtual</span>
          <select disabled={liveRunning} value={animalId} onChange={(event) => setAnimalId(event.target.value)}>
            {VIRTUAL_ANIMALS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Comportamiento</span>
          <select disabled={liveRunning} value={scenario} onChange={(event) => setScenario(event.target.value)}>
            {scenarioOptions.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>

        <div className="simulator-preview">
          <FontAwesomeIcon icon={faWaveSquare} />
          <div>
            <StatusPill tone={scenarioTone(scenario)}>
              {scenarioLabel(scenario, scenarioOptions)}
            </StatusPill>
            <p>{scenarioDetail(scenario)}</p>
          </div>
        </div>

        <div className="live-simulator-actions">
          <button className="primary-button" disabled={liveRunning || loading} onClick={startLiveSimulation} type="button">
            <FontAwesomeIcon icon={faPlay} />
            Iniciar en vivo
          </button>
          <button className="ghost-button" disabled={!liveRunning} onClick={stopLiveSimulation} type="button">
            <FontAwesomeIcon icon={faStop} />
            Detener
          </button>
        </div>

        <details className="batch-simulator">
          <summary>Generacion por lote</summary>
          <div className="batch-fields">
            <label className="field">
              <span>Registros</span>
              <input
                disabled={liveRunning}
                max="1000"
                min="1"
                onChange={(event) => setRecords(event.target.value)}
                type="number"
                value={records}
              />
            </label>
            <label className="field">
              <span>Intervalo segundos</span>
              <input
                disabled={liveRunning}
                max="3600"
                min="1"
                onChange={(event) => setIntervalSeconds(event.target.value)}
                type="number"
                value={intervalSeconds}
              />
            </label>
            <button className="ghost-button" disabled={liveRunning || loading} type="submit">
              <FontAwesomeIcon icon={faPlay} />
              {loading ? 'Generando' : 'Generar lote'}
            </button>
          </div>
        </details>
      </form>

      <section className="live-simulator-grid">
        <div className={`pasture-panel behavior-${behaviorForScene}`}>
          <div className="pasture-field">
            <div className="pasture-sky">
              <span />
              <span />
              <span />
            </div>
            <div className="pasture-horizon" />
            <FontAwesomeIcon className={`animated-cow behavior-${behaviorForScene}`} icon={faCow} />
            <div className="pasture-shadow" />
          </div>
          <div className="pasture-caption">
            <StatusPill tone={liveRunning ? 'normal' : 'muted'}>
              {liveRunning ? 'Transmitiendo 1 registro/s' : 'En espera'}
            </StatusPill>
            <strong>{selectedAnimal.label}</strong>
            <small>{deviceId} / {selectedAnimal.siniiga}</small>
          </div>
        </div>

        <div className="live-monitor-panel">
          <div className="live-monitor-heading">
            <div>
              <span>Monitoreo del comportamiento</span>
              <strong>{scenarioLabel(liveBehavior, scenarioOptions)}</strong>
            </div>
            <StatusPill tone={statusTone(liveAnalysis)}>
              {liveAnalysis?.estado || 'SIN_DATOS'}
            </StatusPill>
          </div>

          <div className="live-monitor-grid">
            <LiveMetric
              icon={faWaveSquare}
              label="Lecturas"
              value={liveTickCount}
              helper="registros enviados"
              tone={liveRunning ? 'normal' : 'muted'}
            />
            <LiveMetric
              icon={faTemperatureHalf}
              label="Temperatura"
              value={formatMetric(liveLatest?.temperature, 1, ' C')}
              helper="ultima lectura"
            />
            <LiveMetric
              icon={faGaugeHigh}
              label="Magnitud"
              value={formatMetric(liveLatest?.magnitud, 2)}
              helper="movimiento"
            />
            <LiveMetric
              icon={faShieldHalved}
              label="Roll"
              value={formatMetric(liveLatest?.roll, 1, ' deg')}
              helper="postura lateral"
              tone={Math.abs(Number(liveLatest?.roll || 0)) > 45 ? 'critical' : 'muted'}
            />
          </div>

          <div className="live-ai-grid">
            <div>
              <span>Clasificacion IA</span>
              <strong>
                {finalAssessment?.label || modelConsensus?.estado || (mlPrediction?.status === 'ok' ? mlPrediction.estado : 'Sin prediccion')}
              </strong>
              <small>
                {finalAssessment
                  ? `Resultado integrado / confianza ${(Number(finalAssessment.confidence || 0) * 100).toFixed(1)}%`
                  : modelConsensus
                  ? `Consenso ${modelConsensus.agreement} / confianza ${(Number(modelConsensus.confidence || 0) * 100).toFixed(1)}%`
                  : mlPrediction?.status === 'ok'
                  ? `Confianza ${(Number(mlPrediction.confidence || 0) * 100).toFixed(1)}%`
                  : 'Aprendizaje supervisado'}
              </small>
            </div>
            <div>
              <span>Datos atipicos</span>
              <strong>{anomaly?.status === 'ok' ? anomaly.isAnomaly ? 'Requiere revision' : 'Normal' : 'Sin evaluacion'}</strong>
              <small>
                {anomaly?.status === 'ok'
                  ? `Nivel ${anomaly.severity} / score ${(Number(anomaly.anomalyScore || 0)).toFixed(3)}`
                  : 'Detector de anomalias'}
              </small>
            </div>
            <div>
              <span>Reglas preventivas</span>
              <strong>{liveAnalysis?.alertLevel || 'none'}</strong>
              <small>{liveAnalysis?.reasons?.[0] || 'Sin alerta activa'}</small>
            </div>
          </div>

          <div className="live-stream-footer">
            <FontAwesomeIcon icon={faChartLine} />
            <span>
              {liveLastResult?.endAt
                ? `Ultimo registro ${formatDateTime(liveLastResult.endAt)}`
                : 'Aun no hay registros de esta sesion'}
            </span>
          </div>

          {liveError ? <p className="live-error">{liveError}</p> : null}
        </div>
      </section>

      {lastResult ? (
        <div className="simulator-result">
          <span>Ultima simulacion por lote</span>
          <strong>{lastResult.deviceId}</strong>
          <p>{lastResult.recordsCreated} registros / {scenarioLabel(lastResult.scenario, scenarioOptions)}</p>
        </div>
      ) : null}
    </article>
  );
}
