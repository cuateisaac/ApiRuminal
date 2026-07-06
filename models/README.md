# APIRuminal models

This directory is the default destination for trained ML artifacts.

Expected generated files:

- `ruminal_model.json`: portable model loaded by the Node.js API.
- `anomaly_model.json`: portable Isolation Forest model loaded by the Node.js API.
- `metrics.json`: training and evaluation metrics.

Generate them only after the feature dataset is ready:

```bash
python ml/train_model.py --input dataset/output/features.csv --model-out models/ruminal_model.json --anomaly-out models/anomaly_model.json --metrics-out models/metrics.json
```
