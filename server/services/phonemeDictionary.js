const dictionary = {
  a: { phonemes: ["eɪ"], stress: "letter name A" },
  accent: { phonemes: ["æ", "k", "s", "ə", "n", "t"], stress: "AC-cent" },
  analysis: { phonemes: ["ə", "n", "æ", "l", "ə", "s", "ɪ", "s"], stress: "a-NAL-y-sis" },
  chart: { phonemes: ["tʃ", "ɑː", "t"], stress: "CHART" },
  could: { phonemes: ["k", "ʊ", "d"], stress: "weak form before you" },
  customer: { phonemes: ["k", "ʌ", "s", "t", "ə", "m", "ə"], stress: "CUS-to-mer" },
  energy: { phonemes: ["e", "n", "ə", "dʒ", "i"], stress: "EN-er-gy" },
  follow: { phonemes: ["f", "ɒ", "l", "əʊ"], stress: "FOL-low" },
  improved: { phonemes: ["ɪ", "m", "p", "r", "uː", "v", "d"], stress: "im-PROVED" },
  illustrates: { phonemes: ["ɪ", "l", "ə", "s", "t", "r", "eɪ", "t", "s"], stress: "IL-lus-trates" },
  is: { phonemes: ["ɪ", "z"], stress: "weak form" },
  me: { phonemes: ["m", "iː"], stress: "ME" },
  meeting: { phonemes: ["m", "iː", "t", "ɪ", "ŋ"], stress: "MEE-ting" },
  nearest: { phonemes: ["n", "ɪə", "r", "ɪ", "s", "t"], stress: "NEAR-est" },
  onboarding: { phonemes: ["ɒ", "n", "b", "ɔː", "d", "ɪ", "ŋ"], stress: "ON-board-ing" },
  previous: { phonemes: ["p", "r", "iː", "v", "i", "ə", "s"], stress: "PREE-vi-ous" },
  process: { phonemes: ["p", "r", "əʊ", "s", "e", "s"], stress: "PRO-cess" },
  pronunciation: { phonemes: ["p", "r", "ə", "n", "ʌ", "n", "s", "i", "eɪ", "ʃ", "ə", "n"], stress: "pro-NUN-ci-A-tion" },
  quick: { phonemes: ["k", "w", "ɪ", "k"], stress: "QUICK" },
  role: { phonemes: ["r", "əʊ", "l"], stress: "ROLE" },
  schedule: { phonemes: ["ʃ", "e", "d", "j", "uː", "l"], stress: "SCHED-ule" },
  sentence: { phonemes: ["s", "e", "n", "t", "ə", "n", "s"], stress: "SEN-tence" },
  station: { phonemes: ["s", "t", "eɪ", "ʃ", "ə", "n"], stress: "STAY-shun" },
  steady: { phonemes: ["s", "t", "e", "d", "i"], stress: "STEAD-y" },
  tell: { phonemes: ["t", "e", "l"], stress: "TELL" },
  the: { phonemes: ["ð", "ə"], stress: "weak form" },
  thursday: { phonemes: ["θ", "ɜː", "z", "d", "eɪ"], stress: "THURS-day" },
  think: { phonemes: ["θ", "ɪ", "ŋ", "k"], stress: "THINK" },
  th: { phonemes: ["θ"], stress: "single sound" },
  sh: { phonemes: ["ʃ"], stress: "single sound" },
  r: { phonemes: ["r"], stress: "single letter sound" },
  where: { phonemes: ["w", "eə"], stress: "WHERE" },
  you: { phonemes: ["j", "uː"], stress: "weak form before tell" }
};

export function getWordPhonemes(word) {
  const key = normalizeWord(word);
  return dictionary[key] || buildFallbackEntry(key);
}

export function getSentencePhonemes(text) {
  return tokenizeText(text).map((word) => ({
    word,
    ...getWordPhonemes(word)
  }));
}

export function tokenizeText(text) {
  return (text || "")
    .split(/\s+/)
    .map((word) => word.replace(/(^[^a-zA-Z']+|[^a-zA-Z']+$)/g, ""))
    .filter(Boolean);
}

export function normalizeWord(word) {
  return (word || "").toLowerCase().replace(/[^a-z']/g, "").replace(/^'+|'+$/g, "");
}

function buildFallbackEntry(word) {
  return {
    phonemes: word.split("").map((letter) => fallbackPhonemes[letter] || letter),
    stress: "check word stress"
  };
}

const fallbackPhonemes = {
  a: "æ",
  e: "e",
  i: "ɪ",
  o: "ɒ",
  u: "ʌ",
  y: "i"
};
