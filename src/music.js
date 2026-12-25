import { Note, Scale } from '@tonaljs/tonal';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function noteIntervalMs(windSpeed) {
  return Math.round(18000 - clamp(windSpeed, 0, 60) * 180);
}

export function clockBpm(windSpeed, beatsPerNote) {
  return 60000 * beatsPerNote / noteIntervalMs(windSpeed);
}

export function createVoice(config, voiceIndex, random = Math.random) {
  const center = Note.get(config.centerNote).midi - voiceIndex * 12;
  const pitchClasses = new Set(Scale.get(`${Note.get(config.centerNote).pc} ${config.scale}`).notes
    .map((note) => Note.get(note).chroma));
  const notes = Array.from({ length: 25 }, (_, i) => center - 12 + i)
    .filter((midi) => pitchClasses.has(Note.get(Note.fromMidi(midi)).chroma));
  const recent = [];
  let previous = center;

  return (weather) => {
    const target = center + clamp((weather.temperature - 12) / 2, -8, 8);
    const choices = notes.filter((note) => !recent.includes(note));
    const weights = choices.map((note) =>
      1 / (1 + Math.abs(note - target) * 0.35 + Math.abs(note - previous) * 0.2));
    let draw = random() * weights.reduce((sum, weight) => sum + weight, 0);
    let chosen = choices.at(-1);
    for (let i = 0; i < choices.length; i++) {
      draw -= weights[i];
      if (draw < 0) {
        chosen = choices[i];
        break;
      }
    }
    previous = chosen;
    recent.push(chosen);
    if (recent.length > 3) recent.shift();
    return {
      note: chosen,
      velocity: 72,
      durationMs: Math.round(1200 + clamp(weather.relativeHumidity, 0, 100) * 28),
      intervalMs: noteIntervalMs(weather.windSpeed)
    };
  };
}
