export function buildCorrectionFeedback({ targetText, transcriptText, features, template }) {
  const targetWords = tokenize(targetText);
  const spokenWords = tokenize(transcriptText);

  if (!spokenWords.length) {
    return {
      transcript: transcriptText,
      wordAccuracy: null,
      wordFeedback: [],
      extraWords: [],
      pauseFeedback: buildPauseFeedback(features, template),
      nextPractice: [],
      summary: "Transcription is not configured yet, so word-level correction is unavailable."
    };
  }

  const alignment = alignWords(targetWords, spokenWords);
  const wordFeedback = alignment
    .filter((item) => item.type !== "extra")
    .map((item) => buildWordFeedback(item));
  const extraWords = alignment.filter((item) => item.type === "extra").map((item) => item.spoken.original);
  const correctCount = wordFeedback.filter((item) => item.status === "correct").length;
  const rawAccuracy = targetWords.length ? (correctCount / targetWords.length) * 100 : 0;
  const wordAccuracy = Math.max(0, Math.round(rawAccuracy - extraWords.length * 4));
  const nextPractice = wordFeedback
    .filter((item) => item.status !== "correct")
    .slice(0, 4)
    .map((item) => item.word);

  return {
    transcript: transcriptText,
    wordAccuracy,
    wordFeedback,
    extraWords,
    pauseFeedback: buildPauseFeedback(features, template),
    nextPractice,
    summary: buildSummary(wordAccuracy, wordFeedback, extraWords)
  };
}

export function tokenize(text) {
  return (text || "")
    .split(/\s+/)
    .map((word) => ({
      original: word.replace(/(^[^a-zA-Z']+|[^a-zA-Z']+$)/g, ""),
      normalized: normalizeWord(word)
    }))
    .filter((word) => word.normalized);
}

export function alignWords(targetWords, spokenWords) {
  const rows = targetWords.length + 1;
  const cols = spokenWords.length + 1;
  const dp = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ cost: 0, action: "match" })));

  for (let i = 1; i < rows; i += 1) dp[i][0] = { cost: i, action: "missing" };
  for (let j = 1; j < cols; j += 1) dp[0][j] = { cost: j, action: "extra" };

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const same = targetWords[i - 1].normalized === spokenWords[j - 1].normalized;
      const replaceCost = dp[i - 1][j - 1].cost + (same ? 0 : 1);
      const missingCost = dp[i - 1][j].cost + 1;
      const extraCost = dp[i][j - 1].cost + 1;
      const best = Math.min(replaceCost, missingCost, extraCost);
      dp[i][j] = {
        cost: best,
        action: best === replaceCost ? (same ? "correct" : "misread") : best === missingCost ? "missing" : "extra"
      };
    }
  }

  const aligned = [];
  let i = targetWords.length;
  let j = spokenWords.length;

  while (i > 0 || j > 0) {
    const action = dp[i][j].action;
    if (action === "correct" || action === "misread") {
      aligned.unshift({ type: action, target: targetWords[i - 1], spoken: spokenWords[j - 1] });
      i -= 1;
      j -= 1;
    } else if (action === "missing") {
      aligned.unshift({ type: "missing", target: targetWords[i - 1], spoken: null });
      i -= 1;
    } else {
      aligned.unshift({ type: "extra", target: null, spoken: spokenWords[j - 1] });
      j -= 1;
    }
  }

  return aligned;
}

function buildWordFeedback(item) {
  if (item.type === "correct") {
    return {
      word: item.target.original,
      heard: item.spoken.original,
      status: "correct",
      score: 100,
      issue: "Clear",
      tip: "Keep this word consistent in the full sentence."
    };
  }

  if (item.type === "missing") {
    return {
      word: item.target.original,
      heard: "",
      status: "missing",
      score: 20,
      issue: "Missing word",
      tip: `Say "${item.target.original}" clearly before moving to the next word.`
    };
  }

  return {
    word: item.target.original,
    heard: item.spoken.original,
    status: "misread",
    score: 45,
    issue: "Different word detected",
    tip: `The target is "${item.target.original}", but the transcript heard "${item.spoken.original}". Slow down and repeat this word.`
  };
}

function buildPauseFeedback(features, template) {
  const delta = features.pauses - template.pauses;
  if (delta > 3) {
    return {
      status: "too_many",
      label: "Too many pauses",
      tip: "Practise the sentence in two smooth chunks, then remove the gap between chunks."
    };
  }
  if (delta > 1) {
    return {
      status: "slightly_fragmented",
      label: "Slightly fragmented",
      tip: "Connect function words more smoothly, especially short words like the, me, and is."
    };
  }
  return {
    status: "controlled",
    label: "Pause control is steady",
    tip: "Keep the same flow while increasing clarity."
  };
}

function buildSummary(wordAccuracy, wordFeedback, extraWords) {
  const misses = wordFeedback.filter((item) => item.status === "missing").length;
  const misreads = wordFeedback.filter((item) => item.status === "misread").length;
  if (wordAccuracy >= 92 && !extraWords.length) return "The sentence content is accurate. Focus on tone, stress and rhythm now.";
  return `${misses} missing word${misses === 1 ? "" : "s"}, ${misreads} different word${misreads === 1 ? "" : "s"}, ${extraWords.length} extra word${extraWords.length === 1 ? "" : "s"}.`;
}

function normalizeWord(word) {
  return word.toLowerCase().replace(/[^a-z']/g, "").replace(/^'+|'+$/g, "");
}
