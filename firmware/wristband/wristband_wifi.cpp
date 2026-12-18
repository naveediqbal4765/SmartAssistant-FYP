#include "wristband_wifi.h"
#include <HTTPClient.h>
#include <WiFi.h>
#include <esp_timer.h>

#if __has_include("wristband_secrets.h")
#include "wristband_secrets.h"
#else
#include "wristband_secrets.example.h"
#endif

namespace {
constexpr size_t BATCH_SIZE = 5;
constexpr uint64_t MAX_QUEUED_AGE_MS = 500;
QueueHandle_t sampleQueue = nullptr;

int post(HTTPClient& http, WiFiClient& client, const char* path, const String& payload,
         String* response = nullptr) {
    if (!http.begin(client, String(WRISTBAND_BACKEND_URL) + path)) return -1;
    http.setConnectTimeout(1500);
    http.setTimeout(1500);
    http.addHeader("Content-Type", "application/json");
    if (response) http.addHeader("Accept", "text/plain");
    const int status = http.POST(payload);
    if (response && status == 200) *response = http.getString();
    http.end();
    return status;
}

void networkTask(void*) {
    WiFi.persistent(false);
    WiFi.mode(WIFI_STA);
    WiFi.setSleep(false);
    WiFi.setAutoReconnect(true);
    WiFi.onEvent([](arduino_event_id_t, arduino_event_info_t info) {
        Serial.printf("Wristband Wi-Fi disconnected (reason %u)\n", info.wifi_sta_disconnected.reason);
    }, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
    WiFi.begin(WRISTBAND_WIFI_SSID, WRISTBAND_WIFI_PASSWORD);
    Serial.println("Wristband Wi-Fi starting");

    WiFiClient client;
    HTTPClient http;
    http.setReuse(true);
    String session;
    MotionSample batch[BATCH_SIZE];
    size_t count = 0;
    while (true) {
        if (WiFi.status() != WL_CONNECTED) {
            if (!session.isEmpty()) client.stop();
            session = "";
            count = 0;
            vTaskDelay(pdMS_TO_TICKS(250));
            continue;
        }

        if (session.isEmpty()) {
            const String credentials = String("{\"deviceId\":\"") + WRISTBAND_DEVICE_ID +
                "\",\"deviceSecret\":\"" + WRISTBAND_DEVICE_SECRET + "\"}";
            const int status = post(http, client, "/api/health/devices/authenticate", credentials, &session);
            session.trim();
            if (status != 200 || session.length() != 36) {
                session = "";
                Serial.printf("Wristband authentication failed (HTTP %d)\n", status);
                vTaskDelay(pdMS_TO_TICKS(3000));
                continue;
            }
            Serial.println("Wristband Wi-Fi session connected");
        }

        MotionSample sample;
        if (xQueueReceive(sampleQueue, &sample, pdMS_TO_TICKS(150)) != pdTRUE) continue;
        const uint64_t nowMs = esp_timer_get_time() / 1000;
        if (nowMs - sample.timestampMs > MAX_QUEUED_AGE_MS) {
            count = 0;
            continue;
        }

        batch[count++] = sample;
        if (count < BATCH_SIZE) continue;
        count = 0;
        if (nowMs - batch[0].timestampMs > MAX_QUEUED_AGE_MS) continue;

        String payload;
        payload.reserve(700);
        payload = String("{\"deviceId\":\"") + WRISTBAND_DEVICE_ID +
            "\",\"sessionId\":\"" + session + "\",\"samples\":[";
        for (size_t i = 0; i < BATCH_SIZE; ++i) {
            char row[120];
            const MotionSample& entry = batch[i];
            snprintf(row, sizeof(row), "%s[%llu,%.5f,%.5f,%.5f,%.5f,%.5f,%.5f]",
                i == 0 ? "" : ",", static_cast<unsigned long long>(entry.timestampMs),
                entry.axes[0], entry.axes[1], entry.axes[2],
                entry.axes[3], entry.axes[4], entry.axes[5]);
            payload += row;
        }
        payload += "],\"thumbBpm\":";
        payload += String(sample.thumbBpm, 1);
        payload += ",\"thumbSpO2\":";
        payload += String(sample.thumbSpO2);
        char thumbTimestamp[24];
        snprintf(thumbTimestamp, sizeof(thumbTimestamp), "%llu",
            static_cast<unsigned long long>(sample.thumbMeasuredAtMs));
        payload += ",\"thumbMeasuredAtMs\":";
        payload += thumbTimestamp;
        payload += '}';

        const int status = post(http, client, "/api/emergency/wristband/motion", payload);
        if (status == 401 || status == 409) session = "";
        if (status != 204) {
            Serial.printf("Wristband motion upload failed (HTTP %d)\n", status);
            vTaskDelay(pdMS_TO_TICKS(500));
        }
    }
}
}  // namespace

void startWristbandWiFi() {
    if (!WRISTBAND_WIFI_SSID[0] || !WRISTBAND_BACKEND_URL[0] ||
        !WRISTBAND_DEVICE_ID[0] || !WRISTBAND_DEVICE_SECRET[0]) return;
    sampleQueue = xQueueCreate(BATCH_SIZE * 2, sizeof(MotionSample));
    if (!sampleQueue) return;
    if (xTaskCreate(networkTask, "Wristband WiFi", 8192, nullptr, 1, nullptr) != pdPASS) {
        vQueueDelete(sampleQueue);
        sampleQueue = nullptr;
    }
}

void sendWristbandSample(const MotionSample& sample) {
    if (sampleQueue) xQueueSend(sampleQueue, &sample, 0);
}
