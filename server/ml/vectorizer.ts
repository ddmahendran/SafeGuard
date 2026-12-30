export interface SerializedModel {
  modelName: string;
  task: 'scam' | 'cyberbullying';
  algorithm: string;
  labels: [string, string]; // [negativeLabel, positiveLabel]
  vocab: Record<string, number>;
  idf: number[];
  weights: number[];
  bias: number;
  maxFeatures: number;
  ngramRange: [number, number];
  charNgramRange?: [number, number];
  cvF1Score?: number;
  topPositiveFeatures: Array<{ term: string; weight: number }>;
  topNegativeFeatures: Array<{ term: string; weight: number }>;
  trainedAt: string;
  note: string;
}

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'while', 'of', 'at', 'by',
  'for', 'with', 'about', 'against', 'between', 'into', 'through', 'during',
  'before', 'after', 'above', 'below', 'from', 'up', 'down', 'in', 'out',
  'on', 'off', 'over', 'under', 'again', 'further', 'then', 'once', 'here',
  'there', 'when', 'where', 'why', 'how', 'all', 'any', 'both', 'each',
  'few', 'more', 'most', 'other', 'some', 'such', 'only', 'own', 'same',
  'so', 'than', 'too', 'very', 's', 't', 'just', 'don', 'should', 'now',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'having', 'do', 'does', 'did', 'doing', 'to', 'as', 'it', 'its',
  'this', 'that', 'these', 'those', 'i', 'me', 'my', 'we', 'our', 'he',
  'him', 'his', 'she', 'her', 'they', 'them', 'their', 'what', 'which',
]);

/**
 * Repairs unmistakable OCR character slips and broken URL punctuation so
 * noisy screenshot text matches learned scam/cyberbullying patterns reliably.
 */
export function repairOcrNoise(input: string): string {
  if (!input) return '';
  return input
    // Repair broken URL schemes and dots introduced by OCR spacing
    .replace(/\b(https?)\s*:\s*\/\s*\//gi, '$1://')
    .replace(/\bwww\s*\.\s*/gi, 'www.')
    .replace(/([a-z0-9])\s*\.\s*(xyz|top|tk|ml|ga|cf|vip|click|info|shop|buzz|link|com|in|org|net|gov|apk)\b/gi, '$1.$2')
    // Repair frequent alphanumeric OCR/leetspeak substitutions
    .replace(/\b0tp\b/gi, 'otp')
    .replace(/\bkvc\b/gi, 'kyc')
    .replace(/\bky\s+c\b/gi, 'kyc')
    .replace(/\bup1\b/gi, 'upi')
    .replace(/\bp1n\b/gi, 'pin')
    .replace(/\bcvv\b/gi, 'cvv')
    .replace(/\bl0gin\b/gi, 'login')
    .replace(/\bver1fy\b/gi, 'verify')
    .replace(/\bverlfy\b/gi, 'verify')
    .replace(/\bcl1ck\b/gi, 'click')
    .replace(/\bc1ick\b/gi, 'click')
    .replace(/\bacc0unt\b/gi, 'account')
    .replace(/\bbl0cked\b/gi, 'blocked')
    .replace(/\bpa55word\b/gi, 'password')
    .replace(/\bpassw0rd\b/gi, 'password')
    .replace(/\bb4nk\b/gi, 'bank')
    .replace(/\burqent\b/gi, 'urgent')
    .replace(/\bl0ttery\b/gi, 'lottery')
    .replace(/\bw0n\b/gi, 'won')
    .replace(/\bst0pid\b/gi, 'stupid')
    .replace(/\bid10t\b/gi, 'idiot')
    .replace(/\bl0ser\b/gi, 'loser')
    .replace(/\bhack\s+y0ur\b/gi, 'hack your')
    .replace(/[|¦]/g, 'I')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
}

/**
 * Normalizes raw text while preserving meaningful signals such as URL tokens,
 * currency symbols, and digit-length patterns.
 */
export function normalizeText(input: string): string {
  if (!input || typeof input !== 'string') return '';
  return repairOcrNoise(input)
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' url_link ')
    .replace(/\bwww\.\S+/g, ' url_link ')
    .replace(/\b[a-z0-9.-]+\.(xyz|top|tk|ml|ga|cf|vip|click|info|shop|buzz|link|ru|cn)\b/g, ' suspicious_domain ')
    .replace(/(₹|rs\.?|inr|\$)\s*\d[\d,]*/g, ' currency_amount ')
    .replace(/\b\d{4,8}\b/g, ' num_code ')
    .replace(/\b\d{10,12}\b/g, ' phone_number ')
    .replace(/[^\p{L}\p{N}_!\?\s]/gu, ' ')
    .replace(/!+/g, ' exclaim_mark ')
    .replace(/\?+/g, ' question_mark ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Hybrid tokenizer combining:
 * 1) Word unigrams & bigrams (semantic context)
 * 2) Character n-grams within word boundaries (char_wb 3-5, prefixed with `c:`)
 *    for strong resilience against OCR typos and intentional character obfuscation.
 */
export function tokenize(
  input: string,
  ngramRange: [number, number] = [1, 2],
  charNgramRange?: [number, number],
): string[] {
  const clean = normalizeText(input);
  if (!clean) return [];
  const rawTokens = clean.split(' ').filter((t) => t.length >= 2 && !STOPWORDS.has(t));
  const tokens: string[] = [];

  if (ngramRange[0] <= 1) {
    for (const t of rawTokens) {
      tokens.push(t);
    }
  }
  if (ngramRange[1] >= 2) {
    for (let i = 0; i < rawTokens.length - 1; i++) {
      tokens.push(`${rawTokens[i]}_${rawTokens[i + 1]}`);
    }
  }

  if (charNgramRange && charNgramRange[1] >= charNgramRange[0]) {
    const [minC, maxC] = charNgramRange;
    for (const word of rawTokens) {
      if (word.includes('_')) continue; // skip synthetic tokens like url_link
      if (word.length < 3) continue;
      const padded = `^${word}$`;
      for (let n = minC; n <= maxC; n++) {
        if (padded.length < n) continue;
        for (let i = 0; i <= padded.length - n; i++) {
          tokens.push(`c:${padded.slice(i, i + n)}`);
        }
      }
    }
  }

  return tokens;
}

export interface SparseVector {
  indices: number[];
  values: number[];
}

export function transformTfIdf(
  text: string,
  vocab: Record<string, number>,
  idf: number[],
  ngramRange: [number, number] = [1, 2],
  charNgramRange?: [number, number],
  charWeight = 0.55,
): SparseVector {
  const tokens = tokenize(text, ngramRange, charNgramRange);
  const counts = new Map<number, number>();
  const isCharIdx = new Map<number, boolean>();
  for (const token of tokens) {
    const idx = vocab[token];
    if (idx !== undefined) {
      counts.set(idx, (counts.get(idx) ?? 0) + 1);
      if (token.startsWith('c:')) isCharIdx.set(idx, true);
    }
  }

  const wordEntries: Array<[number, number]> = [];
  const charEntries: Array<[number, number]> = [];
  let wordNormSq = 0;
  let charNormSq = 0;

  for (const [idx, count] of counts.entries()) {
    const tf = 1 + Math.log(count); // sublinear TF scaling
    const val = tf * idf[idx];
    if (isCharIdx.get(idx)) {
      charEntries.push([idx, val]);
      charNormSq += val * val;
    } else {
      wordEntries.push([idx, val]);
      wordNormSq += val * val;
    }
  }

  const indices: number[] = [];
  const values: number[] = [];
  const wordNorm = Math.sqrt(wordNormSq);
  const charNorm = Math.sqrt(charNormSq);

  // Independently normalize word and char blocks, combine with charWeight, then unit-normalize
  const hasWord = wordNorm > 0;
  const hasChar = charNorm > 0 && charWeight > 0;
  const scaleW = hasWord ? (hasChar ? 1 / Math.sqrt(1 + charWeight * charWeight) : 1) / wordNorm : 0;
  const scaleC = hasChar ? (hasWord ? charWeight / Math.sqrt(1 + charWeight * charWeight) : 1) / charNorm : 0;

  for (const [idx, val] of wordEntries) {
    indices.push(idx);
    values.push(val * scaleW);
  }
  if (hasChar) {
    for (const [idx, val] of charEntries) {
      indices.push(idx);
      values.push(val * scaleC);
    }
  }

  return { indices, values };
}

export function computeLinearDecision(model: SerializedModel, text: string): {
  decisionScore: number;
  matchedTerms: Array<{ term: string; contribution: number }>;
  vector: SparseVector;
} {
  const vector = transformTfIdf(text, model.vocab, model.idf, model.ngramRange, model.charNgramRange);
  const indexToTerm = new Map<number, string>();
  for (const [term, idx] of Object.entries(model.vocab)) {
    indexToTerm.set(idx, term);
  }

  let score = model.bias;
  const matchedTerms: Array<{ term: string; contribution: number }> = [];

  for (let i = 0; i < vector.indices.length; i++) {
    const idx = vector.indices[i];
    const val = vector.values[i];
    const contribution = model.weights[idx] * val;
    score += contribution;
    if (Math.abs(contribution) > 0.03) {
      const term = indexToTerm.get(idx);
      // Surface human-readable word terms in explanations (keep char n-grams internal to scoring)
      if (term && !term.startsWith('c:')) {
        matchedTerms.push({ term: term.replace(/_/g, ' '), contribution: Number(contribution.toFixed(4)) });
      }
    }
  }

  matchedTerms.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));

  return {
    decisionScore: Number(score.toFixed(4)),
    matchedTerms: matchedTerms.slice(0, 8),
    vector,
  };
}
