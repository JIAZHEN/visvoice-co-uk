import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getWordPhonemes } from "../server/services/phonemeDictionary.js";
import { buildPhonemeDiagnosis } from "../server/services/phonemeDiagnosis.js";

describe("phoneme dictionary", () => {
  it("returns known phonemes and stress hints for target words", () => {
    const station = getWordPhonemes("station");

    assert.deepEqual(station.phonemes, ["s", "t", "eɪ", "ʃ", "ə", "n"]);
    assert.equal(station.stress, "STAY-shun");
  });

  it("supports letter-name practice targets", () => {
    const letterA = getWordPhonemes("a");

    assert.deepEqual(letterA.phonemes, ["eɪ"]);
    assert.equal(letterA.stress, "letter name A");
  });

  it("falls back to a simple pronunciation entry for unknown words", () => {
    const entry = getWordPhonemes("demo");

    assert.deepEqual(entry.phonemes, ["d", "e", "m", "ɒ"]);
    assert.equal(entry.stress, "check word stress");
  });
});

describe("phoneme diagnosis", () => {
  it("builds sound-level feedback for missing words", () => {
    const feedback = buildPhonemeDiagnosis({
      wordFeedback: [
        {
          word: "station",
          heard: "",
          status: "missing",
          score: 20
        }
      ]
    });

    assert.equal(feedback[0].word, "station");
    assert.equal(feedback[0].score, 20);
    assert.equal(feedback[0].stress, "STAY-shun");
    assert.ok(feedback[0].phonemes.some((phoneme) => phoneme.symbol === "eɪ"));
  });

  it("builds priority sound coaching for misread words", () => {
    const feedback = buildPhonemeDiagnosis({
      wordFeedback: [
        {
          word: "station",
          heard: "stop",
          status: "misread",
          score: 45
        }
      ]
    });

    assert.equal(feedback[0].word, "station");
    assert.ok(feedback[0].phonemes.some((phoneme) => phoneme.symbol === "eɪ"));
    assert.ok(feedback[0].phonemes.some((phoneme) => phoneme.symbol === "ʃ"));
  });
});
