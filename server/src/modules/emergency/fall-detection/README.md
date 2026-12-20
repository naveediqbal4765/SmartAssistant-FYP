# Wristband fall model

The training script reads the consolidated UP-Fall CSV. It takes only the wrist accelerometer and gyroscope columns, resamples each trial to 18 Hz, and trains a small LSTM on 27-sample windows (1.5 seconds). It holds out whole subjects, chooses the score cutoff using the validation subjects, and reports results on the test subjects.

Train with Python, NumPy, pandas, and CPU PyTorch installed:

```powershell
python -B server/src/modules/emergency/fall-detection/train.py 'C:\path\to\CompleteDataSet.csv'
```

The script saves the weights, input normalization, score cutoff, and test metrics in `fall-model.json`. Pass the artifact to `createFallPredictor` from `predict.js`. The predictor takes 27 rows in time order at 18 Hz. Each row is `[ax, ay, az, gx, gy, gz]`, with acceleration in g and angular velocity in degrees per second.

The score identifies a possible fall. The inactivity check, safety countdown, and alert routing are application logic. A thumb pulse measurement is optional context outside the model input.

## Demo replay

Use a senior bearer token with `GET /api/emergency/replay/fall` or `GET /api/emergency/replay/daily-activity`. The fall replay uses subject 17, activity 4, trial 3. The daily-activity replay uses the first 14 seconds of a jumping trial from subject 15, activity 10, trial 1. Both subjects were held out of training.

The replay evaluates the model first, then looks for seven continuous seconds of stillness within ten seconds of a possible fall. Movement resets the stillness timer. A sample gap over 250 ms ends the check. The response includes detection events and the 15-second countdown duration.

## USB wristband test

1. Open [`firmware/wristband/wristband.ino`](../../../../../firmware/wristband/wristband.ino) in Arduino IDE. Use the board settings for your ESP32 and install the MAX30100 PulseOximeter library. The sketch uses SDA on GPIO21 and SCL on GPIO22. It identifies an MPU-6050 or MPU-6500 at `0x68` or `0x69`.
2. Upload the sketch. Use Serial Monitor at `115200` baud to check that motion produces JSON lines in the format `[uptimeMs, ax, ay, az, gx, gy, gz]`. Close Serial Monitor before starting the backend, which needs access to the same port.
3. Install the backend dependencies and set `WRISTBAND_SERIAL_PORT` to the board's COM port, such as `COM5`, in `server/.env`. Set `WRISTBAND_SENIOR_ID` to the senior account's `id` from the login response or the `user` item in browser local storage.
4. Restart the server, sign in as that senior and open **Health Telemetry** to see live motion and available thumb readings. Use `GET /api/emergency/wristband` to inspect test countdowns.

The firmware samples at 18 Hz and converts to `g` and degrees per second. A valid optional MAX30100 thumb reading appears on the dashboard and in the serial log.

## Wi-Fi and automatic SOS

1. Connect the ESP32 and the backend laptop to the same trusted Wi-Fi network. Use the laptop's LAN IP in the firmware, for example `http://192.168.1.20:5000`. The sketch joins Wi-Fi in Station mode and does not start a hotspot. The demo passes credentials over HTTP on your private LAN.
2. Keep `WRISTBAND_SENIOR_ID` in `server/.env`, remove `WRISTBAND_SERIAL_PORT`, and restart the backend. Leave `WRISTBAND_AUTO_ALERTS` unset for a dashboard-only test.
3. Using the senior account's bearer token, call `POST /api/health/devices/provision`. Save the returned device ID and one-time secret locally. If the account already has a device and its secret was exposed, revoke it with `POST /api/health/devices/<deviceId>/revoke` before provisioning a replacement.
4. Set `WRISTBAND_WIFI_SSID`, `WRISTBAND_WIFI_PASSWORD`, `WRISTBAND_BACKEND_URL`, `WRISTBAND_DEVICE_ID`, and `WRISTBAND_DEVICE_SECRET` in `server/.env`. From the project root, run `node firmware/wristband/configure.cjs` to copy those settings into the private firmware header. Upload the sketch and check **Health Telemetry** for live readings. Both files are ignored by the repository.
5. Set `WRISTBAND_AUTO_ALERTS=true` and restart the backend when you're ready for delivery. A possible fall followed by seven seconds of stillness starts the 15-second countdown. If it expires, the backend alerts linked caregivers and volunteers within 5 km of the senior's saved location. When a saved location is unavailable, the alert goes to linked caregivers. The recipients' dashboards must connect to the same backend. Recipients on other networks need an internet-accessible deployment.

Dataset reference: [UP-Fall Detection Dataset](https://doi.org/10.3390/s19091988).
