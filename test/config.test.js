import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.js';

test('clock beat count defaults for existing configs and rejects invalid values', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'weather-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  delete config.clockBeatsPerNote;
  await writeFile(path, JSON.stringify(config));
  assert.equal((await loadConfig(path)).clockBeatsPerNote, 16);
  for (const value of [0, 33, 1.5, '16', null]) {
    await writeFile(path, JSON.stringify({ ...config, clockBeatsPerNote: value }));
    await assert.rejects(loadConfig(path), /clockBeatsPerNote/);
  }
  await writeFile(path, JSON.stringify({ ...config, clockBeatsPerNote: 8 }));
  assert.equal((await loadConfig(path)).clockBeatsPerNote, 8);
});

test('clock divider defaults to two and rejects invalid values', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'weather-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  delete config.clockDivider;
  await writeFile(path, JSON.stringify(config));
  assert.equal((await loadConfig(path)).clockDivider, 2);
  for (const value of [0, -1, 1.5, 33, '2', null]) {
    await writeFile(path, JSON.stringify({ ...config, clockDivider: value }));
    await assert.rejects(loadConfig(path), /clockDivider/);
  }
  for (const value of [1, 4, 32]) {
    await writeFile(path, JSON.stringify({ ...config, clockDivider: value }));
    assert.equal((await loadConfig(path)).clockDivider, value);
  }
});

test('maximum note defaults safely and must leave enough notes for both voices', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'weather-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  delete config.maxNote;
  await writeFile(path, JSON.stringify(config));
  assert.equal((await loadConfig(path)).maxNote, 'C4');
  for (const value of ['not a note', 'C10', null, 'C1']) {
    await writeFile(path, JSON.stringify({ ...config, maxNote: value }));
    await assert.rejects(loadConfig(path), /maxNote/);
  }
  await writeFile(path, JSON.stringify({ ...config, maxNote: 'G2' }));
  assert.equal((await loadConfig(path)).maxNote, 'G2');
});

test('validates every configured scale and supports legacy single-scale configs', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'weather-config-'));
  const path = join(dir, 'config.json');
  t.after(async () => { await unlink(path); await rmdir(dir); });
  const config = JSON.parse(await readFile('config.json', 'utf8'));
  for (const scale of [[], ['major pentatonic', 'not a scale'], [null], null]) {
    await writeFile(path, JSON.stringify({ ...config, scale }));
    await assert.rejects(loadConfig(path), /scale/i);
  }
  await writeFile(path, JSON.stringify({ ...config, maxNote: 'F1', scale: ['major', 'major pentatonic'] }));
  await assert.rejects(loadConfig(path), /major pentatonic/);
  await writeFile(path, JSON.stringify({ ...config, scale: 'dorian' }));
  assert.deepEqual((await loadConfig(path)).scale, ['dorian']);
  await writeFile(path, JSON.stringify({ ...config, scale: ['major pentatonic', 'dorian'] }));
  assert.deepEqual((await loadConfig(path)).scale, ['major pentatonic', 'dorian']);
});
