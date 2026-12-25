# Weather Report MIDI

Turn Portland International Airport (KPDX) weather observations into two slowly moving MIDI voices for an ambient modular patch. Runs on Node.js 20.11 or newer. Simulation is the default, so no MIDI device is needed to try it.

## Get started

On Windows 11 or Raspberry Pi OS, install a supported Node.js version, open a terminal in this directory, and run:

```sh
npm install
npm start -- --once
```

This fetches a live observation and prints one simulated note on each channel. Run `npm start` for continuous playback; stop with Ctrl+C. Internet access is required.

### ESI M4U eX and MIDI output

Connect the M4U eX to the computer over USB, then connect one of its MIDI jacks to the Black MIDI-CV V2 MIDI input. The [M4U eX](https://www.esi-audio.com/products/m4uex/) detects the direction of each MIDI jack automatically; its separate USB hub sockets are not MIDI jacks.

List the MIDI outputs visible to the computer:

```sh
npm start -- --list-ports
```

Choose the entry corresponding to the connected M4U eX jack, either by its **listed** number or its exact name:

```sh
npm start -- --port-index 2
npm start -- --port "Exact MIDI output name"
npm start -- --port "First MIDI output,Second MIDI output,Third MIDI output"
```

These are alternatives, not commands to run together. Separate multiple output names with commas; both voices send the same notes to every selected output on their respective channels. A complete exact name takes precedence over splitting on commas. Names containing commas cannot be included in a multi-output selection; select them individually by exact name or `--port-index`. Add `--once` to send just one note on each channel. List numbers are assigned by the app and can change when devices are connected or disconnected; they are **not necessarily the jack numbers printed on the M4U eX**. Check the operating system's port names and the interface's documentation to identify the right jack. The app displays each selected output name when it opens it, and refuses ambiguous duplicate names.

During playback the app sends a continuous MIDI clock (24 ticks per beat) and MIDI start/stop messages to every selected output. Wind controls its tempo: with the default `clockBeatsPerNote` of 16, it ranges from about 53.3 BPM when calm to 133.3 BPM at 60 km/h or higher. The tempo updates on a successful weather refresh; if a refresh fails, it keeps using the last observation. Simulation logs the tempo and clock start/stop without printing every tick. In `--once` mode the clock runs while the two notes play.

The MIDI-CV V2 manual specifies a 4-pulses-per-beat CLK output; patch CLK to a clock input on another module. The notes and clock follow independent schedules and are not phase-synchronized. Adjust `clockBeatsPerNote` (a whole number from 1 to 32) in [config.json](./config.json) to scale the tempo range: for example, 8 halves it. Despite the setting's name, randomized note spacing does not contain a fixed number of clock beats. The clock output has not been tested with the physical module.

Real MIDI output has not been tested with the M4U eX or the physical module. JZZ's native MIDI backend must be supported by your Node.js installation and system; Raspberry Pi OS needs an available ALSA sequencer. An interface must be visible to the operating system before it can be listed.

Choose the two distinct MIDI channels in [config.json](./config.json), for example `"channels": [1, 2]`, and configure the Black MIDI-CV V2 for **two independent MIDI channels** to match. See the [manufacturer's instructions and manual](https://www.ericasynths.lv/black-midi-cv-v2-69/). The module is duophonic: this app sends two note streams, not six independently controlled triggers. Connect the two pitch CV and gate outputs to your oscillators and envelopes as appropriate. For weather-influenced tone, mult a pitch CV to a filter's tracking/CV input and use an attenuator to taste; the app does not assume the module converts arbitrary MIDI CCs into filter CV. Start with low volume and modest modulation.

## Musical behavior

- Temperature biases the pitch selection up or down around the configured center; each voice chooses from the configured scale, favoring nearby notes. Voice 2 is centered one octave below voice 1. Each voice can use notes from two octaves below to one octave above its center, bounded by the MIDI note range and the shared `maxNote` ceiling.
- Each voice avoids its previous three MIDI notes. Choices are weighted and random, so the same weather can still produce movement.
- The app chooses an initial scale at random and, after each successful weather poll, chooses another configured scale at random without repeating the current one when possible. Both voices use the same scale for their next notes. A failed poll keeps the current scale.
- Each voice independently chooses a new time between note starts: 45–60 seconds when calm, decreasing to 30–45 seconds at 60 km/h or higher. Voice 2 also starts after a random delay of up to 10 seconds. Humidity controls note duration from 6 to 15 seconds.
- Changes in weather update these biases, rather than producing a new note only when an observation changes. Pitch CV can influence both pitch and filter tone if patched accordingly.

Edit [config.json](./config.json) before starting: `centerNote` (default `C3`), `maxNote` (default `C4`), a non-empty `scale` array of Tonal scale names (for example `["major pentatonic", "dorian", "minor pentatonic"]`), distinct MIDI `channels` (1–16), `station`, and `pollMinutes` (5–1440). A single scale keeps the same scale throughout; existing configurations with a single scale string are also supported. C4 is MIDI note 60. `maxNote` must leave at least four notes of each scale available to each voice so the app can avoid its recent notes. Lower notes may sound different or fall outside the useful range of your synth; start with low volume. `userAgent` identifies the app to NWS; consider adding a contact URL or email in that string as recommended by [NWS](https://www.weather.gov/documentation/services-web-api).

The app requires temperature, wind speed and humidity in the expected NWS units. An unavailable or incomplete initial observation stops startup with an error. If a later refresh fails, playback continues using the last reading and logs a warning; readings over three hours old are flagged. Weather is not medical or safety advice.

## Tests

```sh
npm test
```
