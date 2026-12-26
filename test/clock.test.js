import test from 'node:test';
import assert from 'node:assert/strict';
import { playClock } from '../src/clock.js';

test('clock sends 24 evenly spaced ticks per beat and follows changing wind', async () => {
  const controller = new AbortController();
  const events = [];
  let now = 0;
  let windSpeed = 0;
  let ticks = 0;
  const output = {
    clockStart() { events.push(['start', now]); },
    clockTick() {
      events.push(['tick', now]);
      ticks++;
      if (ticks === 5) windSpeed = 60;
      if (ticks === 29) controller.abort();
    },
    clockStop() { events.push(['stop', now]); }
  };
  const timing = {
    now: () => now,
    sleep: async (delay) => { now += delay; }
  };

  await playClock(output, () => ({ windSpeed }), 16, 4, controller.signal, timing);
  assert.equal(events[0][0], 'start');
  assert.equal(events.at(-1)[0], 'stop');
  const times = events.filter(([type]) => type === 'tick').map(([, time]) => time);
  assert.equal(times.length, 29);
  assert.equal(times[4] - times[0], 4 * 18000 / (4 * 24));
  assert.equal(times[28] - times[4], 7200 / 4);
});

test('clock stops if sending a tick fails', async () => {
  const events = [];
  const output = {
    clockStart() { events.push('start'); },
    clockTick() { throw new Error('MIDI send failed'); },
    clockStop() { events.push('stop'); }
  };
  await assert.rejects(playClock(output, () => ({ windSpeed: 0 }), 16, 2, new AbortController().signal), /MIDI send failed/);
  assert.deepEqual(events, ['start', 'stop']);
});
