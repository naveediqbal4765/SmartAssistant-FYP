#pragma once
#include <Arduino.h>

struct MotionSample {
    uint64_t timestampMs;
    uint64_t thumbMeasuredAtMs;
    float axes[6];
    float thumbBpm;
    uint8_t thumbSpO2;
};

void startWristbandWiFi();
void sendWristbandSample(const MotionSample& sample);
