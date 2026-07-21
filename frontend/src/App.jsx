import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faBatteryHalf,
  faBell,
  faChartSimple,
  faCheckCircle,
  faCloud,
  faCow,
  faDatabase,
  faGaugeHigh,
  faGear,
  faMagnifyingGlassChart,
  faMicrochip,
  faRefresh,
  faRobot,
  faShieldHalved,
  faTemperatureHalf,
  faWifi
} from '@fortawesome/free-solid-svg-icons';
import { createApiClient, DEFAULT_BASE_URL } from './lib/api';
import {
  chartPoints,
  formatDateTime,
  formatMetric,
  formatRelative,
  getDeviceId,
  getDeviceLabel
} from './lib/telemetry';
import {
  closeLoadingAlert,
  showErrorAlert,
  showLoadingAlert,
  showSuccessAlert
} from './lib/alerts';
import { AiControlPanel } from './components/AiControlPanel.jsx';
import { AnalysisPanel } from './components/AnalysisPanel.jsx';
import { AnalysisAssistantPanel } from './components/AnalysisAssistantPanel.jsx';
import { AssistantPanel } from './components/AssistantPanel.jsx';
import { DataReporterPanel } from './components/DataReporterPanel.jsx';
import { DeviceList } from './components/DeviceList.jsx';
import { EmptyState } from './components/EmptyState.jsx';
import { MetricCard } from './components/MetricCard.jsx';
import { ModelComplementPanel } from './components/ModelComplementPanel.jsx';
import { ModelStatusPanel } from './components/ModelStatusPanel.jsx';
import { SimulatorPanel } from './components/SimulatorPanel.jsx';
import { StatusPill } from './components/StatusPill.jsx';
import { TimeSeriesChart } from './components/TimeSeriesChart.jsx';
import { TrainingPanel } from './components/TrainingPanel.jsx';

const STORAGE_KEYS = {
  baseUrl: 'apiruminal.baseUrl',
  dashboardKey: 'apiruminal.dashboardKey',
  demoMode: 'apiruminal.demoMode',
  ollamaModel: 'apiruminal.ollamaModel'
};

const DEFAULT_LIMIT = Number(import.meta.env.VITE_DEFAULT_HISTORY_LIMIT || 30);
const LIVE_REFRESH_MS = Number(import.meta.env.VITE_LIVE_REFRESH_MS || 60000);
const DASHBOARD_REFRESH_MS = Number(import.meta.env.VITE_DASHBOARD_REFRESH_MS || 120000);
const DEFAULT_DASHBOARD_KEY = import.meta.env.VITE_DASHBOARD_API_KEY || '';
const DEFAULT_OLLAMA_MODEL = import.meta.env.VITE_OLLAMA_MODEL || '';

const NAV_SECTIONS = [
  { id: 'overview', label: 'Resumen', icon: faGaugeHigh },
  { id: 'analysis', label: 'Analisis', icon: faChartSimple },
  { id: 'ai', label: 'IA', icon: faRobot },
  { id: 'data', label: 'Datos', icon: faDatabase },
  { id: 'simulator', label: 'Simulador', icon: faCow }
];

function loadStoredValue(key, fallback) {
  return window.localStorage.getItem(key) || fallback;
}

function loadStoredBoolean(key, fallback = false) {
  const value = window.localStorage.getItem(key);

  if (value === null) {
    return fallback;
  }

  return value === 'true';
}

function normalizeDevices(payload) {
  return Array.isArray(payload?.data) ? payload.data : [];
}

function normalizeHistory(payload) {
  return Array.isArray(payload?.data) ? payload.data : [];
}

function describeTrainingResult(payload) {
  const features = payload?.trainingStatus?.dataset?.features || {};
  const rows = features.totalFeatureRows || 0;

  return `Aprendizaje actualizado con ${rows} ventanas de comportamiento.`;
}

function ModuleNav({ activeSection, onChange }) {
  return (
    <nav className="module-nav" aria-label="Modulos del sistema">
      {NAV_SECTIONS.map((section) => (
        <button
          className={`module-tab ${activeSection === section.id ? 'active' : ''}`}
          key={section.id}
          onClick={() => onChange(section.id)}
          type="button"
        >
          <FontAwesomeIcon icon={section.icon} />
          <span>{section.label}</span>
        </button>
      ))}
    </nav>
  );
}

function AnimalSummary({ selectedDevice, selectedDeviceId, latestRecord, analysis }) {
  return (
    <section className="animal-hero">
      <div className="animal-title">
        <div>
          <span>Animal seleccionado</span>
          <h1>{selectedDevice ? getDeviceLabel(selectedDevice) : 'Sin seleccion'}</h1>
          <p>
            {selectedDeviceId || 'N/D'} / SINIIGA {selectedDevice?.siniiga || 'sin asignar'} /{' '}
            {selectedDevice?.firmwareVersion || latestRecord?.firmwareVersion || 'firmware no reportado'}
          </p>
        </div>
        <div className="animal-status">
          <StatusPill tone={analysis?.alertLevel === 'critical' ? 'critical' : analysis?.alertLevel === 'warning' ? 'warning' : 'normal'}>
            {analysis?.estado || 'SIN_DATOS'}
          </StatusPill>
          <span>{formatRelative(selectedDevice?.lastSeenAt || latestRecord?.receivedAt)}</span>
        </div>
      </div>

      <div className="metric-grid">
        <MetricCard
          label="Temperatura"
          value={formatMetric(latestRecord.temperature, 1, ' C')}
          helper="Ultima lectura"
          tone={latestRecord.temperature >= 39.5 || latestRecord.temperature <= 37.5 ? 'warning' : 'default'}
          icon={faTemperatureHalf}
        />
        <MetricCard
          label="Magnitud"
          value={formatMetric(latestRecord.magnitud, 2)}
          helper="Movimiento total"
          icon={faGaugeHigh}
        />
        <MetricCard
          label="Postura"
          value={`${formatMetric(latestRecord.pitch, 1, ' deg')} / ${formatMetric(latestRecord.roll, 1, ' deg')}`}
          helper="Pitch / Roll"
          icon={faShieldHalved}
        />
        <MetricCard
          label="Bateria"
          value={formatMetric(latestRecord.battery, 2, ' V')}
          helper="Voltaje del dispositivo"
          icon={faBatteryHalf}
        />
      </div>
    </section>
  );
}

function LiveSummary({ latestRecord, selectedDeviceId, analysis, lastRefresh }) {
  const anomaly = analysis?.anomalyDetection;
  const anomalyLabel = anomaly?.status === 'ok'
    ? anomaly.isAnomaly ? 'Anomalia' : 'Normal'
    : 'Sin modelo';

  return (
    <section className="live-summary">
      <div className="live-summary-header">
        <div>
          <span>Resumen en vivo</span>
          <strong>{selectedDeviceId || 'Sin dispositivo'}</strong>
        </div>
        <StatusPill tone="normal">Actualizacion automatica</StatusPill>
      </div>
      <div className="live-summary-grid">
        <div>
          <FontAwesomeIcon icon={faTemperatureHalf} />
          <span>Temperatura</span>
          <strong>{formatMetric(latestRecord.temperature, 1, ' C')}</strong>
        </div>
        <div>
          <FontAwesomeIcon icon={faGaugeHigh} />
          <span>Movimiento</span>
          <strong>{formatMetric(latestRecord.magnitud, 2)}</strong>
        </div>
        <div>
          <FontAwesomeIcon icon={faShieldHalved} />
          <span>Postura</span>
          <strong>{`${formatMetric(latestRecord.pitch, 1, ' deg')} / ${formatMetric(latestRecord.roll, 1, ' deg')}`}</strong>
        </div>
        <div>
          <FontAwesomeIcon icon={faMagnifyingGlassChart} />
          <span>Anomalias</span>
          <strong>{anomalyLabel}</strong>
        </div>
      </div>
      <small>{lastRefresh ? `Ultima lectura ${formatDateTime(lastRefresh.toISOString())}` : 'Esperando lectura'}</small>
    </section>
  );
}

function App() {
  const [baseUrl, setBaseUrl] = useState(() => loadStoredValue(STORAGE_KEYS.baseUrl, DEFAULT_BASE_URL));
  const [dashboardKey, setDashboardKey] = useState(() => loadStoredValue(STORAGE_KEYS.dashboardKey, DEFAULT_DASHBOARD_KEY));
  const [demoMode, setDemoMode] = useState(() => loadStoredBoolean(STORAGE_KEYS.demoMode));
  const [ollamaModel, setOllamaModel] = useState(() => loadStoredValue(STORAGE_KEYS.ollamaModel, DEFAULT_OLLAMA_MODEL));
  const [ollamaModels, setOllamaModels] = useState([]);
  const [loadingOllamaModels, setLoadingOllamaModels] = useState(false);
  const [activeSection, setActiveSection] = useState('overview');
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [latest, setLatest] = useState(null);
  const [history, setHistory] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [mlStatus, setMlStatus] = useState(null);
  const [health, setHealth] = useState(null);
  const [query, setQuery] = useState('');
  const [historyLimit, setHistoryLimit] = useState(DEFAULT_LIMIT);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState(false);
  const [lastTrainingRun, setLastTrainingRun] = useState(null);
  const [error, setError] = useState('');
  const [lastRefresh, setLastRefresh] = useState(null);
  const selectedDeviceIdRef = useRef('');

  const api = useMemo(() => createApiClient({
    baseUrl,
    dashboardKey,
    demoMode,
    assistantModel: ollamaModel
  }), [baseUrl, dashboardKey, demoMode, ollamaModel]);

  const selectedDevice = useMemo(
    () => devices.find((device) => getDeviceId(device) === selectedDeviceId) || null,
    [devices, selectedDeviceId]
  );

  const fleetStats = useMemo(() => {
    const withSignal = devices.filter((device) => Number.isFinite(Number(device.lastTelemetry?.rssi))).length;
    const withTemp = devices.filter((device) => Number.isFinite(Number(device.lastTelemetry?.temperature))).length;

    return {
      total: devices.length,
      withSignal,
      withTemp,
      modelReady: mlStatus?.modelReady ? 1 : 0
    };
  }, [devices, mlStatus]);

  useEffect(() => {
    selectedDeviceIdRef.current = selectedDeviceId;
  }, [selectedDeviceId]);

  const loadDeviceSnapshot = useCallback(async (deviceId, signal, { showAlert = false } = {}) => {
    if (!deviceId) return;

    if (showAlert) {
      showLoadingAlert('Cargando animal', 'Actualizando analisis, historial y ultima lectura...');
    }

    try {
      const [lastPayload, historyPayload, analysisPayload] = await Promise.all([
        api.lastTelemetry(deviceId, signal),
        api.history(deviceId, historyLimit, signal),
        api.analysis(deviceId, historyLimit, signal)
      ]);

      setLatest(lastPayload?.data || null);
      setHistory(normalizeHistory(historyPayload));
      setAnalysis(analysisPayload || null);
      setLastRefresh(new Date());

      if (showAlert) {
        closeLoadingAlert();
        showSuccessAlert('Animal actualizado', 'Datos cargados correctamente');
      }
    } catch (loadError) {
      if (loadError.name !== 'AbortError') {
        const message = loadError.message || 'No se pudo cargar el dispositivo';
        setError(message);

        if (showAlert) {
          closeLoadingAlert();
          showErrorAlert('Error al cargar animal', message);
        }
      }
    }
  }, [api, historyLimit]);

  const loadLatestOnly = useCallback(async (deviceId, signal) => {
    if (!deviceId) return;

    try {
      const payload = await api.lastTelemetry(deviceId, signal);
      setLatest(payload?.data || null);
      setLastRefresh(new Date());
    } catch (loadError) {
      if (loadError.name !== 'AbortError') {
        setError(loadError.message || 'No se pudo cargar la ultima lectura');
      }
    }
  }, [api]);

  const loadDashboard = useCallback(async (
    signal,
    { showAlert = false, reason = 'Cargando panel', loadDeviceDetails = true } = {}
  ) => {
    setLoading(true);
    setError('');

    if (showAlert) {
      showLoadingAlert(reason, 'Consultando API, dispositivos y estado del modelo...');
    }

    try {
      const [healthPayload, devicesPayload, mlStatusPayload] = await Promise.all([
        api.health(signal),
        api.devices(signal),
        api.mlStatus(signal).catch(() => null)
      ]);
      const deviceList = normalizeDevices(devicesPayload);
      const currentSelectedId = selectedDeviceIdRef.current;
      const nextSelectedId =
        currentSelectedId && deviceList.some((device) => getDeviceId(device) === currentSelectedId)
          ? currentSelectedId
          : getDeviceId(deviceList[0]);

      setHealth(healthPayload);
      setMlStatus(mlStatusPayload);
      setDevices(deviceList);
      setSelectedDeviceId(nextSelectedId || '');

      if (nextSelectedId && loadDeviceDetails) {
        await loadDeviceSnapshot(nextSelectedId, signal);
      } else {
        if (!nextSelectedId) {
          setLatest(null);
          setHistory([]);
          setAnalysis(null);
        }
      }

      setLastRefresh(new Date());

      if (showAlert) {
        closeLoadingAlert();
        showSuccessAlert('Panel actualizado', 'Informacion cargada correctamente');
      }
    } catch (loadError) {
      if (loadError.name !== 'AbortError') {
        const message = loadError.message || 'No se pudo conectar con APIRuminal';
        setError(message);

        if (showAlert) {
          closeLoadingAlert();
          showErrorAlert('Error de conexion', message);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [api, loadDeviceSnapshot]);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  useEffect(() => {
    if (!autoRefresh) return undefined;

    const interval = window.setInterval(() => {
      const controller = new AbortController();
      loadDashboard(controller.signal, { loadDeviceDetails: false });
    }, DASHBOARD_REFRESH_MS);

    return () => window.clearInterval(interval);
  }, [autoRefresh, loadDashboard]);

  useEffect(() => {
    if (!autoRefresh || !selectedDeviceId) return undefined;

    const interval = window.setInterval(() => {
      loadLatestOnly(selectedDeviceIdRef.current);
    }, LIVE_REFRESH_MS);

    return () => window.clearInterval(interval);
  }, [autoRefresh, loadLatestOnly, selectedDeviceId]);

  useEffect(() => {
    if (!settingsOpen) return undefined;

    const controller = new AbortController();
    setLoadingOllamaModels(true);

    if (typeof api.assistantModels !== 'function') {
      setOllamaModels([]);
      setLoadingOllamaModels(false);
      return () => controller.abort();
    }

    api.assistantModels(controller.signal)
      .then((payload) => {
        const models = Array.isArray(payload?.models)
          ? payload.models.map((model) => model.name).filter(Boolean)
          : [];

        setOllamaModels(models);

        if (!ollamaModel && payload?.currentModel) {
          setOllamaModel(payload.currentModel);
        }
      })
      .catch(() => {
        setOllamaModels([]);
      })
      .finally(() => {
        setLoadingOllamaModels(false);
      });

    return () => controller.abort();
  }, [api, ollamaModel, settingsOpen]);

  function handleSaveSettings(event) {
    event.preventDefault();
    showLoadingAlert('Guardando configuracion', 'Aplicando fuente de datos...');
    window.localStorage.setItem(STORAGE_KEYS.baseUrl, baseUrl);
    window.localStorage.setItem(STORAGE_KEYS.dashboardKey, dashboardKey);
    window.localStorage.setItem(STORAGE_KEYS.demoMode, String(demoMode));
    window.localStorage.setItem(STORAGE_KEYS.ollamaModel, ollamaModel);
    setSettingsOpen(false);
    closeLoadingAlert();
    showSuccessAlert('Configuracion guardada', 'Actualiza el panel para aplicar cambios');
  }

  function handleRefresh() {
    const controller = new AbortController();
    loadDashboard(controller.signal, { showAlert: true, reason: 'Actualizando dashboard' });
  }

  function handleSelectDevice(deviceId) {
    setSelectedDeviceId(deviceId);
    selectedDeviceIdRef.current = deviceId;
    loadDeviceSnapshot(deviceId, undefined, { showAlert: true });
  }

  async function handleTrainModel() {
    if (training) return;

    setTraining(true);
    setError('');
    showLoadingAlert('Entrenando IA', 'Consultando registros, preparando ventanas y actualizando el aprendizaje...');

    try {
      const payload = await api.trainModel({
        limitPerDevice: 5000,
        windowSeconds: 60,
        minRecordsPerWindow: 20,
        confidenceThreshold: 0.65
      });

      setLastTrainingRun(payload);

      if (payload?.trainingStatus) {
        setMlStatus(payload.trainingStatus);
      } else {
        setMlStatus(await api.mlStatus());
      }

      if (selectedDeviceId) {
        await loadDeviceSnapshot(selectedDeviceId);
      }

      closeLoadingAlert();
      showSuccessAlert('IA actualizada', describeTrainingResult(payload));
    } catch (trainingError) {
      const message = trainingError.message || 'No se pudo entrenar el modelo';
      setError(message);
      closeLoadingAlert();
      showErrorAlert('Error de entrenamiento', message);
    } finally {
      setTraining(false);
    }
  }

  async function handleSimulationGenerated(deviceId) {
    if (deviceId) {
      setSelectedDeviceId(deviceId);
      selectedDeviceIdRef.current = deviceId;
    }

    await loadDashboard();

    if (deviceId) {
      await loadDeviceSnapshot(deviceId);
      setActiveSection('overview');
    }
  }

  const latestRecord = latest || selectedDevice?.lastTelemetry || {};
  const tempPoints = chartPoints(history, 'temperature');
  const magnitudePoints = chartPoints(history, 'magnitud');
  const rollPoints = chartPoints(history, 'roll');
  const healthTone = health?.status === 'ok' && !error ? 'normal' : 'critical';

  function renderActiveSection() {
    if (!loading && !devices.length && !['ai', 'data', 'simulator'].includes(activeSection)) {
      return (
        <EmptyState
          title="Aun no hay dispositivos registrados"
          detail="Cuando una ESP32 envie telemetria, el animal aparecera aqui con su historial, estado y analisis."
        />
      );
    }

    if (activeSection === 'analysis') {
      return (
        <>
          <AnalysisPanel analysis={analysis} />
          <AnalysisAssistantPanel
            api={api}
            deviceId={selectedDeviceId}
            deviceLabel={selectedDevice ? getDeviceLabel(selectedDevice) : selectedDeviceId}
            historyLimit={historyLimit}
            model={ollamaModel}
          />
        </>
      );
    }

    if (activeSection === 'ai') {
      return (
        <>
          <TrainingPanel
            lastRun={lastTrainingRun}
            onTrain={handleTrainModel}
            status={mlStatus}
            training={training}
          />
          <ModelStatusPanel status={mlStatus} />
          <ModelComplementPanel api={api} status={mlStatus} />
          <AiControlPanel api={api} />
        </>
      );
    }

    if (activeSection === 'data') {
      return (
        <DataReporterPanel api={api} />
      );
    }

    if (activeSection === 'simulator') {
      return (
        <SimulatorPanel
          api={api}
          onGenerated={handleSimulationGenerated}
        />
      );
    }

    return (
      <>
        <section className="fleet-summary">
          <MetricCard label="Dispositivos" value={fleetStats.total} helper="Registrados" icon={faCloud} />
          <MetricCard label="Con senal" value={fleetStats.withSignal} helper="RSSI disponible" icon={faWifi} />
          <MetricCard label="Con temperatura" value={fleetStats.withTemp} helper="Lecturas termicas" icon={faTemperatureHalf} />
          <MetricCard
            label="IA de monitoreo"
            value={mlStatus?.modelReady ? 'Activo' : 'Sin entrenar'}
            helper="Estado del aprendizaje"
            icon={faMicrochip}
          />
        </section>

        <LiveSummary
          analysis={analysis}
          lastRefresh={lastRefresh}
          latestRecord={latestRecord}
          selectedDeviceId={selectedDeviceId}
        />

        <AnimalSummary
          analysis={analysis}
          latestRecord={latestRecord}
          selectedDevice={selectedDevice}
          selectedDeviceId={selectedDeviceId}
        />

        <section className="charts-grid">
          <TimeSeriesChart title="Temperatura ruminal" unit="C" points={tempPoints} color="#b43b3b" />
          <TimeSeriesChart title="Magnitud de movimiento" points={magnitudePoints} color="#1b7f5a" />
          <TimeSeriesChart title="Inclinacion lateral" unit="deg" points={rollPoints} color="#397768" />
        </section>
      </>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <span className="brand-mark">
            <FontAwesomeIcon icon={faCow} />
          </span>
          <div>
            <strong>APIRuminal Monitor</strong>
            <span>Vigilancia ruminal y riesgo de postracion bovina</span>
          </div>
        </div>

        <div className="topbar-actions">
          <StatusPill tone={healthTone}>
            {demoMode ? 'Datos locales' : health?.status === 'ok' ? 'API activa' : 'API sin conexion'}
          </StatusPill>
          <span className="refresh-time">
            {lastRefresh ? `Actualizado ${formatDateTime(lastRefresh.toISOString())}` : 'Esperando datos'}
          </span>
          <button className="ghost-button" onClick={() => setAutoRefresh((value) => !value)} type="button">
            <FontAwesomeIcon icon={faCheckCircle} />
            {autoRefresh ? 'Auto' : 'Manual'}
          </button>
          <button className="icon-button" onClick={handleRefresh} type="button" aria-label="Actualizar">
            <FontAwesomeIcon className={loading ? 'spin' : ''} icon={faRefresh} />
          </button>
          <button className="icon-button" onClick={() => setSettingsOpen(true)} type="button" aria-label="Configurar API">
            <FontAwesomeIcon icon={faGear} />
          </button>
        </div>
      </header>

      {error ? (
        <div className="alert-strip">
          <FontAwesomeIcon icon={faBell} />
          <span>{error}</span>
        </div>
      ) : null}

      <main className="dashboard-layout">
        <aside className="sidebar-stack">
          <DeviceList
            devices={devices}
            selectedId={selectedDeviceId}
            onSelect={handleSelectDevice}
            query={query}
            onQueryChange={setQuery}
          />
        </aside>

        <section className="workspace">
          <ModuleNav activeSection={activeSection} onChange={setActiveSection} />
          <section className="module-content">{renderActiveSection()}</section>
        </section>
      </main>

      {settingsOpen ? (
        <div className="modal-backdrop" role="presentation">
          <form className="settings-dialog" onSubmit={handleSaveSettings}>
            <div className="section-heading">
              <div>
                <span>Conexion</span>
                <strong>Fuente de datos</strong>
              </div>
              <button className="icon-button" onClick={() => setSettingsOpen(false)} type="button" aria-label="Cerrar">
                x
              </button>
            </div>

            <label className="field">
              <span>URL base de APIRuminal</span>
              <input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} />
            </label>

            <label className="field">
              <span>Dashboard key opcional</span>
              <input
                aria-label="Dashboard key"
                value={dashboardKey}
                onChange={(event) => setDashboardKey(event.target.value)}
                type="password"
              />
            </label>

            <label className="toggle-row">
              <span>
                <strong>Modo local</strong>
                <small>Usa una fuente local de datos para operar sin conexion al API.</small>
              </span>
              <input
                checked={demoMode}
                onChange={(event) => setDemoMode(event.target.checked)}
                type="checkbox"
              />
            </label>

            <label className="field">
              <span>Limite de historial</span>
              <select value={historyLimit} onChange={(event) => setHistoryLimit(Number(event.target.value))}>
                <option value="50">50 registros</option>
                <option value="120">120 registros</option>
                <option value="250">250 registros</option>
                <option value="500">500 registros</option>
              </select>
            </label>

            <label className="field">
              <span>Modelo de Ollama</span>
              <select
                disabled={loadingOllamaModels}
                onChange={(event) => setOllamaModel(event.target.value)}
                value={ollamaModel}
              >
                <option value="">Predeterminado del API</option>
                {loadingOllamaModels ? (
                  <option value="" disabled>Cargando modelos...</option>
                ) : null}
                {!loadingOllamaModels && !ollamaModels.length ? (
                  <option value="" disabled>No hay modelos detectados</option>
                ) : null}
                {ollamaModels.map((model) => (
                  <option key={model} value={model}>{model}</option>
                ))}
              </select>
              <small>
                {loadingOllamaModels
                  ? 'Cargando modelos locales...'
                  : 'Modelos instalados en Ollama disponibles para el asistente.'}
              </small>
            </label>

            <div className="dialog-actions">
              <button className="ghost-button" onClick={() => setSettingsOpen(false)} type="button">
                Cancelar
              </button>
              <button className="primary-button" type="submit">
                Guardar
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <AssistantPanel
        api={api}
        deviceId={selectedDeviceId}
        historyLimit={historyLimit}
        model={ollamaModel}
        onClose={() => setAssistantOpen(false)}
        onToggle={() => setAssistantOpen((value) => !value)}
        open={assistantOpen}
      />
    </div>
  );
}

export default App;
