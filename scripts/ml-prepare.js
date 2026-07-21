#!/usr/bin/env node

const { spawnSync } = require('node:child_process');

const BASE_ARGS = [
  '--source',
  process.env.DATASET_SOURCE || process.env.TRAINING_DATASET_SOURCE || 'postgres',
  '--limit-per-device',
  process.env.DATASET_LIMIT_PER_DEVICE || '5000'
];

if (BASE_ARGS[1] === 'api') {
  BASE_ARGS.push('--api-url', process.env.DATASET_API_URL || 'https://api.monitorruminal.com');
}

function runStep(title, args) {
  console.log('');
  console.log(`== ${title} ==`);
  console.log(`node ${args.join(' ')}`);

  const result = spawnSync(process.execPath, args, {
    stdio: 'inherit',
    shell: false
  });

  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

runStep('1. Generar pre-etiquetas', [
  'scripts/dataset.js',
  'suggest-labels',
  ...BASE_ARGS,
  '--out',
  'dataset/output/suggested-labels.json',
  '--confidence-threshold',
  process.env.DATASET_CONFIDENCE_THRESHOLD || '0.65'
]);

runStep('2. Validar pre-etiquetas', [
  'scripts/dataset.js',
  'validate',
  ...BASE_ARGS,
  '--labels',
  'dataset/output/suggested-labels.json',
  '--out',
  'dataset/output/suggested-validation-report.json'
]);

runStep('3. Generar features para entrenamiento', [
  'scripts/dataset.js',
  'features',
  ...BASE_ARGS,
  '--labels',
  'dataset/output/suggested-labels.json',
  '--window-seconds',
  process.env.DATASET_WINDOW_SECONDS || '60',
  '--out',
  'dataset/output/suggested-features.json',
  '--csv-out',
  'dataset/output/suggested-features.csv'
]);

console.log('');
console.log('Preparacion terminada. Para entrenar manualmente ejecuta:');
console.log('npm run ml:train -- --input dataset/output/suggested-features.csv');
