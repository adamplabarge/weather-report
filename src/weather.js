const measurements = {
  temperature: 'wmoUnit:degC',
  windSpeed: 'wmoUnit:km_h-1',
  relativeHumidity: 'wmoUnit:percent'
};

export function parseObservation(data) {
  const properties = data?.properties;
  const timestamp = Date.parse(properties?.timestamp);
  if (!Number.isFinite(timestamp)) throw new Error('Observation has no valid timestamp');

  const values = {};
  for (const [name, unit] of Object.entries(measurements)) {
    const measurement = properties?.[name];
    if (measurement?.unitCode !== unit || !Number.isFinite(measurement.value)) {
      throw new Error(`Observation is missing ${name} in ${unit}`);
    }
    values[name] = measurement.value;
  }
  return { ...values, timestamp, description: properties.textDescription || 'Unknown conditions' };
}

export async function fetchObservation(config, signal) {
  const response = await fetch(`https://api.weather.gov/stations/${config.station}/observations/latest`, {
    headers: { 'User-Agent': config.userAgent, Accept: 'application/geo+json' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
  });
  if (!response.ok) throw new Error(`NWS returned HTTP ${response.status}`);
  return parseObservation(await response.json());
}
