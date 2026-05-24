import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildWaveform,
  comparePronunciation,
  compareStress,
  extractAudioFeatures
} from "../server/index.js";

describe("audio feature extraction", () => {
  it("builds a fixed-width waveform from uploaded audio bytes", () => {
    const buffer = Buffer.from(Array.from({ length: 960 }, (_, index) => (index % 64) * 4));
    const features = extractAudioFeatures(buffer);

    assert.equal(features.waveform.length, 48);
    assert.ok(features.waveform.every((value) => value >= 0 && value <= 1));
    assert.ok(features.energy > 0);
    assert.ok(features.pitch >= 0 && features.pitch <= 1);
    assert.ok(features.duration >= 1);
  });

  it("keeps silent audio stable and pause-heavy", () => {
    const features = extractAudioFeatures(Buffer.alloc(1200, 128));

    assert.equal(features.energy, 0);
    assert.equal(features.pitch, 0);
    assert.equal(features.pauses, 10);
    assert.equal(features.waveform.length, 48);
    assert.deepEqual(features.stress, []);
  });
});

describe("waveform helpers", () => {
  it("averages input samples into the requested number of buckets", () => {
    const waveform = buildWaveform([0, 0.5, 1, 0.5, 0, 1], 3);

    assert.deepEqual(waveform, [0.25, 0.75, 0.5]);
  });

  it("scores aligned stress peaks higher than missing peaks", () => {
    const aligned = compareStress([0.2, 0.55, 0.82], [0.2, 0.55, 0.82]);
    const missing = compareStress([], [0.2, 0.55, 0.82]);

    assert.equal(aligned, 100);
    assert.equal(missing, 45);
    assert.ok(aligned > missing);
  });
});

describe("pronunciation comparison", () => {
  const template = {
    energy: 0.55,
    pitch: 0.48,
    pauses: 2,
    duration: 4.2,
    stress: [0.2, 0.55, 0.82]
  };

  it("rewards close wave, tone, pause, duration and stress matches", () => {
    const result = comparePronunciation(
      { energy: 0.55, pitch: 0.48, pauses: 2, duration: 4.2, stress: [0.2, 0.55, 0.82] },
      template
    );

    assert.equal(result.overall, 100);
    assert.equal(result.waveSimilarity, 100);
    assert.equal(result.toneMatch, 100);
    assert.equal(result.metrics.wordStress, 100);
    assert.equal(result.issues[0].type, "Strong match");
  });

  it("flags flat intonation and too many pauses when features drift", () => {
    const result = comparePronunciation(
      { energy: 0.3, pitch: 0.1, pauses: 7, duration: 8.5, stress: [0.05] },
      template
    );
    const issueTypes = result.issues.map((issue) => issue.type);

    assert.ok(result.overall < 65);
    assert.ok(issueTypes.includes("Wrong word stress"));
    assert.ok(issueTypes.includes("Missing liaison"));
    assert.ok(issueTypes.includes("Flat intonation"));
    assert.ok(issueTypes.includes("Too many pauses"));
  });
});
