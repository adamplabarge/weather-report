import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import JZZ from 'jzz';
import { openOutput, resolvePort, resolvePorts } from '../src/midi.js';
import { playClock } from '../src/clock.js';

test('resolves an output by its listed number or exact name', () => {
  const ports = ['Interface port 4', 'Interface port 1'];
  assert.equal(resolvePort(ports, 1), 'Interface port 4');
  assert.equal(resolvePort(ports, 'Interface port 1'), 'Interface port 1');
  assert.throws(() => resolvePort(ports, 3), /not found/);
  assert.throws(() => resolvePort(ports, 'missing'), /not found/);
  assert.throws(() => resolvePort(['same', 'same'], 1), /ambiguous/);
});

test('routes both MIDI channels to the selected virtual output', async () => {
  const received = [];
  JZZ.addMidiOut('Weather test first', JZZ.Widget({
    _receive: (message) => received.push(['first', ...message])
  }));
  JZZ.addMidiOut('Weather test second', JZZ.Widget({
    _receive: (message) => received.push(['second', ...message])
  }));
  const engine = await JZZ();
  const names = engine.info().outputs.map((port) => port.name);
  const index = names.indexOf('Weather test second') + 1;
  assert.ok(index > 0);
  const output = await openOutput(index);
  output.noteOn(1, 60, 72);
  output.noteOn(2, 64, 72);
  output.noteOff(1, 60);
  output.noteOff(2, 64);
  await output.close();
  assert.deepEqual(received, [
    ['second', 0x90, 60, 72],
    ['second', 0x91, 64, 72],
    ['second', 0x80, 60, 64],
    ['second', 0x81, 64, 64]
  ]);
});

test('routes identical notes and a paced clock to every selected output', { timeout: 5000 }, async () => {
  const received = [];
  JZZ.addMidiOut('Weather multi first', JZZ.Widget({
    _receive: (message) => received.push(['first', ...message])
  }));
  JZZ.addMidiOut('Weather multi second', JZZ.Widget({
    _receive: (message) => received.push(['second', ...message])
  }));
  const output = await openOutput('Weather multi first, Weather multi second');
  output.noteOn(1, 60, 72);
  output.noteOn(2, 64, 80);
  output.noteOff(1, 60);
  output.noteOff(2, 64);
  const controller = new AbortController();
  let ticks = 0;
  const start = performance.now();
  await playClock({
    clockStart: () => output.clockStart(),
    clockTick() {
      output.clockTick();
      if (++ticks === 8) controller.abort();
    },
    clockStop: () => output.clockStop()
  }, () => ({ windSpeed: 60 }), 16, 2, controller.signal);
  assert.ok(performance.now() - start >= 90);
  await output.close();
  for (const name of ['first', 'second']) {
    assert.deepEqual(received.filter((message) => message[0] === name), [
      [name, 0x90, 60, 72],
      [name, 0x91, 64, 80],
      [name, 0x80, 60, 64],
      [name, 0x81, 64, 64],
      [name, 0xfa],
      ...Array.from({ length: 8 }, () => [name, 0xf8]),
      [name, 0xfc]
    ]);
  }
});

test('switches scale on successful polls, keeps it on failure, and stops the clock', () => {
  const preload = `
    import timers from 'node:timers/promises';
    import fs from 'node:fs/promises';
    import { syncBuiltinESMExports } from 'node:module';
    const sleep = timers.setTimeout;
    timers.setTimeout = (delay, value, options) => sleep(delay >= 300000 ? 20 : delay, value, options);
    const readFile = fs.readFile;
    fs.readFile = async (path, ...args) => {
      const contents = await readFile(path, ...args);
      if (path !== 'config.json') return contents;
      const config = JSON.parse(contents);
      config.scale = ['major pentatonic', 'dorian'];
      config.clockDivider = 4;
      return JSON.stringify(config);
    };
    Math.random = () => 0;
    syncBuiltinESMExports();
    let requests = 0;
    globalThis.fetch = async () => {
      requests++;
      if (requests === 4) {
        setTimeout(() => process.kill(process.pid, 'SIGINT'), 5);
        return { ok: false, status: 500 };
      }
      return { ok: true, json: async () => ({ properties: {
        timestamp: new Date(requests === 3 ? 0 : Date.now()).toISOString(), textDescription: 'Cloudy',
        temperature: { unitCode: 'wmoUnit:degC', value: 10 },
        windSpeed: { unitCode: 'wmoUnit:km_h-1', value: requests === 1 ? 0 : 60 },
        relativeHumidity: { unitCode: 'wmoUnit:percent', value: 80 }
      } }) };
    };
  `;
  const result = execFileSync(process.execPath, [
    '--import', `data:text/javascript,${encodeURIComponent(preload)}`, 'src/index.js'
  ], { encoding: 'utf8', stdio: 'pipe', timeout: 5000 });
  assert.equal((result.match(/KPDX .*Cloudy/g) || []).length, 4);
  assert.deepEqual(result.match(/MIDI clock: [\d.]+ BPM/g), [
    'MIDI clock: 13.3 BPM', 'MIDI clock: 33.3 BPM', 'MIDI clock: 33.3 BPM', 'MIDI clock: 33.3 BPM'
  ]);
  assert.deepEqual(result.match(/Scale: [^\n]+/g), [
    'Scale: major pentatonic', 'Scale: dorian', 'Scale: major pentatonic', 'Scale: major pentatonic'
  ]);
  assert.equal((result.match(/\[simulated\] MIDI clock start/g) || []).length, 1);
  assert.equal((result.match(/\[simulated\] MIDI clock stop/g) || []).length, 1);

  const oncePreload = `${preload}
    timers.setTimeout = (delay, value, options) => sleep(1, value, options);
    syncBuiltinESMExports();
  `;
  const once = execFileSync(process.execPath, [
    '--import', `data:text/javascript,${encodeURIComponent(oncePreload)}`, 'src/index.js', '--once'
  ], { encoding: 'utf8', stdio: 'pipe', timeout: 5000 });
  assert.equal((once.match(/\[simulated\] MIDI clock start/g) || []).length, 1);
  assert.equal((once.match(/\[simulated\] MIDI clock stop/g) || []).length, 1);
});

test('validates all selected outputs and preserves exact names containing commas', async () => {
  const received = [];
  JZZ.addMidiOut('Weather exact, output', JZZ.Widget({
    _receive: (message) => received.push([...message])
  }));
  const output = await openOutput('Weather exact, output');
  output.noteOn(1, 60, 72);
  await output.close();
  assert.deepEqual(received, [[0x90, 60, 72]]);
  const names = ['Weather exact, output', 'Weather multi first'];
  assert.deepEqual(resolvePorts(names, 'Weather exact, output'), ['Weather exact, output']);
  assert.throws(() => resolvePorts(names, 'Weather multi first,missing'), /not found/);
  assert.throws(() => resolvePorts(names, 'Weather multi first, '), /must not be empty/);
  assert.throws(() => resolvePorts(names, 'Weather multi first,Weather multi first'), /must not be repeated/);
  assert.throws(() => resolvePorts(['first', 'same', 'same'], 'first,same'), /ambiguous/);
});

test('rejects invalid and conflicting port arguments before fetching weather', () => {
  for (const args of [
    ['--port-index', '0'],
    ['--port-index', '1.5'],
    ['--port-index', '1', '--port', 'some port']
  ]) {
    assert.throws(() => execFileSync(process.execPath, ['src/index.js', ...args], { encoding: 'utf8', stdio: 'pipe' }),
      (error) => error.status === 1 && /port/i.test(error.stderr));
  }
});
