#!/usr/bin/env python
from __future__ import annotations

import argparse
import json
import pickle
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd


MODEL_ORDER = ["decision_tree", "random_forest", "svm", "knn"]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Predict APIRuminal supervised model comparison.")
    parser.add_argument("--models", default="models/supervised_models.pkl")
    return parser.parse_args()


def read_payload() -> dict[str, Any]:
    raw = sys.stdin.read().strip()

    if not raw:
        raise ValueError("No input payload received.")

    return json.loads(raw)


def load_models(path: str) -> dict[str, Any]:
    model_path = Path(path)

    if not model_path.exists():
        raise FileNotFoundError(f"No existe el archivo de modelos: {path}")

    with model_path.open("rb") as file:
        return pickle.load(file)


def build_frame(feature_columns: list[str], features: dict[str, Any]) -> pd.DataFrame:
    row = {}

    for column in feature_columns:
        value = features.get(column)
        row[column] = np.nan if value is None else value

    return pd.DataFrame([row], columns=feature_columns)


def probabilities_by_class(model: Any, frame: pd.DataFrame, prediction: str) -> tuple[float, dict[str, float]]:
    estimator = model.named_steps["model"]

    if hasattr(model, "predict_proba"):
        probabilities = model.predict_proba(frame)[0]
        classes = [str(value) for value in estimator.classes_.tolist()]
        probability_map = {
            label: round(float(probabilities[index]), 4)
            for index, label in enumerate(classes)
        }
        return probability_map.get(prediction, 0.0), probability_map

    return 1.0, {prediction: 1.0}


def evaluate_models(models_payload: dict[str, Any], features: dict[str, Any]) -> dict[str, Any]:
    feature_columns = models_payload["featureColumns"]
    frame = build_frame(feature_columns, features)
    model_results = []

    for name in MODEL_ORDER:
        model = models_payload["models"].get(name)

        if model is None:
            model_results.append({
                "model": name,
                "status": "not_available"
            })
            continue

        prediction = str(model.predict(frame)[0])
        confidence, probabilities = probabilities_by_class(model, frame, prediction)
        metrics = models_payload.get("evaluations", {}).get(name, {})
        model_results.append({
            "model": name,
            "status": "ok",
            "estado": prediction,
            "confidence": round(float(confidence), 4),
            "probabilities": probabilities,
            "metrics": {
                "accuracy": metrics.get("accuracy"),
                "precisionMacro": metrics.get("precision_macro"),
                "recallMacro": metrics.get("recall_macro"),
                "f1Macro": metrics.get("f1_macro"),
            }
        })

    successful = [result for result in model_results if result.get("status") == "ok"]

    if not successful:
        return {
            "status": "no_predictions",
            "models": model_results
        }

    counts = Counter(result["estado"] for result in successful)
    confidence_by_label = defaultdict(list)

    for result in successful:
        confidence_by_label[result["estado"]].append(result["confidence"])

    consensus_label = sorted(
        counts,
        key=lambda label: (
            counts[label],
            sum(confidence_by_label[label]) / len(confidence_by_label[label]),
            label,
        ),
        reverse=True,
    )[0]
    agreement_count = counts[consensus_label]
    agreement_total = len(successful)
    consensus_confidence = sum(confidence_by_label[consensus_label]) / len(confidence_by_label[consensus_label])

    return {
        "status": "ok",
        "createdAt": models_payload.get("createdAt"),
        "input": models_payload.get("input"),
        "splitMode": models_payload.get("splitMode"),
        "classDistribution": models_payload.get("classDistribution", {}),
        "featureColumns": feature_columns,
        "features": features,
        "consensus": {
            "estado": consensus_label,
            "agreement": f"{agreement_count}/{agreement_total}",
            "agreementCount": agreement_count,
            "totalModels": agreement_total,
            "confidence": round(float(consensus_confidence), 4),
            "requiresReview": agreement_count < max(3, agreement_total),
        },
        "models": model_results
    }


def main() -> None:
    args = parse_args()
    payload = read_payload()
    models_payload = load_models(args.models)
    result = evaluate_models(models_payload, payload.get("features", payload))
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
