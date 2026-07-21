const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_FILES = {
  suggestedLabels: path.join('dataset', 'output', 'suggested-labels.json'),
  suggestedFeatures: path.join('dataset', 'output', 'suggested-features.json'),
  suggestedFeaturesCsv: path.join('dataset', 'output', 'suggested-features.csv'),
  validationReport: path.join('dataset', 'output', 'suggested-validation-report.json'),
  model: path.join('models', 'ruminal_model.json'),
  anomalyModel: path.join('models', 'anomaly_model.json'),
  supervisedModels: path.join('models', 'supervised_models.pkl'),
  metrics: path.join('models', 'metrics.json')
};

function readJsonIfExists(relativePath) {
  const absolutePath = path.resolve(process.cwd(), relativePath);

  if (!fs.existsSync(absolutePath)) {
    return {
      exists: false,
      path: relativePath
    };
  }

  const stat = fs.statSync(absolutePath);

  try {
    return {
      exists: true,
      path: relativePath,
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
      data: JSON.parse(fs.readFileSync(absolutePath, 'utf8'))
    };
  } catch (error) {
    return {
      exists: true,
      path: relativePath,
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
      parseError: error.message
    };
  }
}

function fileStatus(relativePath) {
  const absolutePath = path.resolve(process.cwd(), relativePath);

  if (!fs.existsSync(absolutePath)) {
    return {
      exists: false,
      path: relativePath
    };
  }

  const stat = fs.statSync(absolutePath);

  return {
    exists: true,
    path: relativePath,
    size: stat.size,
    updatedAt: stat.mtime.toISOString()
  };
}

function labelsFromObject(value) {
  return value && typeof value === 'object' ? value : {};
}

function buildTrainingStatus() {
  const suggestedLabels = readJsonIfExists(DEFAULT_FILES.suggestedLabels);
  const suggestedFeatures = readJsonIfExists(DEFAULT_FILES.suggestedFeatures);
  const validationReport = readJsonIfExists(DEFAULT_FILES.validationReport);
  const suggestedFeaturesCsv = fileStatus(DEFAULT_FILES.suggestedFeaturesCsv);
  const model = readJsonIfExists(process.env.ML_MODEL_PATH || DEFAULT_FILES.model);
  const anomalyModel = readJsonIfExists(process.env.ANOMALY_MODEL_PATH || DEFAULT_FILES.anomalyModel);
  const supervisedModels = fileStatus(process.env.SUPERVISED_MODELS_PATH || DEFAULT_FILES.supervisedModels);
  const metrics = readJsonIfExists(DEFAULT_FILES.metrics);
  const featureRows = suggestedFeatures.data?.totalFeatureRows || 0;
  const modelReady = model.exists && !model.parseError;
  const anomalyReady = anomalyModel.exists && !anomalyModel.parseError;
  const supervisedModelsReady = supervisedModels.exists;
  const featuresReady = suggestedFeatures.exists && suggestedFeaturesCsv.exists && featureRows > 0;

  return {
    status: 'ok',
    generatedAt: new Date().toISOString(),
    readyForManualTraining: featuresReady,
    modelReady,
    anomalyReady,
    supervisedModelsReady,
    nextStep: modelReady
      ? 'model_available'
      : featuresReady
        ? 'run_manual_training'
        : 'prepare_features',
    dataset: {
      labelsFile: {
        exists: suggestedLabels.exists,
        path: suggestedLabels.path,
        updatedAt: suggestedLabels.updatedAt || null,
        labelType: suggestedLabels.data?.labelType || null,
        totalInputRecords: suggestedLabels.data?.totalInputRecords || 0,
        trainingReadySegments: suggestedLabels.data?.trainingReadySegments || 0,
        labels: labelsFromObject(suggestedLabels.data?.labels)
      },
      validation: {
        exists: validationReport.exists,
        path: validationReport.path,
        updatedAt: validationReport.updatedAt || null,
        totalRecords: validationReport.data?.totalRecords || 0,
        labeledRecords: validationReport.data?.labeledRecords || 0,
        unlabeledRecords: validationReport.data?.unlabeledRecords || 0,
        totalGroups: validationReport.data?.totalGroups || 0,
        passedGroups: validationReport.data?.passedGroups || 0,
        failedGroups: validationReport.data?.failedGroups || 0,
        accuracy: validationReport.data?.accuracy ?? null
      },
      features: {
        exists: suggestedFeatures.exists,
        csvExists: suggestedFeaturesCsv.exists,
        path: suggestedFeatures.path,
        csvPath: suggestedFeaturesCsv.path,
        updatedAt: suggestedFeatures.updatedAt || suggestedFeaturesCsv.updatedAt || null,
        totalFeatureRows: featureRows,
        labels: labelsFromObject(suggestedFeatures.data?.labels)
      }
    },
    model: {
      exists: model.exists,
      path: model.path,
      updatedAt: model.updatedAt || null,
      modelType: model.data?.modelType || null,
      modelVersion: model.data?.modelVersion || null,
      classes: Array.isArray(model.data?.classes) ? model.data.classes : [],
      metrics: model.data?.metrics || null
    },
    anomalyModel: {
      exists: anomalyModel.exists,
      path: anomalyModel.path,
      updatedAt: anomalyModel.updatedAt || null,
      modelType: anomalyModel.data?.modelType || null,
      modelVersion: anomalyModel.data?.modelVersion || null,
      contamination: anomalyModel.data?.contamination ?? null,
      metrics: anomalyModel.data?.metrics || null
    },
    supervisedModels: {
      exists: supervisedModels.exists,
      path: supervisedModels.path,
      updatedAt: supervisedModels.updatedAt || null,
      size: supervisedModels.size || null
    },
    metrics: {
      exists: metrics.exists,
      path: metrics.path,
      updatedAt: metrics.updatedAt || null,
      splitMode: metrics.data?.splitMode || null,
      trainRows: metrics.data?.trainRows || 0,
      testRows: metrics.data?.testRows || 0,
      selectedPortableModel: metrics.data?.selectedPortableModel || null,
      classDistribution: metrics.data?.classDistribution || {},
      models: metrics.data?.models || {}
    },
    commands: {
      prepare: 'npm run ml:prepare',
      train: 'npm run ml:train -- --input dataset/output/suggested-features.csv'
    }
  };
}

module.exports = {
  buildTrainingStatus
};
