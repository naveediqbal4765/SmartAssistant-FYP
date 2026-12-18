const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('../../server/node_modules/dotenv');

const settings = dotenv.parse(fs.readFileSync(path.join(__dirname, '../../server/.env')));
const keys = [
  'WRISTBAND_WIFI_SSID',
  'WRISTBAND_WIFI_PASSWORD',
  'WRISTBAND_BACKEND_URL',
  'WRISTBAND_DEVICE_ID',
  'WRISTBAND_DEVICE_SECRET'
];
const missing = keys.filter((key) => key !== 'WRISTBAND_WIFI_PASSWORD' && !settings[key]);
if (missing.length) {
  console.error(`Fill in these entries in server/.env: ${missing.join(', ')}`);
  process.exitCode = 1;
} else {
  const lines = keys.map((key) => {
    const value = JSON.stringify(settings[key] ?? '');
    return `constexpr char ${key}[] = ${value};`;
  });
  fs.writeFileSync(path.join(__dirname, 'wristband_secrets.h'), ['#pragma once', '', ...lines, ''].join('\n'));
  console.log('Updated the private ESP32 configuration from server/.env.');
}
