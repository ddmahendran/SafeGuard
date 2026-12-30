import fs from 'node:fs';
import path from 'node:path';
import { normalizeText, tokenize, type SerializedModel } from '../server/ml/vectorizer.ts';

interface DatasetRow {
  label: 0 | 1;
  text: string;
  sourceNote: string;
}

interface EvalMetrics {
  task: 'scam' | 'cyberbullying';
  algorithm: string;
  totalRawRows: number;
  duplicatesRemoved: number;
  uniqueRows: number;
  trainCount: number;
  testCount: number;
  trainClassBalance: { negative: number; positive: number };
  testClassBalance: { negative: number; positive: number };
  selectedLambda: number;
  cvF1Score: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  confusionMatrix: {
    tn: number;
    fp: number;
    fn: number;
    tp: number;
  };
  falsePositivesSample: string[];
  falseNegativesSample: string[];
  trainedAt: string;
  evaluationNote: string;
}

function parseCsv(csvContent: string): DatasetRow[] {
  const lines = csvContent.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const rows: DatasetRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const firstComma = line.indexOf(',');
    if (firstComma === -1) continue;
    const labelStr = line.slice(0, firstComma).trim();
    const rest = line.slice(firstComma + 1);

    let text = '';
    let sourceNote = '';
    if (rest.startsWith('"')) {
      let closingQuote = -1;
      for (let j = 1; j < rest.length; j++) {
        if (rest[j] === '"') {
          if (rest[j + 1] === '"') {
            j++;
          } else {
            closingQuote = j;
            break;
          }
        }
      }
      if (closingQuote === -1) continue;
      text = rest.slice(1, closingQuote).replace(/""/g, '"');
      const after = rest.slice(closingQuote + 1);
      sourceNote = after.startsWith(',') ? after.slice(1).trim() : '';
    } else {
      const nextComma = rest.indexOf(',');
      if (nextComma === -1) {
        text = rest.trim();
      } else {
        text = rest.slice(0, nextComma).trim();
        sourceNote = rest.slice(nextComma + 1).trim();
      }
    }

    const label = labelStr === '1' ? 1 : labelStr === '0' ? 0 : null;
    if (label === null || !text.trim()) continue;
    rows.push({ label, text: text.trim(), sourceNote });
  }
  return rows;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function stratifiedSplit(rows: DatasetRow[], testRatio: number, seed: number): {
  train: DatasetRow[];
  test: DatasetRow[];
} {
  const rand = mulberry32(seed);
  const pos = shuffle(rows.filter((r) => r.label === 1), rand);
  const neg = shuffle(rows.filter((r) => r.label === 0), rand);

  const posTestCount = Math.max(1, Math.round(pos.length * testRatio));
  const negTestCount = Math.max(1, Math.round(neg.length * testRatio));

  return {
    test: shuffle([...pos.slice(0, posTestCount), ...neg.slice(0, negTestCount)], rand),
    train: shuffle([...pos.slice(posTestCount), ...neg.slice(negTestCount)], rand),
  };
}

function buildVocabAndIdf(
  docs: string[][],
  maxFeatures: number,
): { vocab: Record<string, number>; idf: number[]; sortedTerms: Array<[string, number]>; charIdxSet: Set<number> } {
  const docFreq = new Map<string, number>();
  for (const tokens of docs) {
    const uniqueInDoc = new Set(tokens);
    for (const t of uniqueInDoc) {
      docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
    }
  }

  // Reserve space so char_wb n-grams never crowd out discriminative word n-grams
  const wordCap = Math.floor(maxFeatures * 0.55);
  const charCap = maxFeatures - wordCap;

  const wordTerms = [...docFreq.entries()]
    .filter(([term, df]) => !term.startsWith('c:') && df >= 1)
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .slice(0, wordCap);

  const charTerms = [...docFreq.entries()]
    .filter(([term, df]) => term.startsWith('c:') && df >= 2)
    .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0])))
    .slice(0, charCap);

  const sortedTerms = [...wordTerms, ...charTerms];
  const vocab: Record<string, number> = {};
  const idf: number[] = [];
  const charIdxSet = new Set<number>();
  const nDocs = docs.length;

  sortedTerms.forEach(([term, df], idx) => {
    vocab[term] = idx;
    idf.push(Math.log((1 + nDocs) / (1 + df)) + 1);
    if (term.startsWith('c:')) charIdxSet.add(idx);
  });

  return { vocab, idf, sortedTerms, charIdxSet };
}

function vectorizeTokens(
  tokens: string[],
  vocab: Record<string, number>,
  idf: number[],
  charWeight = 0.55,
): Array<[number, number]> {
  const counts = new Map<number, number>();
  const isCharIdx = new Map<number, boolean>();
  for (const t of tokens) {
    const idx = vocab[t];
    if (idx !== undefined) {
      counts.set(idx, (counts.get(idx) ?? 0) + 1);
      if (t.startsWith('c:')) isCharIdx.set(idx, true);
    }
  }
  const wordEntries: Array<[number, number]> = [];
  const charEntries: Array<[number, number]> = [];
  let wordNormSq = 0;
  let charNormSq = 0;

  for (const [idx, c] of counts.entries()) {
    const val = (1 + Math.log(c)) * idf[idx];
    if (isCharIdx.get(idx)) {
      charEntries.push([idx, val]);
      charNormSq += val * val;
    } else {
      wordEntries.push([idx, val]);
      wordNormSq += val * val;
    }
  }

  const wordNorm = Math.sqrt(wordNormSq);
  const charNorm = Math.sqrt(charNormSq);
  const hasWord = wordNorm > 0;
  const hasChar = charNorm > 0 && charWeight > 0;
  const scaleW = hasWord ? (hasChar ? 1 / Math.sqrt(1 + charWeight * charWeight) : 1) / wordNorm : 0;
  const scaleC = hasChar ? (hasWord ? charWeight / Math.sqrt(1 + charWeight * charWeight) : 1) / charNorm : 0;

  const entries: Array<[number, number]> = [];
  for (const [idx, val] of wordEntries) entries.push([idx, val * scaleW]);
  if (hasChar) {
    for (const [idx, val] of charEntries) entries.push([idx, val * scaleC]);
  }
  return entries;
}

function trainLinearSvm(
  xTrain: Array<Array<[number, number]>>,
  yTrain: number[],
  featureCount: number,
  seed: number,
  options: { epochs: number; lambda: number; learningRate: number },
): { weights: number[]; bias: number } {
  const weights = new Array<number>(featureCount).fill(0);
  let bias = 0;
  const rand = mulberry32(seed);
  const orderBase = Array.from({ length: xTrain.length }, (_, i) => i);

  for (let epoch = 0; epoch < options.epochs; epoch++) {
    const order = shuffle(orderBase, rand);
    const lr = options.learningRate / (1 + epoch * 0.045);

    for (const i of order) {
      const vec = xTrain[i];
      const y = yTrain[i];

      let margin = bias;
      for (const [idx, val] of vec) {
        margin += weights[idx] * val;
      }

      const decay = 1 - lr * options.lambda;
      for (let j = 0; j < weights.length; j++) {
        weights[j] *= decay;
      }

      if (y * margin < 1) {
        for (const [idx, val] of vec) {
          weights[idx] += lr * y * val;
        }
        bias += lr * y * 0.45;
      }
    }
  }

  return { weights, bias };
}

function computeF1(tp: number, fp: number, fn: number): number {
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  return precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
}

function fitHybridTfIdfAndSvm(
  task: 'scam' | 'cyberbullying',
  modelName: string,
  labels: [string, string],
  csvPath: string,
  seed: number,
  options: { maxFeatures: number; epochs: number; learningRate: number },
): { model: SerializedModel; metrics: EvalMetrics } {
  const rawCsv = fs.readFileSync(csvPath, 'utf-8');
  const rawRows = parseCsv(rawCsv);

  // Deduplicate by normalized text before splitting to prevent leakage
  const seen = new Set<string>();
  const uniqueRows: DatasetRow[] = [];
  for (const row of rawRows) {
    const key = normalizeText(row.text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueRows.push(row);
  }

  const posCount = uniqueRows.filter((r) => r.label === 1).length;
  const negCount = uniqueRows.filter((r) => r.label === 0).length;
  if (posCount === 0 || negCount === 0) {
    throw new Error(`Dataset ${csvPath} must contain both positive (1) and negative (0) examples.`);
  }

  const { train, test } = stratifiedSplit(uniqueRows, 0.25, seed);
  const ngramRange: [number, number] = [1, 2];
  const charNgramRange: [number, number] = [3, 5];

  // 5-fold cross-validation strictly on the training set to pick L2 regularization lambda
  const candidateLambdas = [0.0015, 0.003, 0.006, 0.012];
  const kFolds = 5;
  const cvRand = mulberry32(seed + 7);
  const shuffledTrain = shuffle(train, cvRand);
  let bestLambda = 0.004;
  let bestCvF1 = -1;

  for (const lambda of candidateLambdas) {
    let totalTp = 0;
    let totalFp = 0;
    let totalFn = 0;

    for (let fold = 0; fold < kFolds; fold++) {
      const valRows = shuffledTrain.filter((_, idx) => idx % kFolds === fold);
      const trRows = shuffledTrain.filter((_, idx) => idx % kFolds !== fold);
      const trTokens = trRows.map((r) => tokenize(r.text, ngramRange, charNgramRange));
      const { vocab, idf } = buildVocabAndIdf(trTokens, options.maxFeatures);
      const xTr = trTokens.map((t) => vectorizeTokens(t, vocab, idf));
      const yTr = trRows.map((r) => (r.label === 1 ? 1 : -1));
      const { weights, bias } = trainLinearSvm(xTr, yTr, idf.length, seed + fold * 13 + 5, {
        epochs: options.epochs,
        lambda,
        learningRate: options.learningRate,
      });

      for (const row of valRows) {
        const vec = vectorizeTokens(tokenize(row.text, ngramRange, charNgramRange), vocab, idf);
        let score = bias;
        for (const [idx, val] of vec) score += weights[idx] * val;
        const pred = score >= 0 ? 1 : 0;
        if (pred === 1 && row.label === 1) totalTp++;
        else if (pred === 1 && row.label === 0) totalFp++;
        else if (pred === 0 && row.label === 1) totalFn++;
      }
    }

    const cvF1 = computeF1(totalTp, totalFp, totalFn);
    if (cvF1 > bestCvF1) {
      bestCvF1 = cvF1;
      bestLambda = lambda;
    }
  }

  // Final fit on the FULL training split using CV-selected lambda
  const trainTokens = train.map((row) => tokenize(row.text, ngramRange, charNgramRange));
  const { vocab, idf, sortedTerms } = buildVocabAndIdf(trainTokens, options.maxFeatures);
  const xTrain = trainTokens.map((t) => vectorizeTokens(t, vocab, idf));
  const yTrain = train.map((r) => (r.label === 1 ? 1 : -1));

  const { weights, bias } = trainLinearSvm(xTrain, yTrain, idf.length, seed + 101, {
    epochs: options.epochs,
    lambda: bestLambda,
    learningRate: options.learningRate,
  });

  // Evaluate strictly on the untouched held-out test split
  let tp = 0;
  let tn = 0;
  let fp = 0;
  let fn = 0;
  const falsePositivesSample: string[] = [];
  const falseNegativesSample: string[] = [];

  for (const row of test) {
    const vec = vectorizeTokens(tokenize(row.text, ngramRange, charNgramRange), vocab, idf);
    let score = bias;
    for (const [idx, val] of vec) score += weights[idx] * val;
    const pred: 0 | 1 = score >= 0 ? 1 : 0;
    if (pred === 1 && row.label === 1) tp++;
    else if (pred === 0 && row.label === 0) tn++;
    else if (pred === 1 && row.label === 0) {
      fp++;
      if (falsePositivesSample.length < 3) falsePositivesSample.push(row.text);
    } else {
      fn++;
      if (falseNegativesSample.length < 3) falseNegativesSample.push(row.text);
    }
  }

  const accuracy = (tp + tn) / test.length;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1Score = computeF1(tp, fp, fn);

  const wordFeatures = sortedTerms
    .map(([term], idx) => ({ term, weight: Number(weights[idx].toFixed(4)) }))
    .filter((f) => !f.term.startsWith('c:'))
    .map((f) => ({ term: f.term.replace(/_/g, ' '), weight: f.weight }));

  const topPositiveFeatures = [...wordFeatures].sort((a, b) => b.weight - a.weight).slice(0, 15);
  const topNegativeFeatures = [...wordFeatures].sort((a, b) => a.weight - b.weight).slice(0, 15);

  const trainedAt = new Date().toISOString();
  const algorithm =
    'Hybrid TF-IDF (word 1–2 n-grams + char_wb 3–5 n-grams, OCR typo repair) + CV-tuned L2 Linear SVM';

  const model: SerializedModel = {
    modelName,
    task,
    algorithm,
    labels,
    vocab,
    idf: idf.map((v) => Number(v.toFixed(6))),
    weights: weights.map((v) => Number(v.toFixed(6))),
    bias: Number(bias.toFixed(6)),
    maxFeatures: options.maxFeatures,
    ngramRange,
    charNgramRange,
    cvF1Score: Number((bestCvF1 * 100).toFixed(2)),
    topPositiveFeatures,
    topNegativeFeatures,
    trainedAt,
    note: 'Binary linear classifier decision margin is NOT a calibrated probability and cannot guarantee 100% accuracy.',
  };

  const metrics: EvalMetrics = {
    task,
    algorithm,
    totalRawRows: rawRows.length,
    duplicatesRemoved: rawRows.length - uniqueRows.length,
    uniqueRows: uniqueRows.length,
    trainCount: train.length,
    testCount: test.length,
    trainClassBalance: {
      negative: train.filter((r) => r.label === 0).length,
      positive: train.filter((r) => r.label === 1).length,
    },
    testClassBalance: {
      negative: test.filter((r) => r.label === 0).length,
      positive: test.filter((r) => r.label === 1).length,
    },
    selectedLambda: bestLambda,
    cvF1Score: Number((bestCvF1 * 100).toFixed(2)),
    accuracy: Number((accuracy * 100).toFixed(2)),
    precision: Number((precision * 100).toFixed(2)),
    recall: Number((recall * 100).toFixed(2)),
    f1Score: Number((f1Score * 100).toFixed(2)),
    confusionMatrix: { tn, fp, fn, tp },
    falsePositivesSample,
    falseNegativesSample,
    trainedAt,
    evaluationNote:
      'Metrics computed on a stratified 75/25 held-out split after normalized-text deduplication. Lambda was tuned via 5-fold cross-validation strictly on the training split.',
  };

  return { model, metrics };
}

const rootDir = path.resolve(process.cwd());
const modelsDir = path.join(rootDir, 'ml_models');
fs.mkdirSync(modelsDir, { recursive: true });

const scamResult = fitHybridTfIdfAndSvm(
  'scam',
  'SafeGuard Scam & Phishing Hybrid Linear SVM',
  ['SAFE', 'SCAM'],
  path.join(rootDir, 'ml_datasets', 'scam_messages.csv'),
  42,
  { maxFeatures: 6000, epochs: 40, learningRate: 0.42 },
);

const bullyingResult = fitHybridTfIdfAndSvm(
  'cyberbullying',
  'SafeGuard Cyberbullying Hybrid Linear SVM',
  ['SAFE', 'CYBERBULLYING'],
  path.join(rootDir, 'ml_datasets', 'cyberbullying_messages.csv'),
  84,
  { maxFeatures: 6000, epochs: 42, learningRate: 0.42 },
);

fs.writeFileSync(path.join(modelsDir, 'scam_model.json'), JSON.stringify(scamResult.model, null, 2));
fs.writeFileSync(path.join(modelsDir, 'cyberbullying_model.json'), JSON.stringify(bullyingResult.model, null, 2));
fs.writeFileSync(
  path.join(modelsDir, 'metrics.json'),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      disclaimer:
        'Evaluation reflects performance on the bundled local curated datasets only. Real-world accuracy varies with unseen slang, obfuscation, heavy OCR noise, and multilingual text.',
      scam: scamResult.metrics,
      cyberbullying: bullyingResult.metrics,
    },
    null,
    2,
  ),
);

console.log('=== SafeGuard Local Hybrid ML Training & Evaluation ===');
for (const m of [scamResult.metrics, bullyingResult.metrics]) {
  console.log(`\nTask: ${m.task.toUpperCase()}`);
  console.log(`Unique rows: ${m.uniqueRows} (removed ${m.duplicatesRemoved} duplicates) | Train: ${m.trainCount} | Test: ${m.testCount}`);
  console.log(`5-fold CV F1: ${m.cvF1Score}% (selected lambda=${m.selectedLambda})`);
  console.log(`Held-out -> Accuracy: ${m.accuracy}% | Precision: ${m.precision}% | Recall: ${m.recall}% | F1: ${m.f1Score}%`);
  console.log(`Confusion Matrix -> TN: ${m.confusionMatrix.tn}, FP: ${m.confusionMatrix.fp}, FN: ${m.confusionMatrix.fn}, TP: ${m.confusionMatrix.tp}`);
  if (m.falsePositivesSample.length) console.log('FP samples:', m.falsePositivesSample);
  if (m.falseNegativesSample.length) console.log('FN samples:', m.falseNegativesSample);
}
