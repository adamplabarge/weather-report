import test from 'node:test';
import assert from 'node:assert/strict';
import { parseObservation } from '../src/weather.js';

const observation = () => ({
  properties: {
    timestamp: '2026-01-01T00:00:00Z',
    textDescription: 'Cloudy',
    temperature: { unitCode: 'wmoUnit:degC', value: 0 },
    windSpeed: { unitCode: 'wmoUnit:km_h-1', value: 0 },
    relativeHumidity: { unitCode: 'wmoUnit:percent', value: 80 }
  }
});

test('accepts zero values and parses the NWS observation', () => {
  const result = parseObservation(observation());
  assert.equal(result.temperature, 0);
  assert.equal(result.windSpeed, 0);
  assert.equal(result.timestamp, Date.parse('2026-01-01T00:00:00Z'));
});

test('rejects missing data, unexpected units and invalid timestamps', () => {
  const missing = observation();
  missing.properties.temperature.value = null;
  assert.throws(() => parseObservation(missing), /missing temperature/);
  const units = observation();
  units.properties.windSpeed.unitCode = 'wmoUnit:m_s-1';
  assert.throws(() => parseObservation(units), /windSpeed/);
  const invalidDate = observation();
  invalidDate.properties.timestamp = 'not a timestamp';
  assert.throws(() => parseObservation(invalidDate), /timestamp/);
});
