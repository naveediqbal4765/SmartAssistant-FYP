# Connect the wristband to Wi-Fi for the demo

Open **Windows PowerShell** in the project root on the demo laptop. Start the web app as usual. Keep the laptop and ESP32 on the same trusted LAN and use **2.4 GHz** Wi-Fi for the ESP32. [ESP32 Wi-Fi specifications](https://documentation.espressif.com/esp32_datasheet_en.pdf)

## Where each file and command goes

- Save the privately shared environment file as **`server/.env`** inside the pulled repo. The file name is exactly `.env`.
- Paste the command blocks below into **Windows PowerShell** opened in the repo root, the folder containing `server`, `client`, and `firmware`. Enter the requested values at the prompts.
- Step 1 updates `server/.env` and generates **`firmware/wristband/wristband_secrets.h`**. Step 2 uses the existing **`firmware/wristband/wristband.ino`** sketch and flashes it to the ESP32.
- For Step 3, stop the old backend, then paste the restart command into a terminal opened at the same repo root.

## 1. Save the demo laptop's Wi-Fi settings

Paste the whole block. Use the IPv4 address shown for the laptop's active Wi-Fi adapter. Use the saved device credentials if the demo backend uses the same MongoDB database and senior account. If the database or senior changes, the block can provision a device with the demo senior's login token from the app's browser local storage.

~~~powershell
& {
    ipconfig
    $envFile = Join-Path (Get-Location) 'server\.env'
    if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
        throw 'Open PowerShell in the project root with your existing server/.env.'
    }

    function Read-WristbandSecret([string]$prompt) {
        $value = Read-Host -Prompt $prompt -AsSecureString
        [Net.NetworkCredential]::new('', $value).Password
    }

    function ConvertTo-WristbandEnvValue([string]$value) {
        $quote = @("'", [string][char]96, '"') |
            Where-Object { -not $value.Contains($_) -and ($_ -ne '"' -or $value -notmatch '\\[nr]') } |
            Select-Object -First 1
        if (-not $quote) { throw 'This value needs manual quoting in server/.env.' }
        return "$quote$value$quote"
    }

    $laptopIp = (Read-Host 'IPv4 address of this laptop on the demo network').Trim()
    $parsedIp = $null
    if (-not [Net.IPAddress]::TryParse($laptopIp, [ref]$parsedIp) -or
        $parsedIp.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork -or
        [Net.IPAddress]::IsLoopback($parsedIp)) {
        throw 'Enter the laptop LAN IPv4 address shown by ipconfig.'
    }
    $wifiName = Read-Host '2.4 GHz Wi-Fi name (SSID)'
    $wifiPassword = Read-WristbandSecret 'Wi-Fi password'
    if ([string]::IsNullOrWhiteSpace($wifiName)) { throw 'The Wi-Fi name is required.' }

    $existing = Read-Host 'Same MongoDB database and senior account as the working wristband? [Y/n]'
    if ($existing -match '^(n|no)$') {
        $seniorToken = Read-WristbandSecret 'Senior login token from this app'
        $device = (Invoke-RestMethod -ErrorAction Stop -Method Post -Uri 'http://127.0.0.1:5000/api/health/devices/provision' -Headers @{
            Authorization = "Bearer $seniorToken"
        }).device
        $seniorId = [string]$device.assignedSeniorId
        $deviceId = [string]$device.deviceId
        $deviceSecret = [string]$device.deviceSecret
    } else {
        $seniorId = (Read-Host 'WRISTBAND_SENIOR_ID from the working setup').Trim()
        $deviceId = (Read-Host 'WRISTBAND_DEVICE_ID from the working setup').Trim()
        $deviceSecret = (Read-WristbandSecret 'WRISTBAND_DEVICE_SECRET from the working setup').Trim()
    }

    if ($seniorId -notmatch '^[a-fA-F0-9]{24}$' -or
        $deviceId -notmatch '^[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$' -or
        $deviceSecret -notmatch '^[a-fA-F0-9]{64}$') {
        throw 'Check the senior ID, device ID, and device secret before saving.'
    }

    $settings = [ordered]@{
        WRISTBAND_SENIOR_ID = $seniorId.ToLowerInvariant()
        WRISTBAND_SERIAL_PORT = ''
        WRISTBAND_WIFI_SSID = $wifiName
        WRISTBAND_WIFI_PASSWORD = $wifiPassword
        WRISTBAND_BACKEND_URL = "http://$($parsedIp.IPAddressToString):5000"
        WRISTBAND_DEVICE_ID = $deviceId.ToLowerInvariant()
        WRISTBAND_DEVICE_SECRET = $deviceSecret.ToLowerInvariant()
        WRISTBAND_AUTO_ALERTS = 'false'
    }

    $content = [IO.File]::ReadAllText($envFile)
    $lines = foreach ($key in $settings.Keys) {
        $pattern = '(?m)^[ \t]*(?:export[ \t]+)?' + [regex]::Escape($key) + '[ \t]*=[^\r\n]*(?:\r?\n|$)'
        $content = [regex]::Replace($content, $pattern, '')
        '{0}={1}' -f $key, (ConvertTo-WristbandEnvValue $settings[$key])
    }
    $newLine = [Environment]::NewLine
    if ($content.Length -gt 0 -and -not $content.EndsWith([string][char]10)) { $content += $newLine }
    [IO.File]::WriteAllText($envFile, $content + ($lines -join $newLine) + $newLine)

    node firmware/wristband/configure.cjs
    if ($LASTEXITCODE -ne 0) { throw 'The firmware configuration could not be generated.' }
}
~~~

This saves the wristband settings alongside the existing app configuration. Keep `server/.env` and the generated `wristband_secrets.h` on the demo laptop. If provisioning returns a device conflict, use the credentials saved for that senior.

## 2. Flash the ESP32

Connect the board with a USB data cable and close any Serial Monitor. Paste the block and enter the ESP32's COM port when prompted. Run this before the demo so the board tools have time to download. The commands target the classic **ESP32 Dev Module** used by this project. [Arduino CLI installation](https://docs.arduino.cc/arduino-cli/installation) · [Espressif board package](https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html)

~~~powershell
. {
    if (-not (Test-Path -LiteralPath 'firmware/wristband/wristband_secrets.h')) {
        throw 'Complete step 1 to generate the Wi-Fi configuration before flashing.'
    }
    $arduinoCommand = Get-Command arduino-cli -ErrorAction SilentlyContinue
    if ($arduinoCommand) {
        $arduino = $arduinoCommand.Source
    } else {
        $toolDir = Join-Path (Get-Location) 'node_modules\.cache\demo-arduino'
        $arduino = Join-Path $toolDir 'arduino-cli.exe'
        if (-not (Test-Path -LiteralPath $arduino)) {
            New-Item -ItemType Directory -Force -Path $toolDir | Out-Null
            $zip = Join-Path $toolDir 'arduino-cli.zip'
            Invoke-WebRequest -UseBasicParsing -ErrorAction Stop -Uri 'https://downloads.arduino.cc/arduino-cli/arduino-cli_latest_Windows_64bit.zip' -OutFile $zip
            Expand-Archive -LiteralPath $zip -DestinationPath $toolDir -Force
        }
    }

    $esp32Index = 'https://espressif.github.io/arduino-esp32/package_esp32_index.json'
    & $arduino core update-index --additional-urls $esp32Index
    if ($LASTEXITCODE -ne 0) { throw 'Could not update the Arduino board index.' }
    & $arduino core install esp32:esp32@3.3.12 --additional-urls $esp32Index
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the ESP32 board package.' }
    & $arduino lib update-index
    if ($LASTEXITCODE -ne 0) { throw 'Could not update the Arduino library index.' }
    & $arduino lib install MAX30100lib@1.2.1
    if ($LASTEXITCODE -ne 0) { throw 'Could not install MAX30100lib.' }

    & $arduino board list
    $wristbandPort = (Read-Host 'ESP32 COM port from the list above').Trim()
    if ($wristbandPort -notmatch '^COM[0-9]+$') { throw 'Enter a Windows COM port such as COM5.' }
    & $arduino compile --fqbn esp32:esp32:esp32 --upload --port $wristbandPort --additional-urls $esp32Index firmware/wristband
    if ($LASTEXITCODE -ne 0) { throw 'ESP32 upload failed. Check the COM port and close Serial Monitor.' }
}
~~~

## 3. Restart the backend and check live motion

Stop the old backend with **Ctrl+C** in its terminal. Start one backend again from the project root so it reads the updated settings.

~~~powershell
npm.cmd --prefix server start
~~~

Sign in as the configured senior on the demo laptop. Open [Health Telemetry](http://localhost:5173/health/telemetry) and tilt the board gently. Check that **Wrist Motion** and **Last update** change. The setup block puts automatic SOS delivery in test mode for this connection check.

## Restart a disconnected ESP32

Use this checklist if **Health Telemetry** stays on **Waiting** or **Offline**, or if **Last update** stops changing.

1. Check that the ESP32 has power and the laptop is on the demo network. Give the ESP32 about 15 seconds to reconnect. The firmware retries Wi-Fi and device authentication automatically.
2. If it stays offline, press **EN/RESET** once. If the board has no reset button or the first reset fails, unplug its USB power for about five seconds and reconnect it. Leave **BOOT** released. [ESP32 restart and boot modes](https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/boot-mode-selection.html)
3. Open [Health Telemetry](http://localhost:5173/health/telemetry) as the demo senior. Gently tilt the board and check that **Wrist Motion** and **Last update** change. A routine restart uses the firmware already on the board.

### Check or restart the backend

Paste this in a separate PowerShell window while the backend is supposed to be running.

~~~powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:5000/' -TimeoutSec 5
netstat -ano | Select-String ':5000\s+.*LISTENING'
~~~

The first command should return `Smart Assistant Backend is Running!`. If it fails or you see different backend process IDs listening on port 5000, stop the old app backend terminals with **Ctrl+C**. Start one backend from the repo root.

~~~powershell
npm.cmd --prefix server start
~~~

Keep that terminal open and watch Health Telemetry for new motion readings.

### Check whether the Wi-Fi settings changed

From the repo root, paste these commands. The first prints the saved backend URL without showing any secrets. Compare its IP with **IPv4 Address** under the laptop's active Wi-Fi adapter in the second command.

~~~powershell
node -e "const fs = require('node:fs'); const env = require('./server/node_modules/dotenv').parse(fs.readFileSync('server/.env')); console.log(env.WRISTBAND_BACKEND_URL || 'WRISTBAND_BACKEND_URL is missing');"
ipconfig
~~~

If the laptop's IP, Wi-Fi name, or Wi-Fi password changed, rerun [Step 1](#1-save-the-demo-laptops-wi-fi-settings) with the current values, [flash the ESP32 again](#2-flash-the-esp32), and [restart the backend](#3-restart-the-backend-and-check-live-motion). Reuse the current device ID and secret when the MongoDB database and assigned senior stay the same.

If the saved IP matches, test whether the laptop can reach the backend through that LAN address.

~~~powershell
$laptopIp = (Read-Host 'Current laptop Wi-Fi IPv4 address from ipconfig').Trim()
Invoke-RestMethod -Uri "http://$($laptopIp):5000/" -TimeoutSec 5
~~~

A successful response confirms the backend answers on the laptop's LAN address. The ESP32 must also be able to reach that address from its Wi-Fi network.

## Troubleshooting

### Read the ESP32 startup log

Plug in the USB data cable and close the Arduino IDE Serial Monitor if it is open. Paste this block in PowerShell from the repo root. It works in a fresh terminal after Step 2 has installed Arduino CLI. Select the ESP32's COM port, then press **EN/RESET** with the monitor open to see the startup messages.

~~~powershell
& {
    $cli = Get-Command arduino-cli -ErrorAction SilentlyContinue
    $monitorCli = if ($cli) { $cli.Source } else {
        Join-Path (Get-Location) 'node_modules\.cache\demo-arduino\arduino-cli.exe'
    }
    if (-not (Test-Path -LiteralPath $monitorCli)) {
        throw 'Arduino CLI was not found. You can also use Arduino IDE Serial Monitor at 115200 baud.'
    }
    & $monitorCli board list
    $monitorPort = (Read-Host 'ESP32 COM port from the list').Trim()
    if ($monitorPort -notmatch '^COM[0-9]+$') { throw 'Enter a Windows COM port such as COM5.' }
    & $monitorCli monitor --port $monitorPort --config baudrate=115200
}
~~~

Look for `MPU-6500 ready` or `MPU-6050 ready` followed by `Wristband Wi-Fi session connected`. Press **Ctrl+C** to close the monitor before uploading again.

| What you see | What to check |
| --- | --- |
| The ESP32 has no COM port | Try a USB data cable and check Device Manager. The tested board uses a CP210x adapter. [Silicon Labs driver](https://www.silabs.com/software-and-tools/usb-to-uart-bridge-vcp-drivers) |
| `Wristband Wi-Fi disconnected` or it stays on `Wristband Wi-Fi starting` | Check the 2.4 GHz Wi-Fi name and password, signal, and whether the laptop and ESP32 are on the same LAN. Guest Wi-Fi can isolate devices. Use the trusted demo network. |
| Upload fails with `HTTP -1` or `HTTP -11` | Check the backend process, the laptop's current Wi-Fi IPv4 address, and Windows Firewall. The server must be reachable from the ESP32 on TCP port 5000. |
| Authentication fails with `HTTP 401` | Check the device ID and secret, the MongoDB database, and the configured senior account. Reflash with the current device settings if they changed. |
| Motion upload fails with `HTTP 404` | Use the current backend. Verify that `WRISTBAND_SENIOR_ID` is set and `WRISTBAND_SERIAL_PORT` is blank in `server/.env`, then restart the backend. |
| The Wi-Fi session connects and the page stays offline | Sign in as the configured senior, reload Health Telemetry, and check that the browser and ESP32 reach the same port-5000 backend. Check the log for motion sensor startup too. |
| Motion works and the thumb readings are blank | Place your thumb on the MAX30100 and wait for a reading. If the log says `MAX30100 unavailable`, power-cycle the board. If that persists, disconnect power and check the [sensor wiring](sensors.md#hardware-setup). |

### If Windows Firewall blocks the ESP32

On a trusted network marked **Private** in Windows, a laptop administrator can allow inbound TCP 5000 from the ESP32's IPv4 address only. Use the board's current IPv4 from the router's connected-devices list. Paste this once in an **Administrator PowerShell**. [Microsoft firewall rule documentation](https://learn.microsoft.com/en-us/powershell/module/netsecurity/new-netfirewallrule)

~~~powershell
& {
    $espAddress = (Read-Host 'ESP32 IPv4 address from the router').Trim()
    $parsedEsp = $null
    if (-not [Net.IPAddress]::TryParse($espAddress, [ref]$parsedEsp) -or
        $parsedEsp.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork -or
        [Net.IPAddress]::IsLoopback($parsedEsp)) {
        throw 'Enter the ESP32 LAN IPv4 address.'
    }
    New-NetFirewallRule -DisplayName 'Smart Senior ESP32 TCP 5000' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5000 -RemoteAddress $parsedEsp.IPAddressToString -Profile Private
}
~~~
