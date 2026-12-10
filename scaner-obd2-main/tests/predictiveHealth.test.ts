import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePredictiveHealth } from '../src/services/predictiveHealth';
import type { LiveSensorData } from '../src/types/diagnostic';

function sample(batteryV: number, engineTempC: number, fuelTrimPercent: number): LiveSensorData {
  return {
    rpm: 1500,
    batteryV,
    engineTempC,
    intakeTempC: 30,
    tpsPercent: 10,
    tpsVoltage: 0.9,
    mapKpa: 35,
    o2Voltage: 0.5,
    injectorMs: 2.2,
    ignitionAdvanceDeg: 10,
    idleControlSteps: 25,
    fuelTrimPercent,
    milOn: false,
    timestamp: Date.now(),
  };
}

describe('Predictive Health & Anomaly Detector', () => {
  test('detects charging, fuel trim and cooling anomalies with offline repair steps', () => {
    const alerts = analyzePredictiveHealth([
      sample(13.1, 100, 18),
      sample(13.0, 103, 19),
      sample(12.9, 107, 20),
      sample(12.8, 112, 21),
      sample(12.7, 118, 22),
    ]);
    assert.ok(alerts.map((alert) => alert.component).includes('charging_system'));
    assert.ok(alerts.map((alert) => alert.component).includes('fuel_system'));
    assert.ok(alerts.map((alert) => alert.component).includes('cooling_system'));
    assert.ok(alerts.every((alert) => alert.offline_repair_guide.length > 0));
  });

  test('returns no alert for normal ring buffer samples', () => {
    const alerts = analyzePredictiveHealth([
      sample(14.1, 90, 5),
      sample(14.2, 91, -4),
      sample(14.0, 92, 3),
    ]);
    assert.equal(alerts.length, 0);
  });
});
