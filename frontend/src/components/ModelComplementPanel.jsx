import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBrain, faPaperPlane, faRotate } from '@fortawesome/free-solid-svg-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StatusPill } from './StatusPill.jsx';

const MODEL_INFO = [
  {
    id: 'decision_tree',
    name: 'Arbol de decision',
    role: 'Modelo interpretable',
    utility: 'Explica la clasificacion con reglas simples y se exporta al API.'
  },
  {
    id: 'random_forest',
    name: 'Random Forest',
    role: 'Ensamble estable',
    utility: 'Promedia varios arboles para reducir decisiones aisladas.'
  },
  {
    id: 'svm',
    name: 'SVM',
    role: 'Separacion de clases',
    utility: 'Contrasta si las ventanas quedan separadas en el espacio de features.'
  },
  {
    id: 'knn',
    name: 'k-NN',
    role: 'Similitud historica',
    utility: 'Compara la ventana contra casos parecidos del dataset.'
  }
];

function percent(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `${(number * 100).toFixed(1)}%` : 'N/D';
}

function metricValue(evaluation, key) {
  return evaluation?.[key] ?? evaluation?.[key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)];
}

function modelMetrics({ modelId, evaluations, selected, activeMetrics }) {
  if (evaluations[modelId]) return evaluations[modelId];
  if (selected === modelId && activeMetrics) return activeMetrics;
  return null;
}

function localInterpretation({ rows, selected, metrics }) {
  const active = rows.find((row) => row.active);
  const weak = rows.filter((row) => Number(row.f1Macro) < 0.75);

  return [
    `Lectura general: ${active?.name || selected || 'el modelo activo'} es el modelo operativo del API, mientras los demas sirven para comparar estabilidad.`,
    '',
    `Dataset: ${metrics?.trainRows || 0} ventanas de entrenamiento, distribuidas como ${JSON.stringify(metrics?.classDistribution || {})}.`,
    '',
    'Uso de los modelos: Decision Tree aporta explicabilidad, Random Forest confirma estabilidad, SVM revisa separacion entre clases y k-NN valida similitud con casos previos.',
    weak.length
      ? `Atencion: ${weak.map((row) => row.name).join(', ')} muestra F1 menor; si difiere del consenso, esa ventana conviene revisarla y etiquetarla.`
      : 'Si los modelos coinciden, la clasificacion es mas confiable; si difieren, la ventana debe revisarse antes de usarla como nueva etiqueta.'
  ].join('\n');
}

function interpretationBlocks(value) {
  return String(value || '')
    .split(/\n{2,}|\n(?=[A-ZÁÉÍÓÚÑ][^:\n]{2,40}:)/)
    .map((block) => block.trim())
    .filter(Boolean);
}

export function ModelComplementPanel({ api, status }) {
  const [interpretation, setInterpretation] = useState('');
  const [loadingInterpretation, setLoadingInterpretation] = useState(false);
  const metrics = status?.metrics || null;
  const evaluations = useMemo(() => metrics?.models || {}, [metrics]);
  const selected = metrics?.selectedPortableModel || status?.model?.modelType || '';
  const activeMetrics = status?.model?.metrics || null;

  const rows = useMemo(() => MODEL_INFO.map((model) => {
    const evaluation = modelMetrics({
      modelId: model.id,
      evaluations,
      selected,
      activeMetrics
    });

    return {
      ...model,
      active: selected === model.id,
      accuracy: metricValue(evaluation, 'accuracy'),
      precisionMacro: metricValue(evaluation, 'precisionMacro'),
      recallMacro: metricValue(evaluation, 'recallMacro'),
      f1Macro: metricValue(evaluation, 'f1Macro')
    };
  }), [activeMetrics, evaluations, selected]);

  const interpretationKey = useMemo(() => [
    metrics?.updatedAt || '',
    status?.model?.updatedAt || '',
    status?.supervisedModels?.updatedAt || '',
    status?.supervisedModelsReady ? 'ready' : 'pending'
  ].join('|'), [metrics, status]);

  const requestInterpretation = useCallback(async () => {
    if (!api || !status) return;

    setLoadingInterpretation(true);

    try {
      if (typeof api.modelInterpretation !== 'function') {
        setInterpretation(localInterpretation({ rows, selected, metrics }));
        return;
      }

      const payload = await api.modelInterpretation({
        trainingStatus: {
          modelReady: status.modelReady,
          anomalyReady: status.anomalyReady,
          supervisedModelsReady: status.supervisedModelsReady,
          splitMode: metrics?.splitMode,
          trainRows: metrics?.trainRows,
          testRows: metrics?.testRows,
          selectedPortableModel: selected,
          classDistribution: metrics?.classDistribution || {}
        },
        models: rows.map((row) => ({
          model: row.id,
          name: row.name,
          role: row.role,
          active: row.active,
          accuracy: row.accuracy,
          precisionMacro: row.precisionMacro,
          recallMacro: row.recallMacro,
          f1Macro: row.f1Macro
        }))
      });

      setInterpretation(payload?.interpretation?.answer || localInterpretation({ rows, selected, metrics }));
    } catch {
      setInterpretation(localInterpretation({ rows, selected, metrics }));
    } finally {
      setLoadingInterpretation(false);
    }
  }, [api, metrics, rows, selected, status]);

  useEffect(() => {
    setInterpretation('');
    requestInterpretation();
  }, [interpretationKey, requestInterpretation]);

  return (
    <article className="model-complement-card">
      <div className="section-heading">
        <div>
          <span>Comparacion academica</span>
          <strong>Modelos supervisados</strong>
        </div>
        <div className="model-complement-actions">
          <StatusPill tone={status?.supervisedModelsReady ? 'normal' : 'warning'}>
            {status?.supervisedModelsReady ? 'Disponible' : 'Requiere entrenamiento'}
          </StatusPill>
          <button className="ghost-button" disabled={loadingInterpretation} onClick={requestInterpretation} type="button">
            <FontAwesomeIcon className={loadingInterpretation ? 'spin' : ''} icon={loadingInterpretation ? faRotate : faPaperPlane} />
            Interpretar
          </button>
        </div>
      </div>

      <div className="model-overview-grid" aria-label="Resumen de modelos supervisados">
        <div className="model-overview-item">
          <span>Modelo operativo</span>
          <strong>{rows.find((row) => row.active)?.name || 'Sin modelo'}</strong>
        </div>
        <div className="model-overview-item">
          <span>Ventanas</span>
          <strong>{metrics?.trainRows || 0}</strong>
        </div>
        <div className="model-overview-item">
          <span>Modo de evaluacion</span>
          <strong>{metrics?.splitMode || 'N/D'}</strong>
        </div>
        <div className="model-overview-item">
          <span>Comparacion</span>
          <strong>{status?.supervisedModelsReady ? '4 modelos' : 'No disponible'}</strong>
        </div>
      </div>

      <div className="table-wrap model-complement-table">
        <table>
          <thead>
            <tr>
              <th>Modelo</th>
              <th>Uso</th>
              <th>Accuracy</th>
              <th>Precision</th>
              <th>Recall</th>
              <th>F1 macro</th>
              <th>Rol</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="model-name-cell">
                  <strong>{row.name}</strong>
                  <span>{row.utility}</span>
                </td>
                <td>
                  <StatusPill tone={row.active ? 'normal' : 'muted'}>
                    {row.active ? 'Activo' : 'Comparativo'}
                  </StatusPill>
                </td>
                <td>{percent(row.accuracy)}</td>
                <td>{percent(row.precisionMacro)}</td>
                <td>{percent(row.recallMacro)}</td>
                <td>{percent(row.f1Macro)}</td>
                <td>{row.role}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="model-interpretation-card">
        <div className="model-interpretation-heading">
          <FontAwesomeIcon icon={faBrain} />
          <span>Interpretacion automatica</span>
        </div>
        <div className="model-interpretation-body">
          {loadingInterpretation ? (
            <p>Generando interpretacion de modelos...</p>
          ) : interpretationBlocks(interpretation || 'Sin interpretacion disponible.').map((block, index) => (
            <p key={`${block.slice(0, 24)}-${index}`}>{block}</p>
          ))}
        </div>
      </div>
    </article>
  );
}
