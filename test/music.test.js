import test from 'node:test';
import assert from 'node:assert/strict';
import { Note, Scale } from '@tonaljs/tonal';
import { chooseScale, clockBpm, createVoice } from '../src/music.js';

const config = { centerNote: 'C5', scale: ['major pentatonic'], maxNote: 'G9' };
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
  const next = createVoice({ centerNote: 'Bb4', scale: ['major pentatonic'], maxNote: 'G9' }, 0, () => 0);
  const allowed = new Set(Scale.get('Bb major pentatonic').notes.map((note) => Note.get(note).chroma));
  for (let i = 0; i < 20; i++) {
    assert.ok(allowed.has(Note.get(Note.fromMidi(next(weather).note)).chroma));
  }
});

test('voices extend an octave lower while respecting the shared pitch ceiling', () => {
  const settings = { centerNote: 'C3', scale: ['major pentatonic'], maxNote: 'C4' };
  assert.equal(createVoice(settings, 0, () => 0)(weather).note, 24);
  assert.equal(createVoice(settings, 1, () => 0)(weather).note, 12);
  assert.equal(createVoice(settings, 0, () => 1 - Number.EPSILON)(weather).note, 60);
  assert.equal(createVoice({ ...settings, maxNote: 'G2' }, 0, () => 1 - Number.EPSILON)(weather).note, 43);
  for (const voiceIndex of [0, 1]) {
    const next = createVoice({ ...settings, maxNote: 'G2' }, voiceIndex);
    for (let i = 0; i < 100; i++) {
      assert.ok(next({ ...weather, temperature: 100 }).note <= 43);
    }
  }
});

test('low centers never produce notes below the MIDI range', () => {
  const next = createVoice({ centerNote: 'C1', scale: ['major pentatonic'], maxNote: 'C4' }, 1, () => 0);
  assert.equal(next(weather).note, 0);
});

test('chooses a random different scale when another is available', () => {
  const scales = ['major pentatonic', 'minor pentatonic', 'dorian'];
  assert.equal(chooseScale(scales, undefined, () => 0.99), 'dorian');
  assert.equal(chooseScale(scales, 'minor pentatonic', () => 0), 'major pentatonic');
  assert.equal(chooseScale(scales, 'minor pentatonic', () => 0.99), 'dorian');
  assert.equal(chooseScale(['dorian'], 'dorian'), 'dorian');
  assert.equal(chooseScale(['dorian', 'dorian'], 'dorian'), 'dorian');
});

test('scale changes affect the next notes while preserving recent-note avoidance', () => {
  const settings = { centerNote: 'C3', scale: ['major pentatonic', 'dorian'], maxNote: 'C4' };
  for (const voiceIndex of [0, 1]) {
    const next = createVoice(settings, voiceIndex, () => 0);
    const recent = [];
    for (let i = 0; i < 20; i++) {
      const scale = settings.scale[i % 2];
      const allowed = new Set(Scale.get(`C ${scale}`).notes.map((note) => Note.get(note).chroma));
      const { note } = next(weather, scale);
      assert.ok(allowed.has(Note.get(Note.fromMidi(note)).chroma));
      assert.ok(!recent.includes(note));
      assert.ok(note <= 60);
      recent.push(note);
      if (recent.length > 3) recent.shift();
    }
    assert.throws(() => next(weather, 'unconfigured'), /Scale not configured/);
  }
});

test('wind controls spacing and humidity controls duration within safe bounds', () => {
  const next = createVoice(config, 0, () => 0.5);
  const calm = next({ ...weather, windSpeed: 0, relativeHumidity: 0 });
  const windy = next({ ...weather, windSpeed: 100, relativeHumidity: 200 });
  assert.equal(calm.intervalMs, 52500);
  assert.equal(calm.durationMs, 6000);
  assert.equal(windy.intervalMs, 37500);
  assert.equal(windy.durationMs, 15000);
  assert.ok(windy.durationMs < windy.intervalMs);
  assert.equal(next({ ...weather, relativeHumidity: 50 }).durationMs, 10500);
});

test('note timing varies between voices and successive notes within wind-dependent bounds', () => {
  const calm = { ...weather, windSpeed: -10 };
  const windy = { ...weather, windSpeed: 100 };
  const lower = createVoice(config, 0, () => 0);
  const upper = createVoice(config, 1, () => 1 - Number.EPSILON);
  assert.equal(lower(calm).intervalMs, 45000);
  assert.equal(upper(calm).intervalMs, 60000);
  assert.equal(lower(windy).intervalMs, 30000);
  assert.equal(upper(windy).intervalMs, 45000);

  const draws = [0.5, 0, 0.5, 0.75];
  const next = createVoice(config, 0, () => draws.shift());
  assert.equal(next(weather).intervalMs, 42500);
  assert.equal(next(weather).intervalMs, 53750);
});

test('clock tempo retains its wind mapping and configured scale factor', () => {
  assert.ok(Math.abs(clockBpm(0, 16, 2) - 26.666667) < 0.001);
  assert.ok(Math.abs(clockBpm(60, 16, 2) - 66.666667) < 0.001);
  assert.equal(clockBpm(-10, 16, 2), clockBpm(0, 16, 2));
  assert.equal(clockBpm(100, 16, 2), clockBpm(60, 16, 2));
  assert.equal(clockBpm(30, 8, 2), clockBpm(30, 16, 2) / 2);
  assert.equal(clockBpm(30, 16, 1), clockBpm(30, 16, 2) * 2);
  assert.equal(clockBpm(30, 16, 4), clockBpm(30, 16, 2) / 2);
  assert.ok(Math.abs(clockBpm(30, 16, 2) - 480000 / 12600) < 1e-10);
});

test('temperature shifts the weighted choice towards higher notes', () => {
  const cold = createVoice(config, 0, () => 0.5)({ ...weather, temperature: -4 });
  const warm = createVoice(config, 0, () => 0.5)({ ...weather, temperature: 28 });
  assert.ok(warm.note > cold.note);
});
