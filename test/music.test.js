import test from 'node:test';
import assert from 'node:assert/strict';
import { Note, Scale } from '@tonaljs/tonal';
import { clockBpm, createVoice } from '../src/music.js';

const config = { centerNote: 'C5', scale: 'major pentatonic' };
const weather = { temperature: 12, windSpeed: 10, relativeHumidity: 50 };

test('voices choose scale notes without repeating any of their last three notes', () => {
  const allowed = new Set(Scale.get('C major pentatonic').notes.map((note) => Note.get(note).chroma));
  for (const voiceIndex of [0, 1]) {
    const next = createVoice(config, voiceIndex, () => 0.5);
    const recent = [];
    for (let i = 0; i < 100; i++) {
      const { note } = next(weather);
      assert.ok(allowed.has(Note.get(Note.fromMidi(note)).chroma));
      assert.ok(!recent.includes(note), `${note} repeated too soon`);
      recent.push(note);
      if (recent.length > 3) recent.shift();
    }
  }
});

test('flat-key scales work with MIDI pitch classes', () => {
  const next = createVoice({ centerNote: 'Bb4', scale: 'major pentatonic' }, 0, () => 0);
  const allowed = new Set(Scale.get('Bb major pentatonic').notes.map((note) => Note.get(note).chroma));
  for (let i = 0; i < 20; i++) {
    assert.ok(allowed.has(Note.get(Note.fromMidi(next(weather).note)).chroma));
  }
});

test('wind controls spacing and humidity controls duration within safe bounds', () => {
  const next = createVoice(config, 0, () => 0.5);
  const calm = next({ ...weather, windSpeed: 0, relativeHumidity: 0 });
  const windy = next({ ...weather, windSpeed: 100, relativeHumidity: 200 });
  assert.equal(calm.intervalMs, 18000);
  assert.equal(calm.durationMs, 1200);
  assert.equal(windy.intervalMs, 7200);
  assert.equal(windy.durationMs, 4000);
  assert.ok(windy.durationMs < windy.intervalMs);
});

test('clock tempo follows the wind-based note interval and configured beat count', () => {
  assert.ok(Math.abs(clockBpm(0, 16) - 53.333333) < 0.001);
  assert.ok(Math.abs(clockBpm(60, 16) - 133.333333) < 0.001);
  assert.equal(clockBpm(-10, 16), clockBpm(0, 16));
  assert.equal(clockBpm(100, 16), clockBpm(60, 16));
  assert.equal(clockBpm(30, 8), clockBpm(30, 16) / 2);
  const interval = createVoice(config, 0)({ ...weather, windSpeed: 30 }).intervalMs;
  assert.ok(Math.abs(clockBpm(30, 16) * interval / 60000 - 16) < 1e-10);
});

test('temperature shifts the weighted choice towards higher notes', () => {
  const cold = createVoice(config, 0, () => 0.5)({ ...weather, temperature: -4 });
  const warm = createVoice(config, 0, () => 0.5)({ ...weather, temperature: 28 });
  assert.ok(warm.note > cold.note);
});
