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

export function resolvePorts(names, selection) {
  const selections = typeof selection === 'string' && !names.includes(selection)
    ? selection.split(',').map((name) => name.trim())
    : [selection];
  if (selections.some((name) => name === '')) {
    throw new Error('MIDI output names must not be empty.');
  }
  const selectedNames = selections.map((name) => resolvePort(names, name));
  if (new Set(selectedNames).size !== selectedNames.length) {
    throw new Error('MIDI output names must not be repeated.');
  }
  return selectedNames;
}

async function closeOutputs(ports, engine) {
  const results = await Promise.allSettled(ports.map(async (port) => port.close()));
  try {
    await engine.close();
  } catch (error) {
    results.push({ status: 'rejected', reason: error });
  }
  const errors = results.filter((result) => result.status === 'rejected').map((result) => result.reason);
  if (errors.length) throw new AggregateError(errors, `Failed to close MIDI output: ${errors.map((error) => error.message).join('; ')}`);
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
      clockStart() { console.log('[simulated] MIDI clock start'); },
      clockTick() {},
      clockStop() { console.log('[simulated] MIDI clock stop'); },
      async close() {}
    };
  }
  const engine = await JZZ();
  const ports = [];
  try {
    const names = engine.info().outputs.map((port) => port.name);
    const selectedNames = resolvePorts(names, selection);
    for (const name of selectedNames) {
      ports.push(await engine.openMidiOut({ name }));
      console.log(`MIDI output: ${name}`);
    }
    return {
      noteOn(channel, note, velocity) {
        for (const port of ports) port.noteOn(channel - 1, note, velocity);
      },
      noteOff(channel, note) {
        for (const port of ports) port.noteOff(channel - 1, note);
      },
      clockStart() { for (const port of ports) port.send([0xfa]); },
      clockTick() { for (const port of ports) port.send([0xf8]); },
      clockStop() { for (const port of ports) port.send([0xfc]); },
      async close() {
        await closeOutputs(ports, engine);
      }
    };
  } catch (error) {
    try {
      await closeOutputs(ports, engine);
    } catch (closeError) {
      throw new AggregateError([error, closeError], `${error.message}; ${closeError.message}`);
    }
    throw error;
  }
}
