import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faChartPie,
  faCircleNodes,
  faDatabase,
  faFileLines,
  faPaperPlane,
  faTriangleExclamation
} from '@fortawesome/free-solid-svg-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { closeLoadingAlert, showErrorAlert, showLoadingAlert, showSuccessAlert } from '../lib/alerts';
import { formatDateTime, formatMetric, getDeviceId, getDeviceLabel } from '../lib/telemetry';
import { StatusPill } from './StatusPill.jsx';

const REPORT_OPTIONS = [
  {
    id: 'general',
    label: 'Estado general del hato',
    request: 'Genera un reporte ejecutivo del hato con estado general, actividad, alertas y datos faltantes.'
  },
  {
    id: 'riesgo',
    label: 'Animales con prioridad',
    request: 'Identifica animales que requieren revision, explica por que y ordenalos por prioridad.'
  },
  {
    id: 'dataset',
    label: 'Dataset e IA',
    request: 'Evalua el estado del dataset, etiquetas, anomalias y preparacion para entrenamiento IA.'
  },
  {
    id: 'sensores',
    label: 'Calidad de sensores',
    request: 'Revisa calidad de datos, RSSI, temperatura, lecturas recientes y posibles problemas de captura.'
  }
];

function statusTone(record) {
  const temp = Number(record?.temperature);
  const roll = Math.abs(Number(record?.roll));

  if (Number.isFinite(temp) && (temp >= 39.5 || temp <= 37.5)) return 'warning';
  if (Number.isFinite(roll) && roll > 45) return 'critical';
  return 'normal';
}

function statusLabel(record) {
  const temp = Number(record?.temperature);
  const roll = Math.abs(Number(record?.roll));

  if (Number.isFinite(temp) && temp >= 39.5) return 'Temperatura alta';
  if (Number.isFinite(temp) && temp <= 37.5) return 'Temperatura baja';
  if (Number.isFinite(roll) && roll > 45) return 'Postura lateral';
  return 'Normal';
}

export function DataReporterPanel({ api }) {
  const [devices, setDevices] = useState([]);
  const [labels, setLabels] = useState(null);
  const [anomalies, setAnomalies] = useState(null);
  const [mlStatus, setMlStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reportType, setReportType] = useState(REPORT_OPTIONS[0].id);
  const [question, setQuestion] = useState('');
  const [report, setReport] = useState('');
  const [reportLoading, setReportLoading] = useState(false);

  const selectedReport = REPORT_OPTIONS.find((option) => option.id === reportType) || REPORT_OPTIONS[0];

  const summary = useMemo(() => {
    const withTemp = devices.filter((device) => Number.isFinite(Number(device.lastTelemetry?.temperature))).length;
    const withSignal = devices.filter((device) => Number.isFinite(Number(device.lastTelemetry?.rssi))).length;
    const priority = devices.filter((device) => statusTone(device.lastTelemetry) !== 'normal').length;

    return {
      total: devices.length,
      withTemp,
      withSignal,
      priority,
      anomalies: anomalies?.total || 0,
      labels: labels?.total || 0
    };
  }, [devices, labels, anomalies]);

  const loadData = useCallback(async () => {
    setLoading(true);

    try {
      const [devicePayload, anomalyPayload, labelPayload, statusPayload] = await Promise.all([
        api.devices(),
        api.aiAnomalies().catch(() => null),
        api.aiLabels().catch(() => null),
        api.mlStatus().catch(() => null)
      ]);

      setDevices(Array.isArray(devicePayload?.data) ? devicePayload.data : []);
      setAnomalies(anomalyPayload);
      setLabels(labelPayload);
      setMlStatus(statusPayload);
    } catch (error) {
      showErrorAlert('Error en datos', error.message || 'No se pudo cargar el reporteador');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function buildReportRequest() {
    const deviceContext = devices.slice(0, 40).map((device) => ({
      deviceId: getDeviceId(device),
      animal: getDeviceLabel(device),
      lastSeenAt: device.lastSeenAt,
      temperature: device.lastTelemetry?.temperature,
      magnitude: device.lastTelemetry?.magnitud,
      roll: device.lastTelemetry?.roll,
      rssi: device.lastTelemetry?.rssi,
      status: statusLabel(device.lastTelemetry)
    }));

    return [
      selectedReport.request,
      question ? `Pregunta adicional: ${question}` : 'Sin pregunta adicional.',
      `Resumen: ${JSON.stringify(summary)}`,
      `Estado IA: ${JSON.stringify({
        modelReady: mlStatus?.modelReady,
        anomalyReady: mlStatus?.anomalyReady,
        supervisedModelsReady: mlStatus?.supervisedModelsReady,
        metrics: mlStatus?.metrics
      })}`,
      `Dispositivos: ${JSON.stringify(deviceContext)}`,
      `Etiquetas: ${JSON.stringify(labels?.counts || {})}`,
      'Responde como reporte operativo claro, con hallazgos, prioridades y acciones sugeridas.'
    ].join('\n');
  }

  async function generateReport(event) {
    event.preventDefault();
    setReportLoading(true);
    showLoadingAlert('Generando reporte', 'Ollama esta analizando los datos generales...');

    try {
      const requestText = buildReportRequest();
      const payload = await api.assistantGlobal({
        question: requestText,
        extraContext: [
          {
            id: 'reporteador-datos',
            title: selectedReport.label,
            content: requestText
          }
        ]
      });

      setReport(payload?.assistant?.answer || 'No se genero reporte.');
      closeLoadingAlert();
      showSuccessAlert('Reporte generado', selectedReport.label);
    } catch (error) {
      closeLoadingAlert();
      showErrorAlert('Error en reporte', error.message || 'No se pudo generar el reporte');
    } finally {
      setReportLoading(false);
    }
  }

  return (
    <article className="data-reporter-card">
      <div className="section-heading">
        <div>
          <span>Datos</span>
          <strong>Reporteador impulsado por IA</strong>
        </div>
        <button className="ghost-button" disabled={loading} onClick={loadData} type="button">
          <FontAwesomeIcon className={loading ? 'spin' : ''} icon={faCircleNodes} />
          Actualizar datos
        </button>
      </div>

      <div className="data-reporter-summary">
        <div>
          <FontAwesomeIcon icon={faDatabase} />
          <span>Dispositivos</span>
          <strong>{summary.total}</strong>
        </div>
        <div>
          <FontAwesomeIcon icon={faChartPie} />
          <span>Con telemetria util</span>
          <strong>{summary.withTemp}/{summary.total}</strong>
        </div>
        <div>
          <FontAwesomeIcon icon={faTriangleExclamation} />
          <span>Prioridad</span>
          <strong>{summary.priority}</strong>
        </div>
        <div>
          <FontAwesomeIcon icon={faFileLines} />
          <span>Etiquetas IA</span>
          <strong>{summary.labels}</strong>
        </div>
      </div>

      <form className="data-reporter-form" onSubmit={generateReport}>
        <label className="field">
          <span>Tipo de reporte</span>
          <select value={reportType} onChange={(event) => setReportType(event.target.value)}>
            {REPORT_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Pregunta libre</span>
          <input
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ej. que animales debo revisar primero"
            value={question}
          />
        </label>
        <button className="primary-button" disabled={reportLoading} type="submit">
          <FontAwesomeIcon icon={faPaperPlane} />
          {reportLoading ? 'Generando' : 'Generar reporte'}
        </button>
      </form>

      {report ? (
        <div className="data-report-output">
          <span>{selectedReport.label}</span>
          <p>{report}</p>
        </div>
      ) : null}

      <div className="table-wrap data-reporter-table">
        <table>
          <thead>
            <tr>
              <th>Animal</th>
              <th>Dispositivo</th>
              <th>Ultima lectura</th>
              <th>Temp.</th>
              <th>Magnitud</th>
              <th>RSSI</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {devices.length ? devices.map((device) => {
              const record = device.lastTelemetry || {};

              return (
                <tr key={getDeviceId(device)}>
                  <td>{getDeviceLabel(device)}</td>
                  <td>{getDeviceId(device)}</td>
                  <td>{formatDateTime(device.lastSeenAt || record.receivedAt)}</td>
                  <td>{formatMetric(record.temperature, 1, ' C')}</td>
                  <td>{formatMetric(record.magnitud, 2)}</td>
                  <td>{formatMetric(record.rssi, 0, ' dBm')}</td>
                  <td>
                    <StatusPill tone={statusTone(record)}>{statusLabel(record)}</StatusPill>
                  </td>
                </tr>
              );
            }) : (
              <tr>
                <td colSpan="7">Sin dispositivos para reportar.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </article>
  );
}
