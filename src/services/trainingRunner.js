const { spawn } = require('node:child_process');
const path = require('node:path');
const { buildTrainingStatus } = require('./trainingStatus');

const OUTPUT_LIMIT = 12000;
const DEFAULT_API_URL = 'https://api.monitorruminal.com';

let activeTraining = null;

function appendOutput(current, chunk) {
  const next = `${current}${chunk}`;

  if (next.length <= OUTPUT_LIMIT) {
    return next;
  }

  return next.slice(next.length - OUTPUT_LIMIT);
}

function runCommand({ title, command, args, cwd, env }) {
  const startedAt = new Date();

  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const child = spawn(command, args, {
      cwd,
      env,
      shell: false,
      windowsHide: true
    });

    child.stdout.on('data', (chunk) => {
      stdout = appendOutput(stdout, chunk.toString());
    });

    child.stderr.on('data', (chunk) => {
      stderr = appendOutput(stderr, chunk.toString());
    });

    child.on('error', (error) => {
      error.expose = true;
      error.step = title;
      reject(error);
    });

    child.on('close', (code) => {
      const finishedAt = new Date();
      const step = {
        title,
        command,
        args,
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        exitCode: code,
        stdout,
        stderr
      };

      if (code !== 0) {
        const error = new Error(stderr.trim() || stdout.trim() || `${title} fallo con codigo ${code}`);
        error.statusCode = 500;
        error.expose = true;
        error.step = title;
        error.stepResult = step;
        reject(error);
        return;
      }

      resolve(step);
    });
  });
}

function readPositiveInteger(value, fallback) {
  const number = Number(value);

  return Number.isInteger(number) && number > 0 ? number : fallback;
}

function readDecimal(value, fallback) {
  const number = Number(value);

  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function normalizeSource(value) {
  const source = String(value || '').trim().toLowerCase();

  if (source === 'postgres' || source === 'api') {
    return source;
  }

  return 'postgres';
}

function buildPipelineOptions(options = {}) {
  const source = normalizeSource(
    options.source ?? process.env.TRAINING_DATASET_SOURCE ?? process.env.DATASET_SOURCE
  );

  return {
    source,
    apiUrl: options.apiUrl || process.env.DATASET_API_URL || DEFAULT_API_URL,
    limitPerDevice: readPositiveInteger(
      options.limitPerDevice ?? process.env.TRAINING_LIMIT_PER_DEVICE,
      5000
    ),
    windowSeconds: readPositiveInteger(
      options.windowSeconds ?? process.env.DATASET_WINDOW_SECONDS,
      60
    ),
    minRecordsPerWindow: readPositiveInteger(
      options.minRecordsPerWindow ?? process.env.DATASET_MIN_RECORDS_PER_WINDOW,
      20
    ),
    confidenceThreshold: readDecimal(
      options.confidenceThreshold ?? process.env.DATASET_CONFIDENCE_THRESHOLD,
      0.65
    )
  };
}

function buildTrainingSteps({ workspace, pythonBin, pipelineOptions }) {
  const labelsPath = 'dataset/output/suggested-labels.json';
  const validationPath = 'dataset/output/suggested-validation-report.json';
  const featuresPath = 'dataset/output/suggested-features.json';
  const featuresCsvPath = 'dataset/output/suggested-features.csv';
  const modelPath = 'models/ruminal_model.json';
  const anomalyPath = 'models/anomaly_model.json';
  const metricsPath = 'models/metrics.json';
  const supervisedModelsPath = 'models/supervised_models.pkl';
  const datasetBaseArgs = [
    '--source',
    pipelineOptions.source,
    '--limit-per-device',
    String(pipelineOptions.limitPerDevice)
  ];

  if (pipelineOptions.source === 'api') {
    datasetBaseArgs.push('--api-url', pipelineOptions.apiUrl);
  }

  return [
    {
      title: 'Leer base de datos y generar etiquetas',
      command: process.execPath,
      args: [
        'scripts/dataset.js',
        'suggest-labels',
        ...datasetBaseArgs,
        '--out',
        labelsPath,
        '--window-seconds',
        String(pipelineOptions.windowSeconds),
        '--min-records-per-window',
        String(pipelineOptions.minRecordsPerWindow),
        '--confidence-threshold',
        String(pipelineOptions.confidenceThreshold)
      ]
    },
    {
      title: 'Validar dataset',
      command: process.execPath,
      args: [
        'scripts/dataset.js',
        'validate',
        ...datasetBaseArgs,
        '--labels',
        labelsPath,
        '--out',
        validationPath
      ]
    },
    {
      title: 'Generar features de entrenamiento',
      command: process.execPath,
      args: [
        'scripts/dataset.js',
        'features',
        ...datasetBaseArgs,
        '--labels',
        labelsPath,
        '--window-seconds',
        String(pipelineOptions.windowSeconds),
        '--min-records-per-window',
        String(pipelineOptions.minRecordsPerWindow),
        '--out',
        featuresPath,
        '--csv-out',
        featuresCsvPath
      ]
    },
    {
      title: 'Entrenar modelo',
      command: pythonBin,
      args: [
        'ml/train_model.py',
        '--input',
        featuresCsvPath,
        '--model-out',
        modelPath,
        '--anomaly-out',
        anomalyPath,
        '--metrics-out',
        metricsPath,
        '--all-models-out',
        supervisedModelsPath
      ]
    }
  ].map((step) => ({
    ...step,
    cwd: workspace
  }));
}

async function runTraining(options = {}) {
  const startedAt = new Date();
  const workspace = path.resolve(process.cwd());
  const pythonBin = process.env.PYTHON_BIN || process.env.PYTHON || 'python';
  const pipelineOptions = buildPipelineOptions(options);
  const env = {
    ...process.env,
    DATASET_SOURCE: pipelineOptions.source,
    DATASET_API_URL: pipelineOptions.apiUrl
  };
  const steps = [];

  for (const step of buildTrainingSteps({ workspace, pythonBin, pipelineOptions })) {
    steps.push(await runCommand({
      ...step,
      env
    }));
  }

  const finishedAt = new Date();

  return {
    status: 'ok',
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    source: pipelineOptions.source,
    options: pipelineOptions,
    steps,
    trainingStatus: buildTrainingStatus()
  };
}

function createConflictError() {
  const error = new Error('Ya hay un entrenamiento en proceso');
  error.statusCode = 409;
  error.code = 'training_in_progress';
  return error;
}

function runTrainingPipeline(options = {}) {
  if (activeTraining) {
    throw createConflictError();
  }

  activeTraining = runTraining(options)
    .finally(() => {
      activeTraining = null;
    });

  return activeTraining;
}

module.exports = {
  runTrainingPipeline
};
