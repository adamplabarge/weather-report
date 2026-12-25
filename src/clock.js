import { setTimeout as sleep } from 'node:timers/promises';
import { noteIntervalMs } from './music.js';

export async function playClock(output, getWeather, beatsPerNote, signal, timing = { now: () => performance.now(), sleep }) {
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
      const interval = noteIntervalMs(getWeather().windSpeed) / (beatsPerNote * 24);
      nextTick += interval;
      if (nextTick <= now) nextTick = now + interval;
    }
  } finally {
    output.clockStop();
  }
}
