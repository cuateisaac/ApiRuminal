#!/usr/bin/env python
from __future__ import annotations

import argparse
import json
import pickle
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier
from sklearn.ensemble import IsolationForest, RandomForestClassifier


FEATURE_COLUMNS = [
    "durationSeconds",
    "recordCount",
    "avgMagnitude",
    "magnitudeStdDev",
    "avgMovementIntensity",
    "avgTemperature",
    "minTemperature",
    "maxTemperature",
    "avgRollAbs",
    "maxRollAbs",
    "avgPitch",
    "feverPercent",
    "hypothermiaPercent",
    "temperatureRecords",
]
# Evita fuga de etiqueta: estas variables participan en el calculo de estadoEsperado.

TARGET_COLUMN = "estadoEsperado"
PORTABLE_MODELS = {"decision_tree", "random_forest"}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train APIRuminal ML models.")
    parser.add_argument("--input", default="dataset/output/features.csv", help="CSV de variables creado con dataset:features.")
    parser.add_argument("--model-out", default="models/ruminal_model.json", help="Portable JSON model for the API.")
    parser.add_argument("--anomaly-out", default="models/anomaly_model.json", help="Portable Isolation Forest JSON model.")
    parser.add_argument("--metrics-out", default="models/metrics.json", help="Training/evaluation metrics JSON.")
    parser.add_argument("--all-models-out", default="models/supervised_models.pkl", help="Serialized supervised models for comparison.")
    parser.add_argument("--test-size", type=float, default=0.30, help="Test split ratio.")
    parser.add_argument("--anomaly-contamination", type=float, default=0.15, help="Expected anomaly ratio for Isolation Forest.")
    parser.add_argument("--random-state", type=int, default=42, help="Reproducible random seed.")
    return parser.parse_args()


def load_features(input_path: str) -> tuple[pd.DataFrame, pd.Series]:
    data = pd.read_csv(input_path)

    missing = [column for column in [*FEATURE_COLUMNS, TARGET_COLUMN] if column not in data.columns]
    if missing:
      raise ValueError(f"Missing required columns: {', '.join(missing)}")

    data = data[data[TARGET_COLUMN].notna()].copy()
    data = data[data[TARGET_COLUMN] != "SIN_ETIQUETA"].copy()

    if data.empty:
        raise ValueError("No labeled rows available for training.")

    X = data[FEATURE_COLUMNS].apply(pd.to_numeric, errors="coerce")
    y = data[TARGET_COLUMN].astype(str)

    if y.nunique() < 2:
        raise ValueError("At least two classes are required to train a supervised model.")

    return X, y


def build_models(random_state: int, sample_count: int) -> dict[str, Pipeline]:
    numeric_preprocess = ColumnTransformer(
        transformers=[
            ("numeric", SimpleImputer(strategy="median"), FEATURE_COLUMNS),
        ],
        remainder="drop",
        verbose_feature_names_out=False,
    )
    scaled_preprocess = ColumnTransformer(
        transformers=[
            ("numeric", Pipeline([
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", StandardScaler()),
            ]), FEATURE_COLUMNS),
        ],
        remainder="drop",
        verbose_feature_names_out=False,
    )
    neighbors = max(1, min(5, sample_count - 1))

    return {
        "decision_tree": Pipeline([
            ("preprocess", numeric_preprocess),
            ("model", DecisionTreeClassifier(max_depth=5, random_state=random_state, class_weight="balanced")),
        ]),
        "random_forest": Pipeline([
            ("preprocess", numeric_preprocess),
            ("model", RandomForestClassifier(
                n_estimators=100,
                max_depth=6,
                random_state=random_state,
                class_weight="balanced",
            )),
        ]),
        "svm": Pipeline([
            ("preprocess", scaled_preprocess),
            ("model", SVC(kernel="rbf", probability=True, class_weight="balanced", random_state=random_state)),
        ]),
        "knn": Pipeline([
            ("preprocess", scaled_preprocess),
            ("model", KNeighborsClassifier(n_neighbors=neighbors)),
        ]),
    }


def can_stratify(y: pd.Series, test_size: float) -> bool:
    counts = y.value_counts()
    test_count = int(np.ceil(len(y) * test_size))
    train_count = len(y) - test_count

    return counts.min() >= 2 and test_count >= y.nunique() and train_count >= y.nunique()


def split_dataset(
    X: pd.DataFrame,
    y: pd.Series,
    test_size: float,
    random_state: int,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.Series, pd.Series, str]:
    if can_stratify(y, test_size):
        X_train, X_test, y_train, y_test = train_test_split(
            X,
            y,
            test_size=test_size,
            random_state=random_state,
            stratify=y,
        )
        return X_train, X_test, y_train, y_test, "stratified_holdout"

    return X, X, y, y, "training_resubstitution_small_dataset"


def evaluate_model(model: Pipeline, X_test: pd.DataFrame, y_test: pd.Series) -> dict[str, Any]:
    predictions = model.predict(X_test)
    labels = sorted(y_test.unique().tolist())

    return {
        "accuracy": float(accuracy_score(y_test, predictions)),
        "precision_macro": float(precision_score(y_test, predictions, average="macro", zero_division=0)),
        "recall_macro": float(recall_score(y_test, predictions, average="macro", zero_division=0)),
        "f1_macro": float(f1_score(y_test, predictions, average="macro", zero_division=0)),
        "labels": labels,
        "confusion_matrix": confusion_matrix(y_test, predictions, labels=labels).tolist(),
        "classification_report": classification_report(y_test, predictions, zero_division=0, output_dict=True),
    }


def export_tree(estimator: DecisionTreeClassifier) -> dict[str, Any]:
    tree = estimator.tree_
    nodes = []

    for index in range(tree.node_count):
        value = tree.value[index][0].astype(float)
        total = float(value.sum())
        probabilities = (value / total).tolist() if total else [0.0 for _ in value]

        nodes.append({
            "id": int(index),
            "featureIndex": int(tree.feature[index]),
            "threshold": None if tree.feature[index] < 0 else float(tree.threshold[index]),
            "left": int(tree.children_left[index]),
            "right": int(tree.children_right[index]),
            "probabilities": probabilities,
            "samples": int(tree.n_node_samples[index]),
        })

    return {"nodes": nodes}


def export_isolation_tree(estimator: Any) -> dict[str, Any]:
    tree = estimator.tree_
    nodes = []

    for index in range(tree.node_count):
        nodes.append({
            "id": int(index),
            "featureIndex": int(tree.feature[index]),
            "threshold": None if tree.feature[index] < 0 else float(tree.threshold[index]),
            "left": int(tree.children_left[index]),
            "right": int(tree.children_right[index]),
            "samples": int(tree.n_node_samples[index]),
        })

    return {"nodes": nodes}


def fit_anomaly_model(
    X: pd.DataFrame,
    random_state: int,
    contamination: float,
) -> tuple[IsolationForest, pd.Series, pd.DataFrame]:
    impute_values = X.median(numeric_only=True).fillna(0)
    X_imputed = X.fillna(impute_values).fillna(0)
    model = IsolationForest(
        n_estimators=100,
        contamination=contamination,
        random_state=random_state,
    )
    model.fit(X_imputed)

    return model, impute_values, X_imputed


def evaluate_anomaly_model(model: IsolationForest, X_imputed: pd.DataFrame) -> dict[str, Any]:
    predictions = model.predict(X_imputed)
    decision_scores = model.decision_function(X_imputed)
    score_samples = model.score_samples(X_imputed)
    anomaly_count = int((predictions == -1).sum())

    return {
        "trainingRows": int(len(X_imputed)),
        "anomalyRows": anomaly_count,
        "normalRows": int(len(X_imputed) - anomaly_count),
        "anomalyRate": float(anomaly_count / len(X_imputed)) if len(X_imputed) else 0.0,
        "decisionScoreMin": float(np.min(decision_scores)) if len(X_imputed) else 0.0,
        "decisionScoreMax": float(np.max(decision_scores)) if len(X_imputed) else 0.0,
        "scoreSampleMin": float(np.min(score_samples)) if len(X_imputed) else 0.0,
        "scoreSampleMax": float(np.max(score_samples)) if len(X_imputed) else 0.0,
    }


def export_anomaly_model(
    model: IsolationForest,
    impute_values: pd.Series,
    X_imputed: pd.DataFrame,
    contamination: float,
) -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "modelVersion": f"isolation_forest-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}",
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "modelType": "isolation_forest",
        "featureNames": FEATURE_COLUMNS,
        "imputeValues": {name: float(impute_values.get(name, 0.0)) for name in FEATURE_COLUMNS},
        "nEstimators": int(len(model.estimators_)),
        "maxSamples": int(model.max_samples_),
        "offset": float(model.offset_),
        "contamination": contamination,
        "trees": [export_isolation_tree(tree) for tree in model.estimators_],
        "metrics": evaluate_anomaly_model(model, X_imputed),
    }


def export_portable_model(name: str, model: Pipeline, metrics: dict[str, Any]) -> dict[str, Any]:
    estimator = model.named_steps["model"]
    classes = [str(label) for label in estimator.classes_.tolist()]
    base = {
        "schemaVersion": 1,
        "modelVersion": f"{name}-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}",
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "modelType": name,
        "featureNames": FEATURE_COLUMNS,
        "classes": classes,
        "selectedBy": "best_f1_macro_among_portable_models",
        "metrics": metrics,
    }

    if name == "decision_tree":
        return {
            **base,
            "tree": export_tree(estimator),
        }

    if name == "random_forest":
        return {
            **base,
            "trees": [export_tree(tree) for tree in estimator.estimators_],
        }

    raise ValueError(f"Model {name} cannot be exported to API JSON.")


def write_json(path: str, payload: dict[str, Any]) -> None:
    output_path = Path(path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def write_pickle(path: str, payload: dict[str, Any]) -> None:
    output_path = Path(path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("wb") as file:
        pickle.dump(payload, file)


def main() -> None:
    args = parse_args()
    X, y = load_features(args.input)
    X_train, X_test, y_train, y_test, split_mode = split_dataset(X, y, args.test_size, args.random_state)
    models = build_models(args.random_state, len(X_train))
    evaluations: dict[str, dict[str, Any]] = {}
    fitted_models: dict[str, Pipeline] = {}
    anomaly_model, anomaly_impute_values, anomaly_X = fit_anomaly_model(
        X,
        args.random_state,
        args.anomaly_contamination,
    )

    for name, model in models.items():
        model.fit(X_train, y_train)
        fitted_models[name] = model
        evaluations[name] = evaluate_model(model, X_test, y_test)

    portable_candidates = {
        name: metrics
        for name, metrics in evaluations.items()
        if name in PORTABLE_MODELS
    }
    selected_name = max(portable_candidates, key=lambda key: portable_candidates[key]["f1_macro"])
    selected_model = fitted_models[selected_name]

    metrics_payload = {
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "input": args.input,
        "featureColumns": FEATURE_COLUMNS,
        "targetColumn": TARGET_COLUMN,
        "splitMode": split_mode,
        "trainRows": int(len(X_train)),
        "testRows": int(len(X_test)),
        "classDistribution": y.value_counts().to_dict(),
        "selectedPortableModel": selected_name,
        "models": evaluations,
    }
    portable_model = export_portable_model(selected_name, selected_model, evaluations[selected_name])
    anomaly_payload = export_anomaly_model(
        anomaly_model,
        anomaly_impute_values,
        anomaly_X,
        args.anomaly_contamination,
    )
    supervised_payload = {
        "schemaVersion": 1,
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "input": args.input,
        "featureColumns": FEATURE_COLUMNS,
        "targetColumn": TARGET_COLUMN,
        "splitMode": split_mode,
        "classDistribution": y.value_counts().to_dict(),
        "models": fitted_models,
        "evaluations": evaluations,
    }

    write_json(args.metrics_out, metrics_payload)
    write_json(args.model_out, portable_model)
    write_json(args.anomaly_out, anomaly_payload)
    write_pickle(args.all_models_out, supervised_payload)

    print(f"Selected portable model: {selected_name}")
    print(f"F1 macro: {evaluations[selected_name]['f1_macro']:.4f}")
    print(f"Model JSON: {args.model_out}")
    print(f"Anomaly JSON: {args.anomaly_out}")
    print(f"Metrics JSON: {args.metrics_out}")
    print(f"Supervised models: {args.all_models_out}")


if __name__ == "__main__":
    main()
