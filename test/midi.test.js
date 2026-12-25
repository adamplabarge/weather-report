import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import JZZ from 'jzz';
import { openOutput, resolvePort } from '../src/midi.js';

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
