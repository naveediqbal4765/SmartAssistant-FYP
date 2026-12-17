#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>
#include <Wire.h>
#include <esp_timer.h>
#include <math.h>
#include "MAX30100_PulseOximeter.h"

constexpr uint32_t SAMPLE_RATE_HZ = 18;
constexpr uint32_t MICROS_PER_SECOND = 1000000;
constexpr float METERS_PER_SECOND_SQUARED_PER_G = 9.80665f;
constexpr float DEGREES_PER_RADIAN = 57.2957795f;

Adafruit_MPU6050 mpu;
PulseOximeter pulseOximeter;
bool motionReady = false;
bool pulseReady = false;
uint64_t nextSampleUs = 0;
uint32_t sampleRemainder = 0;
uint32_t lastPulseReportMs = 0;

void setup() {
    Serial.begin(115200);
    Wire.begin(21, 22);

    motionReady = mpu.begin(0x68, &Wire);
    if (motionReady) {
        mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
        mpu.setGyroRange(MPU6050_RANGE_500_DEG);
        mpu.setFilterBandwidth(MPU6050_BAND_21_HZ);
    } else {
        Serial.println("MPU-6050 unavailable on I2C address 0x68");
    }

    pulseReady = pulseOximeter.begin();
    Serial.println(pulseReady ? "MAX30100 ready" : "MAX30100 unavailable; motion can still stream");
    nextSampleUs = esp_timer_get_time();
}

void loop() {
    if (pulseReady) {
        pulseOximeter.update();
    }

    const uint64_t nowUs = esp_timer_get_time();
    if (motionReady && nowUs >= nextSampleUs) {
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

        sensors_event_t acceleration, rotation, temperature;
        if (mpu.getEvent(&acceleration, &rotation, &temperature)) {
            Serial.printf("[%llu,%.5f,%.5f,%.5f,%.5f,%.5f,%.5f]\n",
                static_cast<unsigned long long>(nowUs / 1000),
                acceleration.acceleration.x / METERS_PER_SECOND_SQUARED_PER_G,
                acceleration.acceleration.y / METERS_PER_SECOND_SQUARED_PER_G,
                acceleration.acceleration.z / METERS_PER_SECOND_SQUARED_PER_G,
                rotation.gyro.x * DEGREES_PER_RADIAN,
                rotation.gyro.y * DEGREES_PER_RADIAN,
                rotation.gyro.z * DEGREES_PER_RADIAN);
        }
    }

    const uint32_t nowMs = millis();
    if (pulseReady && nowMs - lastPulseReportMs >= 1000) {
        lastPulseReportMs = nowMs;
        const float bpm = pulseOximeter.getHeartRate();
        if (bpm > 0.0f && isfinite(bpm)) {
            Serial.printf("Thumb pulse: %.1f BPM\n", bpm);
        }
    }

    delay(1);
}
