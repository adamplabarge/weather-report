import { setTimeout as sleep } from 'node:timers/promises';
import { clockBpm } from './music.js';

export async function playClock(output, getWeather, beatsPerNote, divider, signal, timing = { now: () => performance.now(), sleep }) {
  output.clockStart();
  try {
    let nextTick = timing.now();
    while (!signal.aborted) {
      const now = timing.now();
      if (now < nextTick) {
        await timing.sleep(Math.max(1, nextTick - now), undefined, { signal });
        continue;
      }
      output.clockTick();
      const interval = 60000 / (clockBpm(getWeather().windSpeed, beatsPerNote, divider) * 24);
      nextTick += interval;
      if (nextTick <= now) nextTick = now + interval;
    }
  } finally {
    output.clockStop();
  }
}
