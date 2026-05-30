export function extractAudioFeatures(buffer) {
  const sample = [...buffer.subarray(0, Math.min(buffer.length, 50000))];
  const normalized = sample.map((value) => Math.abs(value - 128) / 128);
  const energy = average(normalized);
  const variance = average(normalized.map((value) => Math.abs(value - energy)));
  const pauses = normalized.filter((value) => value < 0.04).length / Math.max(1, normalized.length);
  const pitch = Math.min(1, variance * 3.8);
  const duration = Math.max(1, buffer.length / 12000);
  const waveform = buildWaveform(normalized, 48);
  const stress = findStressPeaks(waveform);

  return {
    energy: round(energy),
    pitch: round(pitch),
    pauses: Math.round(pauses * 10),
    duration: round(duration),
    stress,
    waveform
  };
}

export function comparePronunciation(features, template) {
  const energyScore = closeness(features.energy, template.energy, 0.45);
  const pitchScore = closeness(features.pitch, template.pitch, 0.45);
  const pauseScore = closeness(features.pauses, template.pauses, 6);
  const durationScore = closeness(features.duration, template.duration, 5);
  const stressScore = compareStress(features.stress, template.stress);
  const overall = Math.round(energyScore * 0.24 + pitchScore * 0.24 + pauseScore * 0.18 + durationScore * 0.14 + stressScore * 0.2);

  return {
    overall,
    waveSimilarity: Math.round((energyScore + durationScore) / 2),
    toneMatch: Math.round((pitchScore + stressScore) / 2),
    issues: detectIssues(features, template),
    metrics: {
      wordStress: stressScore,
      liaison: Math.max(0, 100 - Math.abs(features.pauses - template.pauses) * 18),
      intonation: pitchScore,
      pauseControl: pauseScore
    }
  };
}

export function detectIssues(features, template) {
  const issues = [];
  if (compareStress(features.stress, template.stress) < 68) {
    issues.push({ type: "Wrong word stress", advice: "Emphasise the main content words more clearly." });
  }
  if (features.pauses > template.pauses + 2) {
    issues.push({ type: "Missing liaison", advice: "Connect short function words to the next word more smoothly." });
  }
  if (features.pitch < template.pitch * 0.65) {
    issues.push({ type: "Flat intonation", advice: "Add more pitch movement at the end of phrases." });
  }
  if (features.pauses > template.pauses + 3) {
    issues.push({ type: "Too many pauses", advice: "Practise the sentence in two larger chunks." });
  }
  return issues.length ? issues : [{ type: "Strong match", advice: "Keep the rhythm and repeat once for consistency." }];
}

export function buildWaveform(values, buckets) {
  const size = Math.ceil(values.length / buckets);
  return Array.from({ length: buckets }, (_, index) => round(average(values.slice(index * size, (index + 1) * size))));
}

export function findStressPeaks(waveform) {
  const max = Math.max(...waveform, 0.01);
  return waveform
    .map((value, index) => ({ value, position: round(index / Math.max(1, waveform.length - 1)) }))
    .filter((point) => point.value > max * 0.72)
    .slice(0, 5)
    .map((point) => point.position);
}

export function compareStress(actual, expected) {
  if (!actual.length || !expected.length) return 45;
  const deltas = expected.map((target) => Math.min(...actual.map((point) => Math.abs(point - target))));
  return Math.round(Math.max(0, 100 - average(deltas) * 180));
}

export function closeness(actual, expected, range) {
  return Math.round(Math.max(0, 100 - (Math.abs(actual - expected) / range) * 100));
}

function average(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
