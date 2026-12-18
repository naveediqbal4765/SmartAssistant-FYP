#include <Wire.h>
#include <esp_timer.h>
#include <math.h>
#include "MAX30100_PulseOximeter.h"
#include "wristband_wifi.h"

constexpr uint32_t SAMPLE_RATE_HZ = 18;
constexpr uint32_t MICROS_PER_SECOND = 1000000;
constexpr float ACCEL_COUNTS_PER_G = 4096.0f;  // ±8 g
constexpr float GYRO_COUNTS_PER_DEGREE_PER_SECOND = 65.5f;  // ±500 °/s
constexpr uint8_t MPU6050_ID = 0x68;
constexpr uint8_t MPU6500_ID = 0x70;
constexpr uint8_t MOTION_ADDRESSES[] = {0x68, 0x69};

PulseOximeter pulseOximeter;
uint8_t motionAddress = 0;
bool pulseReady = false;
uint64_t nextSampleUs = 0;
uint32_t sampleRemainder = 0;
uint32_t lastPulseReportMs = 0;
uint64_t thumbMeasuredAtMs = 0;
float thumbBpm = 0.0f;
uint8_t thumbSpO2 = 0;

bool readMotionRegisters(uint8_t address, uint8_t reg, uint8_t* bytes, size_t length) {
    Wire.beginTransmission(address);
    Wire.write(reg);
    if (Wire.endTransmission() != 0 || Wire.requestFrom(address, length) != length) return false;
    for (size_t i = 0; i < length; ++i) bytes[i] = Wire.read();
    return true;
}

bool writeMotionRegister(uint8_t address, uint8_t reg, uint8_t value) {
    Wire.beginTransmission(address);
    Wire.write(reg);
    Wire.write(value);
    return Wire.endTransmission() == 0;
}

uint8_t startMotionSensor() {
    for (uint8_t address : MOTION_ADDRESSES) {
        uint8_t id;
        if (!readMotionRegisters(address, 0x75, &id, 1)) continue;
        if (id != MPU6050_ID && id != MPU6500_ID) {
            Serial.printf("I2C device at 0x%02X has unsupported chip ID 0x%02X\n", address, id);
            continue;
        }
        if (!writeMotionRegister(address, 0x6B, 0x01)) continue;  // Wake and select the clock.
        delay(100);
        if (!writeMotionRegister(address, 0x6C, 0x00) ||   // Enable all axes.
            !writeMotionRegister(address, 0x1A, 0x04) ||   // Gyroscope low-pass filter.
            !writeMotionRegister(address, 0x1B, 0x08) ||   // Gyroscope range ±500 °/s.
            !writeMotionRegister(address, 0x1C, 0x10) ||   // Accelerometer range ±8 g.
            (id == MPU6500_ID && !writeMotionRegister(address, 0x1D, 0x04))) continue;
        Serial.printf("%s ready at 0x%02X\n", id == MPU6500_ID ? "MPU-6500" : "MPU-6050", address);
        return address;
    }
    Serial.println("Motion sensor unavailable at 0x68 and 0x69");
    return 0;
}

int16_t signedReading(const uint8_t* bytes) {
    return static_cast<int16_t>((static_cast<uint16_t>(bytes[0]) << 8) | bytes[1]);
}

void setup() {
    Serial.begin(115200);
    Wire.begin(21, 22);

    // The pulse library initializes the shared I2C bus and sets its clock.
    pulseReady = pulseOximeter.begin();
    Serial.println(pulseReady ? "MAX30100 ready" : "MAX30100 unavailable; motion can still stream");

    Wire.setClock(100000);
    motionAddress = startMotionSensor();

    startWristbandWiFi();
    nextSampleUs = esp_timer_get_time();
}

void loop() {
    if (pulseReady) {
        pulseOximeter.update();
    }

    const uint32_t nowMs = millis();
    if (pulseReady && nowMs - lastPulseReportMs >= 1000) {
        lastPulseReportMs = nowMs;
        const float bpm = pulseOximeter.getHeartRate();
        thumbBpm = bpm > 0.0f && isfinite(bpm) ? bpm : 0.0f;
        const uint8_t oxygen = pulseOximeter.getSpO2();
        thumbSpO2 = thumbBpm > 0.0f && oxygen <= 100 ? oxygen : 0;
        thumbMeasuredAtMs = esp_timer_get_time() / 1000;
        Serial.printf("Thumb pulse: %.1f BPM | SpO2: %u%% | t: %llu\n", thumbBpm,
            static_cast<unsigned>(thumbSpO2), static_cast<unsigned long long>(thumbMeasuredAtMs));
    }

    const uint64_t nowUs = esp_timer_get_time();
    if (motionAddress && nowUs >= nextSampleUs) {
        // Skip missed readings instead of taking several samples back-to-back.
        if (nowUs - nextSampleUs >= MICROS_PER_SECOND / SAMPLE_RATE_HZ) {
            nextSampleUs = nowUs;
            sampleRemainder = 0;
        }
        nextSampleUs += MICROS_PER_SECOND / SAMPLE_RATE_HZ;
        sampleRemainder += MICROS_PER_SECOND % SAMPLE_RATE_HZ;
        if (sampleRemainder >= SAMPLE_RATE_HZ) {
            ++nextSampleUs;
            sampleRemainder -= SAMPLE_RATE_HZ;
        }

        uint8_t motion[14];
        if (readMotionRegisters(motionAddress, 0x3B, motion, sizeof(motion))) {
            // Two temperature bytes sit between the acceleration and rotation data.
            const MotionSample sample = {nowUs / 1000, thumbMeasuredAtMs, {
                signedReading(motion) / ACCEL_COUNTS_PER_G,
                signedReading(motion + 2) / ACCEL_COUNTS_PER_G,
                signedReading(motion + 4) / ACCEL_COUNTS_PER_G,
                signedReading(motion + 8) / GYRO_COUNTS_PER_DEGREE_PER_SECOND,
                signedReading(motion + 10) / GYRO_COUNTS_PER_DEGREE_PER_SECOND,
                signedReading(motion + 12) / GYRO_COUNTS_PER_DEGREE_PER_SECOND
            }, thumbBpm, thumbSpO2};
            Serial.printf("[%llu,%.5f,%.5f,%.5f,%.5f,%.5f,%.5f]\n",
                static_cast<unsigned long long>(sample.timestampMs),
                sample.axes[0], sample.axes[1], sample.axes[2],
                sample.axes[3], sample.axes[4], sample.axes[5]);
            sendWristbandSample(sample);
        }
    }

    delay(1);
}
