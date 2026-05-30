import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { alignWords, buildCorrectionFeedback, tokenize } from "../server/services/wordAlignment.js";

describe("word alignment", () => {
  it("detects correct, missing, misread and extra words", () => {
    const target = tokenize("Could you tell me where the nearest station is?");
    const spoken = tokenize("Could you tell where nearest stop is please");
    const alignment = alignWords(target, spoken);

    assert.deepEqual(
      alignment.map((item) => item.type),
      ["correct", "correct", "correct", "missing", "correct", "missing", "correct", "misread", "correct", "extra"]
    );
  });

  it("builds actionable correction feedback", () => {
    const feedback = buildCorrectionFeedback({
      targetText: "Could you tell me where the nearest station is?",
      transcriptText: "Could you tell where nearest stop is please",
      features: { pauses: 6 },
      template: { pauses: 2 }
    });

    assert.equal(feedback.wordAccuracy, 63);
    assert.equal(feedback.extraWords[0], "please");
    assert.equal(feedback.pauseFeedback.status, "too_many");
    assert.ok(feedback.nextPractice.includes("me"));
    assert.ok(feedback.wordFeedback.some((item) => item.status === "missing"));
    assert.ok(feedback.wordFeedback.some((item) => item.status === "misread"));
  });

  it("returns unavailable feedback when transcription is missing", () => {
    const feedback = buildCorrectionFeedback({
      targetText: "Could you tell me where the nearest station is?",
      transcriptText: "",
      features: { pauses: 2 },
      template: { pauses: 2 }
    });

    assert.equal(feedback.wordAccuracy, null);
    assert.equal(feedback.wordFeedback.length, 0);
    assert.match(feedback.summary, /Transcription is not configured/);
  });
});
