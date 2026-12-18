"""Train and export the wristband fall model from a consolidated UP-Fall CSV."""

import argparse
from copy import deepcopy
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from prepare_data import CHANNELS, HOP_SAMPLES, SAMPLE_RATE_HZ, WINDOW_SAMPLES, load_windows


class FallModel(nn.Module):
    def __init__(self):
        super().__init__()
        self.lstm = nn.LSTM(len(CHANNELS), 24, batch_first=True)
        self.output = nn.Linear(self.lstm.hidden_size, 1)

    def forward(self, windows):
        _, (hidden, _) = self.lstm(windows)
        return self.output(hidden[-1]).squeeze(-1)


def split_subjects(trial_ids):
    subjects = np.unique(trial_ids[:, 0])
    if len(subjects) < 9:
        raise ValueError("At least nine subjects are required for the subject-based split.")
    subjects = np.random.default_rng(37).permutation(subjects)
    held_out = max(3, len(subjects) // 5)
    return {
        "train": sorted(subjects[2 * held_out:].tolist()),
        "validation": sorted(subjects[:held_out].tolist()),
        "test": sorted(subjects[held_out:2 * held_out].tolist()),
    }


def score_windows(scores, labels, threshold):
    predicted = scores >= threshold
    actual = labels.astype(bool)
    true_positives = int(np.count_nonzero(predicted & actual))
    false_positives = int(np.count_nonzero(predicted & ~actual))
    false_negatives = int(np.count_nonzero(~predicted & actual))
    precision = true_positives / max(true_positives + false_positives, 1)
    recall = true_positives / max(true_positives + false_negatives, 1)
    return {
        "precision": precision,
        "recall": recall,
        "f1": 2 * precision * recall / max(precision + recall, 1e-12),
        "truePositives": true_positives,
        "falsePositives": false_positives,
        "falseNegatives": false_negatives,
    }


def score_trials(scores, labels, trial_ids, threshold):
    predicted = scores >= threshold
    actual = labels.astype(bool)
    detected_falls = set(map(tuple, trial_ids[predicted & actual]))
    predicted_trials = set(map(tuple, trial_ids[predicted]))
    fall_trials = set(map(tuple, trial_ids[actual]))
    everyday_trials = {trial for trial in map(tuple, trial_ids) if trial[1] > 5}
    return {
        "fallTrialsDetected": len(detected_falls),
        "fallTrials": len(fall_trials),
        "everydayTrialsWithFalseAlarms": len(predicted_trials & everyday_trials),
        "everydayTrials": len(everyday_trials),
    }


@torch.inference_mode()
def predict(model, windows):
    model.eval()
    return torch.cat([model(batch).sigmoid() for batch in windows.split(256)]).numpy()


def export(model, mean, scale, threshold, metrics):
    weights = {name: tensor.tolist() for name, tensor in model.state_dict().items()}
    return {
        "version": 1,
        "architecture": "lstm",
        "dataSource": "UP-Fall consolidated dataset, wrist motion",
        "sampleRateHz": SAMPLE_RATE_HZ,
        "windowSamples": WINDOW_SAMPLES,
        "hopSamples": HOP_SAMPLES,
        "channels": list(CHANNELS),
        "units": ["g", "g", "g", "deg/s", "deg/s", "deg/s"],
        "mean": mean.tolist(),
        "scale": scale.tolist(),
        "threshold": threshold,
        "weights": weights,
        "evaluation": metrics,
    }


def train(path, out_path, epochs):
    torch.manual_seed(37)
    torch.set_num_threads(4)

    raw, labels, trial_ids = load_windows(path)
    subjects = split_subjects(trial_ids)
    masks = {name: np.isin(trial_ids[:, 0], ids) for name, ids in subjects.items()}
    if any(len(np.unique(labels[mask])) != 2 for mask in masks.values()):
        raise ValueError("Each subject split must contain both fall and ordinary activity windows.")

    mean = raw[masks["train"]].mean(axis=(0, 1))
    scale = raw[masks["train"]].std(axis=(0, 1)).clip(min=1e-6)
    scaled = torch.from_numpy((raw - mean) / scale)
    train_labels = torch.from_numpy(labels[masks["train"]])
    loader = DataLoader(TensorDataset(scaled[masks["train"]], train_labels), batch_size=128, shuffle=True)
    positive_weight = (len(train_labels) / train_labels.sum() - 1).sqrt()
    criterion = nn.BCEWithLogitsLoss(pos_weight=positive_weight)
    model = FallModel()
    optimizer = torch.optim.Adam(model.parameters(), lr=0.002)
    validation = masks["validation"]
    thresholds = np.linspace(0.1, 0.95, 35)
    best_f1 = -1

    print(f"Prepared {len(raw):,} windows. Subject split: {subjects}", flush=True)
    for epoch in range(1, epochs + 1):
        model.train()
        for batch, expected in loader:
            optimizer.zero_grad()
            loss = criterion(model(batch), expected)
            loss.backward()
            optimizer.step()

        scores = predict(model, scaled[validation])
        threshold = float(max(thresholds, key=lambda value: score_windows(scores, labels[validation], value)["f1"]))
        f1 = score_windows(scores, labels[validation], threshold)["f1"]
        if f1 > best_f1:
            best_f1, best_threshold, best_model = f1, threshold, deepcopy(model.state_dict())
        print(f"Epoch {epoch:02d}/{epochs}: validation F1 {f1:.3f}", flush=True)

    model.load_state_dict(best_model)
    test = masks["test"]
    scores = predict(model, scaled[test])
    metrics = {
        "subjects": subjects,
        "windowCounts": {name: int(mask.sum()) for name, mask in masks.items()},
        "testWindows": score_windows(scores, labels[test], best_threshold),
        "testTrials": score_trials(scores, labels[test], trial_ids[test], best_threshold),
    }

    # The fixed window gives the app a reference score for checking the exported weights.
    example = int(np.flatnonzero(test)[0])
    artifact = export(model, mean, scale, best_threshold, metrics)
    artifact["example"] = {
        "samples": raw[example].tolist(),
        "score": float(predict(model, scaled[example:example + 1])[0]),
    }
    temporary_path = out_path.with_suffix(".tmp")
    temporary_path.write_text(json.dumps(artifact, indent=2) + "\n", encoding="utf-8")
    temporary_path.replace(out_path)
    print(json.dumps(metrics, indent=2), flush=True)
    print(f"Saved {out_path}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--out", type=Path, default=Path(__file__).with_name("fall-model.json"))
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error("--epochs must be at least 1")
    train(args.csv, args.out, args.epochs)
