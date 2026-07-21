const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { buildFeatureMap } = require('./mlModel');

const DEFAULT_MODELS_PATH = path.join('models', 'supervised_models.pkl');

function resolveModelsPath() {
  return path.resolve(process.cwd(), process.env.SUPERVISED_MODELS_PATH || DEFAULT_MODELS_PATH);
}

function pythonBin() {
  return process.env.PYTHON_BIN || process.env.PYTHON || 'python';
}

function runPythonPrediction(features) {
  const modelsPath = resolveModelsPath();

  if (!fs.existsSync(modelsPath)) {
    return Promise.resolve({
      status: 'model_comparison_not_found',
      enabled: false,
      modelPath: modelsPath
    });
  }

  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const child = spawn(pythonBin(), [
      'ml/predict_models.py',
      '--models',
      modelsPath
    ], {
      cwd: process.cwd(),
      shell: false,
      windowsHide: true
    });

    const timeout = setTimeout(() => {
      child.kill();
      const error = new Error('La comparacion de modelos tardo demasiado');
      error.statusCode = 504;
      error.expose = true;
      reject(error);
    }, Number(process.env.MODEL_COMPARISON_TIMEOUT_MS || 20000));

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (error) => {
      clearTimeout(timeout);
      error.expose = true;
      reject(error);
    });

    child.on('close', (code) => {
      clearTimeout(timeout);

      if (code !== 0) {
        const error = new Error(stderr.trim() || stdout.trim() || `Comparacion de modelos fallo con codigo ${code}`);
        error.statusCode = 500;
        error.expose = true;
        reject(error);
        return;
      }

      try {
        const payload = JSON.parse(stdout);
        resolve({
          enabled: payload.status === 'ok',
          modelPath: modelsPath,
          ...payload
        });
      } catch (error) {
        error.message = `Respuesta invalida del comparador de modelos: ${error.message}`;
        error.statusCode = 500;
        error.expose = true;
        reject(error);
      }
    });

    child.stdin.end(JSON.stringify({ features }));
  });
}

async function compareSupervisedModels(analysis) {
  const features = buildFeatureMap(analysis);

  try {
    return await runPythonPrediction(features);
  } catch (error) {
    return {
      status: 'model_comparison_error',
      enabled: false,
      message: error.message
    };
  }
}

module.exports = {
  compareSupervisedModels
};
