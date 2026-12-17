# Wristband fall model

The training script reads the consolidated UP-Fall CSV. It takes only the wrist accelerometer and gyroscope columns, resamples each trial to 18 Hz, and trains a small LSTM on 27-sample windows (1.5 seconds). It holds out whole subjects, chooses the score cutoff using the validation subjects, and reports results on the test subjects.

Train with Python, NumPy, pandas, and CPU PyTorch installed:

```powershell
python -B server/src/modules/emergency/fall-detection/train.py 'C:\path\to\CompleteDataSet.csv'
```

The script saves the weights, input normalization, score cutoff, and test metrics in `fall-model.json`. Pass the artifact to `createFallPredictor` from `predict.js`. The predictor takes 27 rows in time order at 18 Hz. Each row is `[ax, ay, az, gx, gy, gz]`, with acceleration in g and angular velocity in degrees per second.

The score identifies a possible fall. The inactivity check, safety countdown, and alert routing are application logic. A thumb pulse measurement is optional context outside the model input.

## Demo replay

Sign in as a senior and open **Dashboard → Emergency Readiness → Auto SOS replay**. The fall replay uses subject 17, activity 4, trial 3. The daily-activity replay uses the first 14 seconds of a jumping trial from subject 15, activity 10, trial 1. Both subjects were held out of training.

The replay evaluates the model first, then looks for seven continuous seconds of stillness within ten seconds of a possible fall. Movement resets the stillness timer. A sample gap over 250 ms ends the check. Confirmed inactivity starts a 15-second countdown with a cancel option. The countdown displays a test alert on the dashboard.

Dataset reference: [UP-Fall Detection Dataset](https://doi.org/10.3390/s19091988).
