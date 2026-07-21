import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCircleNodes,
  faEye,
  faFloppyDisk,
  faMagnifyingGlassChart,
  faPaperPlane,
  faTags,
  faXmark
} from '@fortawesome/free-solid-svg-icons';
import { useCallback, useEffect, useState } from 'react';
import { closeLoadingAlert, showErrorAlert, showLoadingAlert, showSuccessAlert } from '../lib/alerts';
import { formatDateTime } from '../lib/telemetry';
import { StatusPill } from './StatusPill.jsx';

const LABEL_NAMES = {
  NORMAL: 'Normal',
  INACTIVA: 'Baja actividad',
  POSIBLE_POSTRACION: 'Riesgo de postracion',
  TEMPERATURA_ALTA: 'Temperatura alta',
  TEMPERATURA_BAJA: 'Temperatura baja',
  POSTURA_ANOMALA: 'Postura anormal',
  ANOMALIA_ATIPICA: 'Comportamiento atipico'
};

function labelName(value) {
  return LABEL_NAMES[value] || value || 'Sin etiqueta';
}

function confidenceText(candidate) {
  const anomaly = candidate?.anomaly;

  if (anomaly?.status === 'ok') {
    return `${anomaly.isAnomaly ? 'Atipico' : 'Normal'} / nivel ${anomaly.severity || 'normal'}`;
  }

  return 'Sintoma fuera de rango';
}

function countText(counts = {}) {
  const entries = Object.entries(counts);

  if (!entries.length) {
    return 'Sin etiquetas guardadas';
  }

  return entries.map(([label, count]) => `${labelName(label)}: ${count}`).join(' / ');
}

function initialLabel(candidate) {
  return labelName(candidate?.suggestedLabel || 'ANOMALIA_ATIPICA');
}

function deviceIdFromDevice(device) {
  return device?.deviceId || device?.id || '';
}

function buildCandidateFromAnalysis(device, analysis) {
  const deviceId = deviceIdFromDevice(device);
  const anomaly = analysis?.anomalyDetection;
  const indicators = analysis?.indicators || {};
  const summary = analysis?.mlFeatures?.summary || {};
  const hasAnomaly = anomaly?.status === 'ok' && anomaly.isAnomaly === true;
  const hasHighTemperature = Number(indicators.porcentajeFiebre || 0) >= 30;
  const hasLowTemperature = Number(indicators.porcentajeHipotermia || 0) >= 30;

  if (!deviceId || (!hasAnomaly && !hasHighTemperature && !hasLowTemperature)) {
    return null;
  }

  const startAt = summary.startAt || device.lastTelemetry?.receivedAt || device.lastSeenAt;
  const endAt = summary.endAt || device.lastTelemetry?.receivedAt || device.lastSeenAt;

  if (!startAt || !endAt) {
    return null;
  }

  let suggestedLabel = 'ANOMALIA_ATIPICA';

  if (hasHighTemperature) {
    suggestedLabel = 'TEMPERATURA_ALTA';
  } else if (hasLowTemperature) {
    suggestedLabel = 'TEMPERATURA_BAJA';
  } else if (Number(indicators.porcentajeAcostado || 0) >= 50) {
    suggestedLabel = 'POSTURA_ANOMALA';
  }

  return {
    id: `${deviceId}-${startAt}-${endAt}`,
    deviceId,
    animalId: device.animalId || device.lastTelemetry?.animalId || null,
    siniiga: device.siniiga || device.lastTelemetry?.siniiga || null,
    startAt,
    endAt,
    records: analysis?.total || 0,
    suggestedLabel,
    estado: analysis?.estado || 'SIN_DATOS',
    alertLevel: analysis?.alertLevel || 'warning',
    reasons: analysis?.reasons || [],
    indicators,
    anomaly: anomaly || null,
    latestRecord: device.lastTelemetry || null
  };
}

async function loadCompatibleAiData(api) {
  const devicesPayload = await api.devices();
  const devices = Array.isArray(devicesPayload?.data) ? devicesPayload.data.slice(0, 50) : [];
  const candidates = [];

  for (const device of devices) {
    const deviceId = deviceIdFromDevice(device);
    if (!deviceId) continue;

    const analysis = await api.analysis(deviceId, 120).catch(() => null);
    const candidate = buildCandidateFromAnalysis(device, analysis);

    if (candidate) {
      candidates.push(candidate);
    }
  }

  return {
    anomalies: {
      status: 'ok',
      total: candidates.length,
      savedLabels: {
        total: 0,
        counts: {}
      },
      compatibilityMode: true,
      data: candidates
    },
    labels: {
      status: 'ok',
      total: 0,
      counts: {},
      data: []
    }
  };
}

export function AiControlPanel({ api }) {
  const [anomalyPayload, setAnomalyPayload] = useState(null);
  const [labelPayload, setLabelPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [selectedLabels, setSelectedLabels] = useState({});
  const [detailCandidate, setDetailCandidate] = useState(null);
  const [detailRecords, setDetailRecords] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState('');
  const [aiSuggestionLoading, setAiSuggestionLoading] = useState(false);

  const anomalies = anomalyPayload?.data || [];
  const savedCounts = labelPayload?.counts || anomalyPayload?.savedLabels?.counts || {};

  const pendingCount = anomalies.length;

  const loadAiData = useCallback(async () => {
    setLoading(true);

    try {
      let anomalyData;
      let labelData;

      try {
        [anomalyData, labelData] = await Promise.all([
          api.aiAnomalies(),
          api.aiLabels()
        ]);
      } catch (routeError) {
        if (routeError.status !== 404) {
          throw routeError;
        }

        const compatibleData = await loadCompatibleAiData(api);
        anomalyData = compatibleData.anomalies;
        labelData = compatibleData.labels;
      }

      setAnomalyPayload(anomalyData);
      setLabelPayload(labelData);
      setSelectedLabels((current) => {
        const next = { ...current };
        (anomalyData?.data || []).forEach((candidate) => {
          if (!next[candidate.id]) {
            next[candidate.id] = initialLabel(candidate);
          }
        });
        return next;
      });
    } catch (error) {
      showErrorAlert('Error en control IA', error.message || 'No se pudieron cargar anomalias');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadAiData();
  }, [loadAiData]);

  async function saveLabel(candidate) {
    const estadoEsperado = String(selectedLabels[candidate.id] || '').trim();

    if (!estadoEsperado) {
      showErrorAlert('Etiqueta requerida', 'Escribe una etiqueta para guardar esta ventana.');
      return;
    }

    setSavingId(candidate.id);
    showLoadingAlert('Guardando etiqueta', 'Registrando la ventana para el siguiente entrenamiento...');

    try {
      await api.labelAnomaly({
        candidateId: candidate.id,
        deviceId: candidate.deviceId,
        startAt: candidate.startAt,
        endAt: candidate.endAt,
        estadoEsperado,
        suggestedLabel: candidate.suggestedLabel,
        indicators: candidate.indicators,
        anomaly: candidate.anomaly
      });
      closeLoadingAlert();
      showSuccessAlert('Etiqueta guardada', `${estadoEsperado} queda disponible para entrenamiento`);
      await loadAiData();
    } catch (error) {
      closeLoadingAlert();
      showErrorAlert(
        'No se guardo la etiqueta',
        error.status === 404
          ? 'La API activa todavia no tiene la ruta de etiquetado. Reinicia el backend actualizado.'
          : error.message || 'Intenta nuevamente'
      );
    } finally {
      setSavingId('');
    }
  }

  function recordsInCandidateWindow(records, candidate) {
    const start = new Date(candidate.startAt).getTime();
    const end = new Date(candidate.endAt).getTime();

    return records.filter((record) => {
      const time = new Date(record.receivedAt).getTime();

      return Number.isFinite(time) && time >= start && time <= end;
    });
  }

  function buildSuggestionRequest(candidate, records) {
    const sample = records.slice(0, 12).map((record) => ({
      receivedAt: record.receivedAt,
      temperature: record.temperature,
      magnitud: record.magnitud ?? record.magnitude,
      pitch: record.pitch,
      roll: record.roll,
      rssi: record.rssi
    }));

    return [
      'Analiza esta ventana atipica de monitoreo ruminal.',
      `Dispositivo: ${candidate.deviceId}`,
      `Animal: ${candidate.animalId || 'sin asignar'}`,
      `Periodo: ${candidate.startAt} a ${candidate.endAt}`,
      `Etiqueta sugerida por reglas: ${labelName(candidate.suggestedLabel)}`,
      `Estado: ${candidate.estado}`,
      `Razones: ${(candidate.reasons || []).join(' ') || 'sin razones'}`,
      `Indicadores: ${JSON.stringify(candidate.indicators || {})}`,
      `Detector de anomalias: ${JSON.stringify(candidate.anomaly || {})}`,
      `Registros de muestra: ${JSON.stringify(sample)}`,
      'Dame una sugerencia breve de que podria representar, que revisar en campo y que etiqueta humana podria usar para entrenar.'
    ].join('\n');
  }

  async function requestAiSuggestion(candidate, records) {
    setAiSuggestionLoading(true);
    setAiSuggestion('');

    try {
      const requestText = buildSuggestionRequest(candidate, records);
      let payload;

      try {
        payload = await api.assistantGlobal({
          question: requestText,
          deviceId: candidate.deviceId,
          extraContext: [
            {
              id: 'ventana-atipica',
              title: 'Ventana atipica seleccionada',
              content: requestText
            }
          ]
        });
      } catch (error) {
        if (error.status !== 404) {
          throw error;
        }

        payload = await api.assistant(candidate.deviceId, {
          question: requestText,
          limit: 120,
          history: []
        });
      }

      setAiSuggestion(payload?.assistant?.answer || 'No se genero sugerencia.');
    } catch (error) {
      setAiSuggestion(error.message || 'No se pudo consultar el asistente.');
    } finally {
      setAiSuggestionLoading(false);
    }
  }

  async function openDetail(candidate) {
    setDetailCandidate(candidate);
    setDetailRecords([]);
    setAiSuggestion('');
    setDetailLoading(true);

    try {
      const history = await api.history(candidate.deviceId, 500);
      const records = Array.isArray(history?.data) ? recordsInCandidateWindow(history.data, candidate) : [];
      const windowRecords = records.length ? records : candidate.latestRecord ? [candidate.latestRecord] : [];

      setDetailRecords(windowRecords);
      await requestAiSuggestion(candidate, windowRecords);
    } catch (error) {
      setAiSuggestion(error.message || 'No se pudo cargar el detalle.');
    } finally {
      setDetailLoading(false);
    }
  }

  function closeDetail() {
    setDetailCandidate(null);
    setDetailRecords([]);
    setAiSuggestion('');
    setDetailLoading(false);
    setAiSuggestionLoading(false);
  }

  return (
    <article className="ai-control-card">
      <div className="section-heading">
        <div>
          <span>Aprendizaje IA</span>
          <strong>Etiquetado de anomalias</strong>
        </div>
        <button className="ghost-button" disabled={loading} onClick={loadAiData} type="button">
          <FontAwesomeIcon className={loading ? 'spin' : ''} icon={faCircleNodes} />
          Actualizar
        </button>
      </div>

      <div className="ai-control-summary">
        <div>
          <FontAwesomeIcon icon={faMagnifyingGlassChart} />
          <span>Anomalias pendientes</span>
          <strong>{pendingCount}</strong>
          <small>Ventanas revisables por el detector</small>
        </div>
        <div>
          <FontAwesomeIcon icon={faTags} />
          <span>Etiquetas guardadas</span>
          <strong>{labelPayload?.total || anomalyPayload?.savedLabels?.total || 0}</strong>
          <small>{countText(savedCounts)}</small>
        </div>
      </div>

      {anomalyPayload?.compatibilityMode ? (
        <div className="anomaly-review-empty">
          La API activa todavia no tiene las rutas nuevas de etiquetado. La vista se calcula con lecturas actuales.
        </div>
      ) : null}

      <div className="anomaly-review-list">
        {anomalies.length ? anomalies.map((candidate) => (
          <section className="anomaly-review-item" key={candidate.id}>
            <div className="anomaly-review-main">
              <div>
                <span>{candidate.deviceId}</span>
                <strong>{labelName(candidate.suggestedLabel)}</strong>
                <p>{candidate.reasons?.[0] || confidenceText(candidate)}</p>
              </div>
              <StatusPill tone={candidate.alertLevel === 'critical' ? 'critical' : 'warning'}>
                {confidenceText(candidate)}
              </StatusPill>
            </div>

            <div className="anomaly-review-meta">
              <span>{formatDateTime(candidate.startAt)} - {formatDateTime(candidate.endAt)}</span>
              <span>{candidate.records} lecturas</span>
              <span>{candidate.animalId || 'Animal sin asignar'}</span>
            </div>

            <div className="anomaly-review-actions">
              <button className="ghost-button" onClick={() => openDetail(candidate)} type="button">
                <FontAwesomeIcon icon={faEye} />
                Ver detalle
              </button>
            </div>
          </section>
        )) : (
          <div className="anomaly-review-empty">
            No hay ventanas anomalas pendientes. Usa el simulador para generar temperatura alta, temperatura baja o comportamiento atipico.
          </div>
        )}
      </div>

      <datalist id="ai-label-suggestions">
        {Object.values(LABEL_NAMES).map((label) => (
          <option key={label} value={label} />
        ))}
      </datalist>

      {detailCandidate ? (
        <div className="modal-backdrop" role="presentation">
          <section className="anomaly-detail-dialog">
            <div className="section-heading">
              <div>
                <span>Detalle de ventana atipica</span>
                <strong>{detailCandidate.deviceId}</strong>
              </div>
              <button className="icon-button" onClick={closeDetail} type="button" aria-label="Cerrar detalle">
                <FontAwesomeIcon icon={faXmark} />
              </button>
            </div>

            <div className="anomaly-detail-grid">
              <div>
                <span>Periodo</span>
                <strong>{formatDateTime(detailCandidate.startAt)} - {formatDateTime(detailCandidate.endAt)}</strong>
              </div>
              <div>
                <span>Problema detectado</span>
                <strong>{detailCandidate.reasons?.[0] || confidenceText(detailCandidate)}</strong>
              </div>
              <div>
                <span>Etiqueta sugerida</span>
                <strong>{labelName(detailCandidate.suggestedLabel)}</strong>
              </div>
            </div>

            <div className="anomaly-suggestion-card">
              <div className="section-heading">
                <div>
                  <span>Sugerencia IA</span>
                  <strong>{aiSuggestionLoading ? 'Consultando asistente...' : 'Interpretacion preventiva'}</strong>
                </div>
                <button
                  className="ghost-button"
                  disabled={aiSuggestionLoading}
                  onClick={() => requestAiSuggestion(detailCandidate, detailRecords)}
                  type="button"
                >
                  <FontAwesomeIcon icon={faPaperPlane} />
                  Consultar
                </button>
              </div>
              <p>{aiSuggestion || 'Esperando sugerencia del asistente.'}</p>
            </div>

            <div className="anomaly-label-card">
              <label className="field">
                <span>Etiqueta libre para entrenamiento</span>
                <input
                  list="ai-label-suggestions"
                  placeholder="Ej. fiebre por estres, sensor suelto, golpe, celo"
                  value={selectedLabels[detailCandidate.id] || ''}
                  onChange={(event) => setSelectedLabels((current) => ({
                    ...current,
                    [detailCandidate.id]: event.target.value
                  }))}
                />
              </label>
              <button
                className="primary-button"
                disabled={savingId === detailCandidate.id}
                onClick={() => saveLabel(detailCandidate)}
                type="button"
              >
                <FontAwesomeIcon icon={faFloppyDisk} />
                Guardar etiqueta
              </button>
            </div>

            <div className="table-wrap anomaly-records-table">
              <table>
                <thead>
                  <tr>
                    <th>Hora</th>
                    <th>Temp.</th>
                    <th>Magnitud</th>
                    <th>Pitch</th>
                    <th>Roll</th>
                    <th>RSSI</th>
                  </tr>
                </thead>
                <tbody>
                  {detailRecords.length ? detailRecords.map((record, index) => (
                    <tr key={record.id || `${record.receivedAt}-${index}`}>
                      <td>{formatDateTime(record.receivedAt)}</td>
                      <td>{record.temperature ?? 'N/D'}</td>
                      <td>{record.magnitud ?? record.magnitude ?? 'N/D'}</td>
                      <td>{record.pitch ?? 'N/D'}</td>
                      <td>{record.roll ?? 'N/D'}</td>
                      <td>{record.rssi ?? 'N/D'}</td>
                    </tr>
                  )) : (
                    <tr>
                      <td colSpan="6">{detailLoading ? 'Cargando registros...' : 'Sin registros para esta ventana.'}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
    </article>
  );
}
