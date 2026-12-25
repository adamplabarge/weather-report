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
