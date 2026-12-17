"""Convert the consolidated UP-Fall sensor CSV to labeled wrist-motion windows."""

import numpy as np
import pandas as pd


CHANNELS = ("ax", "ay", "az", "gx", "gy", "gz")
SAMPLE_RATE_HZ = 18
WINDOW_SAMPLES = 27
HOP_SAMPLES = 5
MAX_GAP_MS = 250
FALL_TAGS = (1, 2, 3, 4, 5)
TRIAL_COLUMNS = ["subject", "activity", "trial"]


def read_trials(path):
    data = pd.read_csv(path, skiprows=2, header=None, usecols=[0, *range(29, 35), *range(43, 47)])
    data.columns = ["timestamp", *CHANNELS, *TRIAL_COLUMNS, "tag"]
    data["timestamp"] = pd.to_datetime(data["timestamp"], format="ISO8601", errors="raise")
    return data.groupby(TRIAL_COLUMNS, sort=False)


def resample_trial(trial):
    trial = trial.sort_values("timestamp").drop_duplicates("timestamp")
    if len(trial) < 2:
        return

    offsets_ms = (trial["timestamp"] - trial["timestamp"].iloc[0]).dt.total_seconds().to_numpy() * 1000
    values = trial[list(CHANNELS)].to_numpy(dtype=np.float32)
    tags = trial["tag"].to_numpy()
    period_ms = 1000 / SAMPLE_RATE_HZ
    grid_ms = np.arange(0, offsets_ms[-1] + 1e-6, period_ms)
    right = np.searchsorted(offsets_ms, grid_ms).clip(1, len(offsets_ms) - 1)
    left = right - 1
    closest = np.where(grid_ms - offsets_ms[left] <= offsets_ms[right] - grid_ms, left, right)

    resampled = np.column_stack([np.interp(grid_ms, offsets_ms, axis) for axis in values.T])
    valid = (offsets_ms[right] - offsets_ms[left] <= MAX_GAP_MS) & np.isin(tags[closest], np.arange(1, 12))
    valid &= np.isfinite(resampled).all(axis=1)
    return resampled.astype(np.float32), tags[closest], valid


def load_windows(path):
    windows, labels, trial_ids = [], [], []
    for trial_id, trial in read_trials(path):
        resampled = resample_trial(trial)
        if resampled is None:
            continue

        values, tags, valid = resampled
        falls = np.isin(tags, FALL_TAGS)
        for start in range(0, len(values) - WINDOW_SAMPLES + 1, HOP_SAMPLES):
            end = start + WINDOW_SAMPLES
            if not valid[start:end].all():
                continue
            windows.append(values[start:end])
            # Label the end of the window so the score tracks the fall as it happens.
            labels.append(np.count_nonzero(falls[end - 9:end]) >= 3)
            trial_ids.append(trial_id)

    if not windows or len(set(labels)) != 2:
        raise ValueError("The CSV must contain usable wrist readings with both fall and everyday activity labels.")

    return np.stack(windows), np.array(labels, dtype=np.float32), np.array(trial_ids, dtype=int)
