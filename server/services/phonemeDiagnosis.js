import { getWordPhonemes, normalizeWord } from "./phonemeDictionary.js";

const coachingTips = {
  "θ": "Place the tongue lightly between the teeth and let air pass without using /s/ or /t/.",
  "ð": "Voice the sound with the tongue lightly between the teeth, as in the.",
  "ʃ": "Round the lips slightly and push air through the middle of the tongue, as in sh.",
  "eɪ": "Hold the long A glide. It should sound like STAY, not a short e.",
  "iː": "Make this vowel longer and tenser, as in see.",
  "ɪə": "Glide from short i into schwa, as in near.",
  "ɜː": "Keep the tongue central and hold the vowel, as in Thursday or work.",
  "ə": "Use a light, relaxed schwa. Do not over-pronounce this weak vowel.",
  "r": "Pull the tongue slightly back without touching the roof of the mouth.",
  "l": "Touch the tongue tip behind the upper teeth for a clear /l/.",
  "ŋ": "Finish at the back of the mouth, as in sing."
};

const confusableLetters = {
  "θ": ["s", "t", "f"],
  "ð": ["d", "z", "v"],
  "ʃ": ["s", "ch"],
  "eɪ": ["e", "æ"],
  "iː": ["ɪ", "i"],
  "ɪə": ["ɪ", "e"],
  "ɜː": ["ɔ", "ʌ", "ə"],
  r: ["l", "w"],
  l: ["r"],
  "ŋ": ["n", "g"]
};

export function buildPhonemeDiagnosis({ wordFeedback }) {
  if (!wordFeedback?.length) return [];

  return wordFeedback
    .filter((item) => item.status !== "correct")
    .map((item) => diagnoseWord(item))
    .filter((item) => item.phonemes.length > 0);
}

function diagnoseWord(item) {
  const expected = getWordPhonemes(item.word);
  const heard = item.heard ? getWordPhonemes(item.heard) : null;
  const expectedPhonemes = expected.phonemes;
  const heardPhonemes = heard?.phonemes || [];

  const phonemes = expectedPhonemes.map((symbol) => {
    const heardAs = inferHeardAs(symbol, heardPhonemes);
    const issue = item.status === "missing" ? "not produced" : heardAs ? `may sound like /${heardAs}/` : "unclear sound";

    return {
      symbol,
      score: item.status === "missing" ? 20 : heardAs ? 46 : 58,
      issue,
      heardAs,
      tip: coachingTips[symbol] || `Repeat /${symbol}/ slowly inside "${item.word}".`
    };
  });

  return {
    word: item.word,
    heard: item.heard,
    status: item.status,
    stress: expected.stress,
    score: Math.round(phonemes.reduce((sum, phoneme) => sum + phoneme.score, 0) / phonemes.length),
    phonemes: item.status === "missing" ? phonemes : phonemes.filter((phoneme) => phoneme.heardAs || isPrioritySound(phoneme.symbol)).slice(0, 4)
  };
}

function inferHeardAs(symbol, heardPhonemes) {
  if (!heardPhonemes.length) return "";
  if (heardPhonemes.includes(symbol)) return "";

  const confusables = confusableLetters[symbol] || [];
  return heardPhonemes.find((phoneme) => confusables.includes(phoneme)) || nearestSimpleSound(symbol, heardPhonemes);
}

function nearestSimpleSound(symbol, heardPhonemes) {
  const simpleSymbol = normalizeWord(symbol);
  return heardPhonemes.find((phoneme) => normalizeWord(phoneme)[0] === simpleSymbol[0]) || "";
}

function isPrioritySound(symbol) {
  return Boolean(coachingTips[symbol]);
}
