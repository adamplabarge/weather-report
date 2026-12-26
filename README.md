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

The MIDI-CV V2 manual specifies a 4-pulses-per-beat CLK output; patch CLK to a clock input on another module. See [MIDI signals and weather mapping](#midi-signals-and-weather-mapping) for clock speed and note details. The clock output has not been tested with the physical module.

Real MIDI output has not been tested with the M4U eX or the physical module. JZZ's native MIDI backend must be supported by your Node.js installation and system; Raspberry Pi OS needs an available ALSA sequencer. An interface must be visible to the operating system before it can be listed.

Choose the two distinct MIDI channels in [config.json](./config.json), for example `"channels": [1, 2]`, and configure the Black MIDI-CV V2 for **two independent MIDI channels** to match. See the [manufacturer's instructions and manual](https://www.ericasynths.lv/black-midi-cv-v2-69/). The module is duophonic: this app sends two note streams, not six independently controlled triggers. Connect the two pitch CV and gate outputs to your oscillators and envelopes as appropriate. For weather-influenced tone, mult a pitch CV to a filter's tracking/CV input and use an attenuator to taste; the app does not assume the module converts arbitrary MIDI CCs into filter CV. Start with low volume and modest modulation.

## MIDI signals and weather mapping

The app sends identical messages to every selected MIDI output. It sends two independent note streams on the configured channels (default 1 and 2), plus system-wide clock messages. It does **not** send MIDI CC, pitch bend, aftertouch or other modulation messages. The actual sound, envelope and response to MIDI messages depend on the receiving synth and patch.

The latest NWS observation supplies temperature in °C, wind speed in km/h and relative humidity as a percentage. Playback starts after an initial successful fetch, then polls every `pollMinutes` (default 10). The API can return the same reading on multiple polls. Older observations are ignored; failed refreshes keep the last reading. Either way playback continues, and readings over three hours old are flagged. Weather affects subsequent notes and clock ticks; it does not interrupt a note or reschedule a delay already in progress.

### Notes and gates

For each voice, the app sends **Note On** with velocity 72 and, after the note duration, **Note Off** for the same note. On the MIDI-CV V2 these normally raise and lower that voice's gate; the CV output represents its pitch. Notes can overlap between the two channels. In `--once` mode both voices start immediately, play one note each, then stop.

- **Pitch range:** Voice 1 is centered at `centerNote`; voice 2 is centered one octave lower. Each voice's candidate range extends two octaves below to one octave above its center, limited to MIDI notes 0–127 and the shared `maxNote` ceiling. Only notes in the selected scale are candidates.
- **Scale:** The app picks an initial scale at random from `scale`. After each successful poll, it randomly picks a different configured scale when possible, even if the returned observation is unchanged or older. A failed poll keeps the current scale. Both voices use the selected scale for their next notes.
- **Temperature:** Each voice's target pitch is its center, shifted by `(temperature - 12) / 2` semitones, clamped to −8 through +8 semitones. This is a bias, not a fixed note: after excluding the voice's previous three notes, each candidate has weight `1 / (1 + 0.35 × distance from target + 0.2 × distance from previous note)`. A weighted random draw selects the note. Distances are in semitones; the first previous note is the voice's center.
- **Humidity:** Note duration in milliseconds is `round(6000 + 90 × humidity)`, with humidity clamped to 0–100%. Thus gates last 6–15 seconds; 50% gives 10.5 seconds.
- **Wind:** Each voice independently chooses the time from one note start to the next: `round(45000 - 250 × wind + 15000 × random)` milliseconds, where wind is clamped to 0–60 km/h and random is in [0, 1). At calm wind this is approximately 45–60 seconds; at 60 km/h or above it is approximately 30–45 seconds. Voice 1 starts immediately; in continuous mode voice 2 starts after a random delay of up to 10 seconds.

### MIDI clock

The app sends **Start** (`0xFA`) when playback begins, **Timing Clock** (`0xF8`) continuously at 24 ticks per beat, and **Stop** (`0xFC`) when playback ends. These messages have no MIDI channel and are sent to every selected output. Simulation logs start, stop and tempo rather than each tick. In `--once` mode, the clock runs while the two notes play.

With wind in km/h clamped to 0–60, the calculation is:

```text
reference interval (ms) = round(18000 - 180 × wind)
BPM = 60000 × clockBeatsPerNote / (reference interval × clockDivider)
tick interval (ms) = 60000 / (BPM × 24)
```

With the default `clockBeatsPerNote` of 16 and `clockDivider` of 2, this gives approximately **26.7 BPM** when calm and **66.7 BPM** at 60 km/h or higher. The MIDI-CV V2's documented four CLK pulses per beat would correspond to approximately 107–267 pulses per minute at those tempos. The app attempts to pace ticks at the calculated interval, though operating-system scheduling can introduce jitter.

Adjust `clockDivider` (a whole number from 1 to 32) in [config.json](./config.json): 1 removes the division, 2 halves the base tempo, and 4 quarters it. Older configs without this setting default to 2. `clockBeatsPerNote` (also 1–32) scales the base tempo: 8 halves it and 32 doubles it relative to 16. Despite the setting's name, randomized note spacing does not contain a fixed number of clock beats. The notes and clock follow independent schedules and are not phase-synchronized.

Edit [config.json](./config.json) before starting: `centerNote` (default `C3`), `maxNote` (default `C4`), a non-empty `scale` array of Tonal scale names (for example `["major pentatonic", "dorian", "minor pentatonic"]`), distinct MIDI `channels` (1–16), `station`, and `pollMinutes` (5–1440). A single scale keeps the same scale throughout; existing configurations with a single scale string are also supported. C4 is MIDI note 60. `maxNote` must leave at least four notes of each scale available to each voice so the app can avoid its recent notes. Lower notes may sound different or fall outside the useful range of your synth; start with low volume. `userAgent` identifies the app to NWS; consider adding a contact URL or email in that string as recommended by [NWS](https://www.weather.gov/documentation/services-web-api).

The app requires temperature, wind speed and humidity in the expected NWS units. An unavailable or incomplete initial observation stops startup with an error. If a later refresh fails, playback continues using the last reading and logs a warning; readings over three hours old are flagged. Weather is not medical or safety advice.

## Tests

```sh
npm test
```
