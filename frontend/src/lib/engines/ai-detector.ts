import type { AIDetectionResult, ParagraphAIScore } from "@/lib/types";

export const AI_ENGINE_VERSION = "checker-aidetect-ts-1.1.0";
const MIN_WORDS = 40;

const AI_MARKERS = [
  "furthermore", "moreover", "additionally", "consequently", "nevertheless",
  "in conclusion", "in summary", "it is worth noting", "delve", "tapestry",
  "multifaceted", "paramount", "underscores", "comprehensive", "pivotal",
  "foster", "leveraging", "intricate",
];

function stylometricScore(text: string) {
  const words = (text.toLowerCase().match(/[a-z']+/g) || []);
  if (words.length < 10) {
    return {
      word_count: words.length,
      mean_sentence_length: words.length,
      burstiness_cv: 0.5,
      mattr_lexical_diversity: 0.5,
      trigram_repeat_rate: 0,
      discourse_marker_density_per_100w: 0,
      score: 0.5,
    };
  }

  const sents = text.split(/(?<=[.!?])\s+/).filter((s) => (s.match(/[a-z']+/gi) || []).length >= 3);
  const lengths = sents.length ? sents.map((s) => (s.match(/[a-z']+/gi) || []).length) : [words.length];
  const meanLen = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const variance = lengths.reduce((a, b) => a + (b - meanLen) ** 2, 0) / lengths.length;
  const burstinessCv = meanLen > 0 ? Math.sqrt(variance) / meanLen : 0;

  const win = Math.min(50, words.length);
  const step = Math.max(1, Math.floor(win / 2));
  const ttrs: number[] = [];
  for (let i = 0; i <= Math.max(0, words.length - win); i += step) {
    const chunk = words.slice(i, i + win);
    ttrs.push(new Set(chunk).size / chunk.length);
  }
  const mattr = ttrs.reduce((a, b) => a + b, 0) / Math.max(1, ttrs.length);

  const triCounts = new Map<string, number>();
  for (let i = 0; i < words.length - 2; i++) {
    const k = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
    triCounts.set(k, (triCounts.get(k) || 0) + 1);
  }
  let repeated = 0;
  for (const c of triCounts.values()) if (c > 1) repeated += c - 1;
  const repeatRate = repeated / Math.max(1, words.length - 2);

  const low = text.toLowerCase();
  let markerHits = 0;
  for (const m of AI_MARKERS) {
    let pos = low.indexOf(m);
    while (pos !== -1) {
      markerHits++;
      pos = low.indexOf(m, pos + m.length);
    }
  }
  const markerDensity = (markerHits / words.length) * 100;
  const avgWordLen = words.reduce((a, w) => a + w.length, 0) / words.length;

  const uniformity = Math.max(0, Math.min(1, (0.52 - burstinessCv) / 0.42));
  const markerSig = Math.max(0, Math.min(1, markerDensity / 2.2));
  const repeatSig = Math.max(0, Math.min(1, repeatRate / 0.12));
  const vocabSig = Math.max(0, Math.min(1, (avgWordLen - 4.4) / 1.8)) * (1 - Math.abs(mattr - 0.68));

  const score = Number(
    Math.max(0.05, Math.min(0.95, 0.38 * uniformity + 0.3 * markerSig + 0.17 * repeatSig + 0.15 * vocabSig)).toFixed(4)
  );

  return {
    word_count: words.length,
    mean_sentence_length: Number(meanLen.toFixed(2)),
    burstiness_cv: Number(burstinessCv.toFixed(4)),
    mattr_lexical_diversity: Number(mattr.toFixed(4)),
    trigram_repeat_rate: Number(repeatRate.toFixed(4)),
    discourse_marker_density_per_100w: Number(markerDensity.toFixed(3)),
    score,
  };
}

function classify(score: number): string {
  if (score >= 0.72) return "ai_generated_likely";
  if (score >= 0.48) return "ai_assisted_possible";
  return "human_likely";
}

export function runAiDetectionEngine(text: string): AIDetectionResult {
  const words = text.match(/[a-z']+/gi) || [];
  const wc = words.length;
  const limitations =
    "AI writing detection is statistical and non-conclusive. Scores are NOT calibrated probabilities of authorship and may produce false positives on formal academic prose, heavily edited text, or non-native English writing. Never use AI detection as the sole basis for academic discipline.";

  if (wc < MIN_WORDS) {
    return {
      status: "insufficient_text",
      detector_mode: "unavailable",
      model_name: "CheckerAI Stylometric Analyzer",
      model_version: AI_ENGINE_VERSION,
      document_score: null,
      classification: "inconclusive",
      calibration_status: "insufficient_input_length",
      analyzed_word_count: wc,
      flagged_passage_percentage: 0,
      paragraph_scores: [],
      sentence_scores: [],
      signals: { minimum_words_required: MIN_WORDS },
      limitations: `Document contains ${wc} words; at least ${MIN_WORDS} words are required. ${limitations}`,
    };
  }

  const paragraphs: ParagraphAIScore[] = [];
  let cursor = 0;
  for (const raw of text.split(/\n{2,}/)) {
    const pText = raw.trim();
    if (!pText) continue;
    let start = text.indexOf(pText, cursor);
    if (start === -1) start = cursor;
    const end = start + pText.length;
    cursor = end;
    const pwc = (pText.match(/[a-z']+/gi) || []).length;
    if (pwc < 12) continue;
    const feats = stylometricScore(pText);
    paragraphs.push({
      text: pText,
      start_char: start,
      end_char: end,
      word_count: pwc,
      score: feats.score,
      classification: classify(feats.score),
      flagged: feats.score >= 0.62,
      signals: feats,
    });
  }

  const docFeats = stylometricScore(text);
  let docScore = docFeats.score;
  let flaggedPct = docScore >= 0.62 ? 100 : 0;
  if (paragraphs.length) {
    const totalPWords = paragraphs.reduce((a, p) => a + p.word_count, 0);
    const weighted = paragraphs.reduce((a, p) => a + p.score * p.word_count, 0) / Math.max(1, totalPWords);
    docScore = Number((0.65 * weighted + 0.35 * docFeats.score).toFixed(4));
    const flaggedWords = paragraphs.filter((p) => p.flagged).reduce((a, p) => a + p.word_count, 0);
    flaggedPct = Number(((flaggedWords / Math.max(1, totalPWords)) * 100).toFixed(2));
  }

  return {
    status: "completed",
    detector_mode: "stylometric_heuristic",
    model_name: "CheckerAI Stylometric Analyzer (Burstiness + Lexical + Discourse)",
    model_version: AI_ENGINE_VERSION,
    document_score: docScore,
    classification: classify(docScore),
    calibration_status: "uncalibrated_stylometric_indicator",
    analyzed_word_count: wc,
    flagged_passage_percentage: flaggedPct,
    paragraph_scores: paragraphs,
    sentence_scores: [],
    signals: docFeats,
    limitations,
  };
}
