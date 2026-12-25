import JZZ from 'jzz';

export async function listPorts() {
  const engine = await JZZ();
  try {
    return engine.info().outputs.map((port) => port.name);
  } finally {
    await engine.close();
  }
}

export function resolvePort(names, selection) {
  let name;
  if (typeof selection === 'number') {
    if (!Number.isSafeInteger(selection) || selection < 1 || selection > names.length) {
      throw new Error(`MIDI output number ${selection} not found. Use --list-ports.`);
    }
    name = names[selection - 1];
  } else {
    name = selection;
  }
  const matches = names.filter((candidate) => candidate === name).length;
  if (matches === 0) throw new Error(`MIDI output not found: ${name}. Use --list-ports.`);
  if (matches > 1) throw new Error(`MIDI output name is ambiguous: ${name}. Rename or disconnect duplicate outputs.`);
  return name;
}

export async function openOutput(selection) {
  if (selection === null) {
    return {
      noteOn(channel, note, velocity) {
        console.log(`[simulated] channel ${channel} note on ${note} velocity ${velocity}`);
      },
      noteOff(channel, note) {
        console.log(`[simulated] channel ${channel} note off ${note}`);
      },
      async close() {}
    };
  }
  const engine = await JZZ();
  try {
    const names = engine.info().outputs.map((port) => port.name);
    const name = resolvePort(names, selection);
    const port = await engine.openMidiOut({ name });
    console.log(`MIDI output: ${name}`);
    return {
      noteOn(channel, note, velocity) { port.noteOn(channel - 1, note, velocity); },
      noteOff(channel, note) { port.noteOff(channel - 1, note); },
      async close() {
        try {
          await port.close();
        } finally {
          await engine.close();
        }
      }
    };
  } catch (error) {
    await engine.close();
    throw error;
  }
}
