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

## USB wristband test

1. Open [`firmware/wristband/wristband.ino`](../../../../../firmware/wristband/wristband.ino) in Arduino IDE. Use the board settings for your ESP32 and install the Adafruit MPU6050, Adafruit Unified Sensor, and MAX30100 PulseOximeter libraries. The sketch uses SDA on GPIO21 and SCL on GPIO22. The MPU-6050 address is `0x68`.
2. Upload the sketch. Use Serial Monitor at `115200` baud to check that motion produces JSON lines in the format `[uptimeMs, ax, ay, az, gx, gy, gz]`. Close Serial Monitor before starting the backend, which needs access to the same port.
3. Install the backend dependencies and set `WRISTBAND_SERIAL_PORT` to the board's COM port, such as `COM5`, in `server/.env`. Set `WRISTBAND_SENIOR_ID` to the senior account's `id` from the login response or the `user` item in browser local storage.
4. Restart the server, sign in as that senior and open **Dashboard → Emergency Readiness → Live wristband test**. A stillness confirmation starts the dashboard test countdown. The detector rearms when motion resumes after the countdown expires or is cancelled.

The firmware samples at 18 Hz and converts to `g` and degrees per second. A valid optional MAX30100 thumb reading is printed as a separate line. The USB path uses the app dashboard for test alerts. Direct Wi-Fi and caregiver delivery can be tested after the hardware connection is verified.

Dataset reference: [UP-Fall Detection Dataset](https://doi.org/10.3390/s19091988).
