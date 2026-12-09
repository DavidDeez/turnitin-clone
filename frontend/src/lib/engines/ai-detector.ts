import type { AIDetectionResult, ParagraphAIScore } from "@/lib/types";
import { hfClassifyAiText, isHuggingFaceConfigured } from "./huggingface";

export const AI_ENGINE_VERSION = "checker-aidetect-2.1.0-hybrid";
const MIN_WORDS = 40;

const STRONG_AI_LEXICON = [
  "delve", "tapestry", "multifaceted", "underscores", "pivotal", "paramount",
  "intricate", "testament", "embark", "holistic", "nuanced", "interplay",
  "foster", "leveraging", "realm", "unprecedented", "transformative", "synergy",
  "ever-evolving", "cutting-edge", "meticulous", "commendable", "noteworthy",
];

const AI_PHRASE_PATTERNS = [
  "in today's rapidly evolving",
  "it is important to note that",
  "it is worth noting that",
  "plays a crucial role in",
  "a wide range of",
  "in conclusion, it is clear",
  "on the other hand",
  "paves the way for",
  "serves as a testament",
  "offers a glimpse into",
  "in summary, the",
  "navigating the complexities",
];

const FORMAL_TRANSITIONS = [
  "furthermore", "moreover", "additionally", "consequently", "nevertheless",
  "nonetheless", "subsequently", "conversely", "accordingly", "ultimately",
];

interface ForensicSignals {
  word_count: number;
  mean_sentence_length: number;
  burstiness_cv: number;
  shannon_entropy: number;
  mattr_lexical_diversity: number;
  hapax_legomena_ratio: number;
  ngram_repeat_rate: number;
  ai_lexicon_density: number;
  transition_opener_rate: number;
  punctuation_variety: number;
  passive_voice_rate: number;
  score: number;
  reasons: string[];
}

function analyzeForensicSignals(text: string): ForensicSignals {
  const words = text.toLowerCase().match(/[a-z']+/g) || [];
  if (words.length < 10) {
    return {
      word_count: words.length,
      mean_sentence_length: words.length,
      burstiness_cv: 0.5,
      shannon_entropy: 4.5,
      mattr_lexical_diversity: 0.6,
      hapax_legomena_ratio: 0.5,
      ngram_repeat_rate: 0,
      ai_lexicon_density: 0,
      transition_opener_rate: 0,
      punctuation_variety: 0.5,
      passive_voice_rate: 0,
      score: 0.5,
      reasons: [],
    };
  }

  const sents = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => (s.match(/[a-z']+/gi) || []).length >= 3);
  const lengths = sents.length
    ? sents.map((s) => (s.match(/[a-z']+/gi) || []).length)
    : [words.length];

  // 1. Burstiness (sentence length coefficient of variation)
  const meanLen = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const variance = lengths.reduce((a, b) => a + (b - meanLen) ** 2, 0) / lengths.length;
  const burstinessCv = meanLen > 0 ? Math.sqrt(variance) / meanLen : 0;

  // 2. Shannon Word Entropy (information-theoretic predictability)
  const wordFreq = new Map<string, number>();
  for (const w of words) wordFreq.set(w, (wordFreq.get(w) || 0) + 1);
  let entropy = 0;
  let hapaxCount = 0;
  for (const c of wordFreq.values()) {
    const p = c / words.length;
    entropy -= p * Math.log2(p);
    if (c === 1) hapaxCount++;
  }
  const hapaxRatio = hapaxCount / Math.max(1, wordFreq.size);

  // 3. Moving-Average Type-Token Ratio (MATTR-50)
  const win = Math.min(50, words.length);
  const step = Math.max(1, Math.floor(win / 2));
  const ttrs: number[] = [];
  for (let i = 0; i <= Math.max(0, words.length - win); i += step) {
    const chunk = words.slice(i, i + win);
    ttrs.push(new Set(chunk).size / chunk.length);
  }
  const mattr = ttrs.reduce((a, b) => a + b, 0) / Math.max(1, ttrs.length);

  // 4. Bigram + Trigram repetition rate
  const triCounts = new Map<string, number>();
  for (let i = 0; i < words.length - 2; i++) {
    const k = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
    triCounts.set(k, (triCounts.get(k) || 0) + 1);
  }
  let repeated = 0;
  for (const c of triCounts.values()) if (c > 1) repeated += c - 1;
  const ngramRepeatRate = repeated / Math.max(1, words.length - 2);

  // 5. Tiered AI Lexicon & Stock Phrase Density
  const low = text.toLowerCase();
  let lexiconScore = 0;
  const hitWords: string[] = [];
  for (const w of STRONG_AI_LEXICON) {
    const re = new RegExp(`\\b${w}\\b`, "g");
    const m = low.match(re);
    if (m) {
      lexiconScore += m.length * 1.4;
      hitWords.push(w);
    }
  }
  for (const p of AI_PHRASE_PATTERNS) {
    if (low.includes(p)) {
      lexiconScore += 2.2;
      hitWords.push(p);
    }
  }
  for (const t of FORMAL_TRANSITIONS) {
    const re = new RegExp(`\\b${t}\\b`, "g");
    const m = low.match(re);
    if (m) lexiconScore += m.length * 0.85;
  }
  const aiLexiconDensity = (lexiconScore / words.length) * 100;

  // 6. Repetitive Formal Sentence Openers
  let formalOpeners = 0;
  for (const s of sents) {
    const firstWord = (s.toLowerCase().match(/^[a-z]+/) || [""])[0];
    if (FORMAL_TRANSITIONS.includes(firstWord) || /^(however|therefore|overall|in|as|while|this|these)$/.test(firstWord)) {
      formalOpeners++;
    }
  }
  const openerRate = formalOpeners / Math.max(1, sents.length);

  // 7. Punctuation & Stylistic Rhythm Variety (humans use ?, !, —, (), :, ; more organically)
  const punctTypes = [/[?]/, /[!]/, /[—–-]{1,2}\s/, /\([^)]+\)/, /;/, /:/].filter((re) => re.test(text)).length;
  const punctuationVariety = punctTypes / 6;

  // 8. Passive voice / nominalization pattern rate
  const passiveHits = (low.match(/\b(?:is|are|was|were|be|been|being)\s+[a-z]{4,}ed\b/g) || []).length;
  const passiveRate = passiveHits / Math.max(1, sents.length);

  // 9. Average word length + long-word clustering
  const avgWordLen = words.reduce((a, w) => a + w.length, 0) / words.length;

  // Combine into transparent 9-signal composite indicator [0.05, 0.96]
  const sBurst = Math.max(0, Math.min(1, (0.50 - burstinessCv) / 0.38));
  const sLex = Math.max(0, Math.min(1, aiLexiconDensity / 2.6));
  const sOpener = Math.max(0, Math.min(1, (openerRate - 0.12) / 0.45));
  const sRepeat = Math.max(0, Math.min(1, ngramRepeatRate / 0.11));
  const sPunct = Math.max(0, Math.min(1, (0.35 - punctuationVariety) / 0.35));
  const sPassive = Math.max(0, Math.min(1, passiveRate / 0.65));
  const sWordLen = Math.max(0, Math.min(1, (avgWordLen - 4.5) / 1.6)) * (1 - Math.abs(mattr - 0.70));
  const sLenCluster = meanLen >= 16 && meanLen <= 26 ? 0.7 : 0.25;

  const raw =
    0.24 * sBurst +
    0.26 * sLex +
    0.13 * sOpener +
    0.10 * sRepeat +
    0.08 * sPunct +
    0.07 * sPassive +
    0.07 * sWordLen +
    0.05 * sLenCluster;

  const score = Number(Math.max(0.05, Math.min(0.96, raw)).toFixed(4));

  const reasons: string[] = [];
  if (burstinessCv < 0.34 && sents.length >= 2) {
    reasons.push(`Low sentence-length burstiness (CV ${burstinessCv.toFixed(2)})`);
  }
  if (hitWords.length > 0) {
    reasons.push(`AI-associated phrasing detected (${hitWords.slice(0, 3).join(", ")})`);
  }
  if (openerRate >= 0.35 && sents.length >= 3) {
    reasons.push(`Repetitive formal sentence transitions (${Math.round(openerRate * 100)}%)`);
  }
  if (ngramRepeatRate >= 0.05) {
    reasons.push("Elevated multi-word phrase repetition");
  }
  if (passiveRate >= 0.45) {
    reasons.push("High passive-voice uniformity");
  }

  return {
    word_count: words.length,
    mean_sentence_length: Number(meanLen.toFixed(2)),
    burstiness_cv: Number(burstinessCv.toFixed(4)),
    shannon_entropy: Number(entropy.toFixed(3)),
    mattr_lexical_diversity: Number(mattr.toFixed(4)),
    hapax_legomena_ratio: Number(hapaxRatio.toFixed(4)),
    ngram_repeat_rate: Number(ngramRepeatRate.toFixed(4)),
    ai_lexicon_density: Number(aiLexiconDensity.toFixed(3)),
    transition_opener_rate: Number(openerRate.toFixed(3)),
    punctuation_variety: Number(punctuationVariety.toFixed(3)),
    passive_voice_rate: Number(passiveRate.toFixed(3)),
    score,
    reasons,
  };
}

function classify(score: number): string {
  if (score >= 0.68) return "ai_generated_likely";
  if (score >= 0.45) return "ai_assisted_possible";
  return "human_likely";
}

export function runAiDetectionEngine(text: string): AIDetectionResult {
  const words = text.match(/[a-z']+/gi) || [];
  const wc = words.length;
  const limitations =
    "AI writing detection uses a 9-signal stylometric and information-theoretic analyzer. Scores are uncalibrated statistical indicators—not conclusive proof of authorship—and can trigger false positives on formal academic prose, heavily edited drafts, or non-native English writing. Never use AI indicators alone for disciplinary decisions.";

  if (wc < MIN_WORDS) {
    return {
      status: "insufficient_text",
      detector_mode: "unavailable",
      model_name: "CheckerAI 9-Signal Stylometric Forensic Engine",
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
    const feats = analyzeForensicSignals(pText);
    const numericSignals: Record<string, number> = {
      burstiness_cv: feats.burstiness_cv,
      shannon_entropy: feats.shannon_entropy,
      mattr_lexical_diversity: feats.mattr_lexical_diversity,
      ai_lexicon_density: feats.ai_lexicon_density,
      transition_opener_rate: feats.transition_opener_rate,
    };
    paragraphs.push({
      text: pText,
      start_char: start,
      end_char: end,
      word_count: pwc,
      score: feats.score,
      classification: classify(feats.score),
      flagged: feats.score >= 0.58,
      signals: numericSignals,
    });
  }

  // Sentence-level granular scoring
  const sentenceScores: AIDetectionResult["sentence_scores"] = [];
  let sCursor = 0;
  for (const rawSent of text.split(/(?<=[.!?])\s+(?=[A-Z0-9"'“\(])|\n{2,}/)) {
    const sText = rawSent.trim();
    if (!sText) continue;
    let sStart = text.indexOf(sText, sCursor);
    if (sStart === -1) sStart = sCursor;
    const sEnd = sStart + sText.length;
    sCursor = sEnd;
    const swc = (sText.match(/[a-z']+/gi) || []).length;
    if (swc < 9) continue;
    const sf = analyzeForensicSignals(sText);
    sentenceScores.push({
      text: sText,
      start_char: sStart,
      end_char: sEnd,
      score: sf.score,
      flagged: sf.score >= 0.62,
    });
    if (sentenceScores.length >= 60) break;
  }

  const docFeats = analyzeForensicSignals(text);
  let docScore = docFeats.score;
  let flaggedPct = docScore >= 0.58 ? 100 : 0;
  if (paragraphs.length) {
    const totalPWords = paragraphs.reduce((a, p) => a + p.word_count, 0);
    const weighted = paragraphs.reduce((a, p) => a + p.score * p.word_count, 0) / Math.max(1, totalPWords);
    docScore = Number((0.6 * weighted + 0.4 * docFeats.score).toFixed(4));
    const flaggedWords = paragraphs.filter((p) => p.flagged).reduce((a, p) => a + p.word_count, 0);
    flaggedPct = Number(((flaggedWords / Math.max(1, totalPWords)) * 100).toFixed(2));
  }

  return {
    status: "completed",
    detector_mode: "stylometric_9signal_forensic",
    model_name: "CheckerAI 9-Signal Stylometric Forensic Engine (Burstiness + Entropy + Lexicon + Syntax)",
    model_version: AI_ENGINE_VERSION,
    document_score: docScore,
    classification: classify(docScore),
    calibration_status: "uncalibrated_multi_signal_indicator",
    analyzed_word_count: wc,
    flagged_passage_percentage: flaggedPct,
    paragraph_scores: paragraphs,
    sentence_scores: sentenceScores,
    signals: {
      burstiness_cv: docFeats.burstiness_cv,
      shannon_entropy: docFeats.shannon_entropy,
      mattr_lexical_diversity: docFeats.mattr_lexical_diversity,
      hapax_legomena_ratio: docFeats.hapax_legomena_ratio,
      ai_lexicon_density: docFeats.ai_lexicon_density,
      transition_opener_rate: docFeats.transition_opener_rate,
      punctuation_variety: docFeats.punctuation_variety,
      passive_voice_rate: docFeats.passive_voice_rate,
      top_reasons: docFeats.reasons,
    },
    limitations,
  };
}

/**
 * Hybrid Neural + 9-Signal AI Detector.
 * Uses free-tier Hugging Face RoBERTa classifier when HF_API_TOKEN is set,
 * blended with 9-signal stylometry, and falls back honestly when unavailable.
 */
export async function runAiDetectionEngineAsync(text: string): Promise<AIDetectionResult> {
  const base = runAiDetectionEngine(text);
  if (base.status !== "completed" || base.document_score === null || !isHuggingFaceConfigured()) {
    return base;
  }

  const docNeural = await hfClassifyAiText(text);
  if (!docNeural) return base;

  const updatedParagraphs = await Promise.all(
    base.paragraph_scores.map(async (p, idx) => {
      if (idx >= 5) return p; // respect free-tier rate limits
      const pNeural = await hfClassifyAiText(p.text);
      if (!pNeural) return p;
      const blended = Number((0.7 * pNeural.score + 0.3 * p.score).toFixed(4));
      return {
        ...p,
        score: blended,
        classification: classify(blended),
        flagged: blended >= 0.58,
      };
    })
  );

  const blendedDoc = Number((0.7 * docNeural.score + 0.3 * base.document_score).toFixed(4));
  const totalWords = updatedParagraphs.reduce((a, p) => a + p.word_count, 0);
  const flaggedWords = updatedParagraphs.filter((p) => p.flagged).reduce((a, p) => a + p.word_count, 0);
  const flaggedPct = totalWords ? Number(((flaggedWords / totalWords) * 100).toFixed(2)) : base.flagged_passage_percentage;

  return {
    ...base,
    detector_mode: "hybrid_neural_roberta+9signal",
    model_name: `${docNeural.model} + CheckerAI 9-Signal Forensic Engine`,
    document_score: blendedDoc,
    classification: classify(blendedDoc),
    calibration_status: "uncalibrated_hybrid_neural_indicator",
    flagged_passage_percentage: flaggedPct,
    paragraph_scores: updatedParagraphs,
    signals: {
      ...base.signals,
      neural_classifier_score: docNeural.score,
      neural_model: docNeural.model,
    },
  };
}
