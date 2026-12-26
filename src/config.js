import { readFile } from 'node:fs/promises';
import { Note, Scale } from '@tonaljs/tonal';
import { notesForVoice } from './music.js';

export async function loadConfig(path = 'config.json') {
  const config = JSON.parse(await readFile(path, 'utf8'));
  if (typeof config.station !== 'string' || !/^[A-Z0-9]{4}$/.test(config.station)) {
    throw new Error('station must be a four-character NWS station ID, such as KPDX');
  }
  if (typeof config.userAgent !== 'string' || !config.userAgent.trim() || /[\r\n]/.test(config.userAgent)) {
    throw new Error('userAgent must be a non-empty single-line identifier');
  }
  const note = Note.get(config.centerNote);
  if (note.midi === null || note.midi < 24 || note.midi > 103) {
    throw new Error('centerNote must be a valid note between C1 and G7');
  }
  if (typeof config.scale === 'string') config.scale = [config.scale];
  if (!Array.isArray(config.scale) || config.scale.length === 0 ||
      config.scale.some((scale) => typeof scale !== 'string' || Scale.get(`${note.pc} ${scale}`).notes.length < 4)) {
    throw new Error('scale must contain recognized scales with at least four notes each');
  }
  if (config.maxNote === undefined) config.maxNote = 'C4';
  if (typeof config.maxNote !== 'string' || Note.get(config.maxNote).midi === null) {
    throw new Error('maxNote must be a valid MIDI note between C-1 and G9');
  }
  for (const scale of config.scale) {
    for (const voiceIndex of [0, 1]) notesForVoice(config, voiceIndex, scale);
  }
  if (!Array.isArray(config.channels) || config.channels.length !== 2 ||
      config.channels.some((channel) => !Number.isInteger(channel) || channel < 1 || channel > 16) ||
      config.channels[0] === config.channels[1]) {
    throw new Error('channels must contain two distinct MIDI channels between 1 and 16');
  }
  if (!Number.isFinite(config.pollMinutes) || config.pollMinutes < 5 || config.pollMinutes > 1440) {
    throw new Error('pollMinutes must be between 5 and 1440');
  }
  if (config.clockBeatsPerNote === undefined) config.clockBeatsPerNote = 16;
  if (!Number.isInteger(config.clockBeatsPerNote) || config.clockBeatsPerNote < 1 || config.clockBeatsPerNote > 32) {
    throw new Error('clockBeatsPerNote must be a whole number between 1 and 32');
  }
  if (config.clockDivider === undefined) config.clockDivider = 2;
  if (!Number.isInteger(config.clockDivider) || config.clockDivider < 1 || config.clockDivider > 32) {
    throw new Error('clockDivider must be a whole number between 1 and 32');
  }
  return config;
}
