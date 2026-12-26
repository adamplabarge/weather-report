import { setTimeout as sleep } from 'node:timers/promises';
import { loadConfig } from './config.js';
import { fetchObservation } from './weather.js';
import { chooseScale, clockBpm, createVoice } from './music.js';
import { listPorts, openOutput } from './midi.js';
import { playClock } from './clock.js';

function argumentsFrom(argv) {
  const options = { once: false, port: null, list: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--once') options.once = true;
    else if (argv[i] === '--list-ports') options.list = true;
    else if (argv[i] === '--port' || argv[i] === '--port-index') {
      const option = argv[i];
      const value = argv[++i];
      if (options.port !== null) throw new Error('Choose only one --port or --port-index.');
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${option}.`);
      if (option === '--port-index') {
        if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
          throw new Error('--port-index must be a positive whole number from --list-ports.');
        }
        options.port = Number(value);
      } else {
        options.port = value;
      }
    }
    else throw new Error(`Unknown or incomplete argument: ${argv[i]}`);
  }
  return options;
}

function logObservation(weather, station, beatsPerNote, divider, scale) {
  console.log(`${station} ${new Date(weather.timestamp).toISOString()}: ${weather.description}; ` +
    `${weather.temperature} C, wind ${weather.windSpeed} km/h, humidity ${weather.relativeHumidity.toFixed(1)}%`);
  console.log(`MIDI clock: ${clockBpm(weather.windSpeed, beatsPerNote, divider).toFixed(1)} BPM`);
  console.log(`Scale: ${scale}`);
  if (Date.now() - weather.timestamp > 3 * 60 * 60 * 1000) {
    console.warn('Warning: observation is more than three hours old.');
  }
}

async function playVoice(output, channel, nextNote, getWeather, getScale, signal, once, offset) {
  if (!once && offset) await sleep(offset, undefined, { signal });
  do {
    const event = nextNote(getWeather(), getScale());
    console.log(`Channel ${channel}: note ${event.note}, duration ${event.durationMs} ms`);
    output.noteOn(channel, event.note, event.velocity);
    try {
      await sleep(event.durationMs, undefined, { signal });
    } finally {
      output.noteOff(channel, event.note);
    }
    if (!once) await sleep(event.intervalMs - event.durationMs, undefined, { signal });
  } while (!once && !signal.aborted);
}

async function main() {
  const options = argumentsFrom(process.argv.slice(2));
  if (options.list) {
    const ports = await listPorts();
    console.log(ports.length ? ports.map((port, index) => `${index + 1}: ${port}`).join('\n') : 'No MIDI output ports found.');
    return;
  }
  const config = await loadConfig();
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  let output;
  let refreshTask;
  let refreshFailure;
  let clockTask;
  let clockFailure;
  try {
    let weather = await fetchObservation(config, controller.signal);
    let scale = chooseScale(config.scale);
    output = await openOutput(options.port);
    logObservation(weather, config.station, config.clockBeatsPerNote, config.clockDivider, scale);
    clockTask = playClock(output, () => weather, config.clockBeatsPerNote, config.clockDivider, controller.signal).catch((error) => {
      if (controller.signal.aborted && error.name === 'AbortError') return;
      clockFailure = error;
      controller.abort();
    });
    if (!options.once) {
      refreshTask = (async () => {
        while (!controller.signal.aborted) {
          await sleep(config.pollMinutes * 60000, undefined, { signal: controller.signal });
          try {
            const latest = await fetchObservation(config, controller.signal);
            if (latest.timestamp >= weather.timestamp) weather = latest;
            else console.warn('NWS returned an older observation; keeping the previous reading.');
            scale = chooseScale(config.scale, scale);
          } catch (error) {
            if (controller.signal.aborted) throw error;
            console.error(`Weather refresh failed; continuing with last observation: ${error.message}`);
          }
          logObservation(weather, config.station, config.clockBeatsPerNote, config.clockDivider, scale);
        }
      })().catch((error) => {
        if (controller.signal.aborted && error.name === 'AbortError') return;
        refreshFailure = error;
        controller.abort();
      });
    }
    const voices = config.channels.map((channel, i) =>
      playVoice(output, channel, createVoice(config, i), () => weather, () => scale, controller.signal, options.once,
        i === 0 || options.once ? 0 : Math.round(Math.random() * 10000))
        .catch((error) => {
          controller.abort();
          throw error;
        }));
    const results = await Promise.allSettled(voices);
    controller.abort();
    await clockTask;
    const failure = results.find((result) => result.status === 'rejected' && result.reason.name !== 'AbortError');
    if (failure) throw failure.reason;
    if (refreshFailure) throw refreshFailure;
    if (clockFailure) throw clockFailure;
  } finally {
    controller.abort();
    if (refreshTask) await refreshTask;
    if (clockTask) await clockTask;
    if (output) await output.close();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }
}

main().catch((error) => {
  if (error.name !== 'AbortError') {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  }
});
