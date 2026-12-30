import fs from 'node:fs';
import path from 'node:path';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { computeLinearDecision, repairOcrNoise, type SerializedModel } from './vectorizer.ts';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface UnifiedScanResult {
  scanType: 'scam' | 'cyberbullying' | 'url' | 'qr' | 'image';
  prediction: string;
  isFlagged: boolean;
  riskScore: number; // 0-100 documented heuristic/model-combined score
  riskLevel: RiskLevel;
  decisionScore: number | null; // Raw SVM signed margin (NOT calibrated probability)
  decisionScoreNote: string | null;
  indicators: string[];
  matchedTerms?: Array<{ term: string; contribution: number }>;
  indicatorCategories?: string[];
  explanation: string;
  recommendations: string[];
  analysisMethod: string;
  extractedContent?: string;
  contentKind?: 'url' | 'text';
  contentType?: 'url' | 'upi' | 'text';
  urlDetails?: UrlAnalysisDetails;
  details?: {
    scam: Omit<UnifiedScanResult, 'details'> | null;
    cyberbullying: Omit<UnifiedScanResult, 'details'> | null;
  };
}

export interface UrlAnalysisDetails {
  originalUrl: string;
  normalizedScheme: string;
  hostname: string;
  pathAndQuery: string;
  usesHttps: boolean;
  isIpAddress: boolean;
  isShortener: boolean;
  subdomainCount: number;
  urlLength: number;
  staticNotice: string;
}

interface ModelCache {
  scam: SerializedModel | null;
  cyberbullying: SerializedModel | null;
  metrics: Record<string, unknown> | null;
  loadError: string | null;
}

const modelCache: ModelCache = {
  scam: null,
  cyberbullying: null,
  metrics: null,
  loadError: null,
};

function loadJsonFile<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function loadModels(): ModelCache {
  const modelsDir = path.resolve(process.cwd(), 'ml_models');
  if (!modelCache.scam) {
    modelCache.scam = loadJsonFile<SerializedModel>(path.join(modelsDir, 'scam_model.json'));
  }
  if (!modelCache.cyberbullying) {
    modelCache.cyberbullying = loadJsonFile<SerializedModel>(path.join(modelsDir, 'cyberbullying_model.json'));
  }
  if (!modelCache.metrics) {
    modelCache.metrics = loadJsonFile<Record<string, unknown>>(path.join(modelsDir, 'metrics.json'));
  }

  const missing: string[] = [];
  if (!modelCache.scam) missing.push('scam_model.json');
  if (!modelCache.cyberbullying) missing.push('cyberbullying_model.json');
  modelCache.loadError = missing.length > 0
    ? `Missing trained model file(s): ${missing.join(', ')}. Run "npx tsx scripts/trainModels.ts" to generate them.`
    : null;

  return modelCache;
}

export function getModelMetrics(): Record<string, unknown> {
  const cache = loadModels();
  if (!cache.metrics) {
    throw new Error('Model evaluation metrics file (ml_models/metrics.json) is missing.');
  }
  return cache.metrics;
}

export function scoreToRiskLevel(score: number): RiskLevel {
  if (score >= 80) return 'CRITICAL';
  if (score >= 60) return 'HIGH';
  if (score >= 35) return 'MEDIUM';
  return 'LOW';
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Converts a raw signed Linear SVM decision margin into a 0-100 risk index.
 * Clearly documented: this is a monotonic squashing of the linear margin + verified
 * contextual indicators — NOT a calibrated probability of ground-truth guilt.
 */
function marginToBaseScore(margin: number, slope = 1.65): number {
  const sig = 1 / (1 + Math.exp(-slope * margin));
  return sig * 100;
}

const URL_SHORTENERS = new Set([
  'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly',
  'cutt.ly', 'rb.gy', 'shorturl.at', 'rebrand.ly', 'tiny.cc', 'lnkd.in',
]);

const SUSPICIOUS_TLDS = new Set([
  'xyz', 'top', 'tk', 'ml', 'ga', 'cf', 'gq', 'vip', 'click', 'shop',
  'buzz', 'link', 'work', 'rest', 'cam', 'monster', 'cfd', 'sbs',
]);

const PHISHING_KEYWORDS = [
  'kyc', 'verify', 'verification', 'login', 'signin', 'secure', 'update',
  'account', 'suspend', 'blocked', 'unlock', 'refund', 'claim', 'reward',
  'prize', 'lottery', 'wallet', 'pan', 'aadhaar', 'upi', 'challan',
  'redeliver', 'parcel', 'billing', 'password', 'mpin', 'cvv', 'otp',
  'bank', 'hdfc', 'sbi', 'icici', 'axis', 'paytm', 'phonepe', 'gpay', 'netflix', 'apple', 'microsoft',
];

const BRAND_TARGETS = [
  { brand: 'sbi', officialSuffixes: ['onlinesbi.sbi', 'sbi.co.in'] },
  { brand: 'hdfc', officialSuffixes: ['hdfcbank.com'] },
  { brand: 'icici', officialSuffixes: ['icicibank.com'] },
  { brand: 'axis', officialSuffixes: ['axisbank.com'] },
  { brand: 'paytm', officialSuffixes: ['paytm.com'] },
  { brand: 'phonepe', officialSuffixes: ['phonepe.com'] },
  { brand: 'uidai', officialSuffixes: ['uidai.gov.in'] },
  { brand: 'parivahan', officialSuffixes: ['parivahan.gov.in'] },
  { brand: 'incometax', officialSuffixes: ['incometax.gov.in'] },
  { brand: 'fedex', officialSuffixes: ['fedex.com'] },
  { brand: 'amazon', officialSuffixes: ['amazon.in', 'amazon.com'] },
  { brand: 'netflix', officialSuffixes: ['netflix.com'] },
  { brand: 'apple', officialSuffixes: ['apple.com', 'icloud.com'] },
  { brand: 'microsoft', officialSuffixes: ['microsoft.com', 'live.com', 'office.com'] },
  { brand: 'google', officialSuffixes: ['google.com', 'gmail.com'] },
];

export function detectScamMessage(rawText: string, originScanType: 'scam' | 'image' | 'qr' = 'scam'): UnifiedScanResult {
  const text = rawText.trim();
  if (!text) {
    throw new Error('Please enter a message to analyze.');
  }

  const cache = loadModels();
  if (!cache.scam) {
    throw new Error(cache.loadError ?? 'Scam detection model is unavailable.');
  }

  const { decisionScore, matchedTerms } = computeLinearDecision(cache.scam, text);
  const cleanText = repairOcrNoise(text);
  const lower = cleanText.toLowerCase();

  // Contextual rule-based indicators (never trigger solely on isolated benign words like "OTP", "bank", or "urgent")
  const indicators: string[] = [];
  let contextAdjustment = 0;

  const hasUrl = /(https?:\/\/\S+|www\.\S+|\b[a-z0-9.-]+\.(xyz|top|tk|ml|ga|cf|vip|click|info|shop|buzz|link)\b)/i.test(cleanText);
  const hasUrgency = /\b(immediately|urgent|within \d+ ?(hour|hours|min|minutes)|tonight|today|expires? in|final warning|deactivat\w*|suspend\w*|blocked|arrest warrant|legal notice|court summons)\b/i.test(cleanText);
  const hasSecretRequest = /\b(share (?:your |the )?(?:otp|pin|cvv|password|mpin|code|card number|aadhaar)|enter (?:your |the )?(?:upi pin|otp|cvv|password|mpin|atm pin)|forward the \d+-digit|send (?:your )?(?:screen code|remote|otp)|anydesk|teamviewer|rustdesk|quicksupport)\b/i.test(cleanText);
  const hasMoneyDemand = /\b(pay|send|transfer|deposit|fee|charge|penalty|fine|processing fee|security deposit|clearance|collect request)\b.{0,35}(₹|rs\.?|inr|\$|\d{2,})/i.test(cleanText) || /\b(₹|rs\.?|inr)\s*\d[\d,]*.{0,25}\b(fee|deposit|penalty|fine|charge|processing|upfront)\b/i.test(cleanText);
  const hasTooGoodToBeTrue = /\b(won|winner|lottery|lucky draw|guaranteed \d+%|double your|zero risk|earn rs|daily just by|free iphone|giveaway|no cibil|direct airport job)\b/i.test(cleanText);
  const hasOfficialDoNotShareWarning = /\b(do not share|never share|never click|do not click|never scan|never ask for|banks never ask)\b/i.test(cleanText);
  const hasThreatImpersonation = /\b(cbi officer|narcotics|money laundering|seized|digital arrest|customs alert|private photos|leak)\b/i.test(cleanText);
  const hasPhoneContactPush = /\b(call|whatsapp|telegram)\b.{0,25}\b(\d{10}|manager|agent|officer|number)\b/i.test(cleanText);

  if (hasSecretRequest) {
    indicators.push('Requests sensitive credentials, OTP/PIN forwarding, or remote-access software');
    contextAdjustment += 16;
  }
  if (hasUrl && hasUrgency) {
    indicators.push('Combines urgency or account-blocking pressure with an external link');
    contextAdjustment += 14;
  }
  if (hasMoneyDemand) {
    indicators.push('Requests an upfront fee, penalty, deposit, or UPI collect approval');
    contextAdjustment += 12;
  }
  if (hasTooGoodToBeTrue) {
    indicators.push('Contains unrealistic prize, guaranteed return, or easy-income claims');
    contextAdjustment += 14;
  }
  if (hasThreatImpersonation) {
    indicators.push('Uses authority impersonation, legal threats, or extortion framing');
    contextAdjustment += 16;
  }
  if (hasUrl && /\.(xyz|top|tk|ml|ga|cf|vip|click|info|shop|buzz|link)\b/i.test(cleanText)) {
    indicators.push('Contains a link using a frequently abused or low-trust domain extension');
    contextAdjustment += 12;
  }
  if (hasPhoneContactPush && (hasUrgency || hasMoneyDemand || hasTooGoodToBeTrue)) {
    indicators.push('Pushes the recipient to call or move off-platform to WhatsApp/Telegram quickly');
    contextAdjustment += 8;
  }

  // Context-aware safeguard: genuine bank/OTP alerts explicitly warn NOT to share codes or click links
  if (hasOfficialDoNotShareWarning && !hasUrl && !hasSecretRequest && !hasMoneyDemand && !hasTooGoodToBeTrue) {
    contextAdjustment -= 22;
    indicators.push('Contains standard protective language advising users never to share OTP/PIN or click unknown links');
  }

  // If the text contains an actual URL, add a quick structural check note
  const urlMatch = cleanText.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) {
    try {
      const urlCheck = analyzeUrlStatic(urlMatch[0]);
      if (urlCheck.isFlagged) {
        indicators.push(`Embedded URL flagged (${urlCheck.riskLevel}): ${urlCheck.urlDetails?.hostname ?? 'link'}`);
        contextAdjustment += 10;
      }
    } catch {
      // Ignore malformed embedded link fragment
    }
  }

  // Blend ML decision margin score (70% weight via sigmoid mapping) + contextual adjustment
  const baseScore = marginToBaseScore(decisionScore, 2.2);
  let riskScore = clampScore(baseScore + contextAdjustment);

  // Respect benign single-keyword context (e.g., normal message mentioning "urgent" or "OTP" or "bank")
  const hasMultipleStrongFlags = indicators.filter((i) => !i.includes('standard protective language')).length >= 2;
  if (!hasSecretRequest && !hasMoneyDemand && !hasTooGoodToBeTrue && !hasThreatImpersonation && !hasUrl && hasOfficialDoNotShareWarning) {
    riskScore = Math.min(riskScore, 28);
  }

  const isScam = decisionScore >= 0.08 || riskScore >= 55 || (hasSecretRequest && hasUrgency) || hasMultipleStrongFlags;
  const finalScore = isScam ? Math.max(riskScore, 52) : Math.min(riskScore, 44);
  const riskLevel = scoreToRiskLevel(finalScore);
  const prediction = isScam ? 'SCAM' : 'SAFE';

  if (indicators.length === 0) {
    if (isScam) {
      indicators.push('Message phrasing closely resembles known scam patterns in the local training dataset');
    } else {
      indicators.push('No high-risk phishing links, credential requests, or coercive payment patterns detected');
    }
  }

  const explanation = isScam
    ? `The local TF-IDF + Linear SVM model and contextual rules flagged this message as likely scam/phishing (risk score ${finalScore}/100, raw margin ${decisionScore > 0 ? '+' : ''}${decisionScore}). Review the highlighted indicators before taking any action.`
    : `No strong scam or phishing pattern was found (risk score ${finalScore}/100, raw margin ${decisionScore > 0 ? '+' : ''}${decisionScore}). Ordinary mentions of words like bank, OTP, or urgent alone do not automatically classify a message as a scam.`;

  const recommendations = isScam
    ? [
        'Do not click links, scan payment QR codes, or install remote-access apps mentioned in this message.',
        'Never share OTPs, UPI PINs, CVV codes, passwords, or Aadhaar/PAN copies over calls, SMS, or WhatsApp.',
        'Verify any bank, utility, or courier claim independently using the official app or helpline printed on your card/bill.',
        'If money was already transferred or credentials exposed, call India’s Cyber Crime Helpline (1930) immediately and report at https://cybercrime.gov.in/.',
      ]
    : [
        'Even when a message scores low risk, stay cautious before clicking unfamiliar links or transferring money.',
        'Verify unexpected requests directly through a separate trusted channel or official mobile app.',
        'Never share one-time passwords (OTPs) or UPI PINs to receive money.',
      ];

  // Ensure lower isn't flagged unused if we add future refinements
  void lower;

  return {
    scanType: originScanType,
    prediction,
    isFlagged: isScam,
    riskScore: finalScore,
    riskLevel,
    decisionScore,
    decisionScoreNote: 'Raw Linear SVM signed margin (positive leans SCAM, negative leans SAFE). This is not a calibrated probability and cannot guarantee 100% accuracy.',
    indicators,
    matchedTerms,
    explanation,
    recommendations,
    analysisMethod: 'Local TF-IDF + L2 Linear SVM + contextual heuristic indicators (no external AI APIs)',
  };
}

export function detectCyberbullying(rawText: string, originScanType: 'cyberbullying' | 'image' | 'qr' = 'cyberbullying'): UnifiedScanResult {
  const text = rawText.trim();
  if (!text) {
    throw new Error('Please enter a message to analyze.');
  }

  const cache = loadModels();
  if (!cache.cyberbullying) {
    throw new Error(cache.loadError ?? 'Cyberbullying detection model is unavailable.');
  }

  const { decisionScore, matchedTerms } = computeLinearDecision(cache.cyberbullying, text);
  const cleanText = repairOcrNoise(text);

  // Rule-assisted keyword indicator categories (explicitly distinguished from the binary ML model)
  const categoryChecks: Array<{ category: string; regex: RegExp; detail: string }> = [
    {
      category: 'Insulting language',
      regex: /\b(idiot|stupid|dumb|moron|loser|pathetic|worthless|clown|fool|brainless|incompetent|disgrace|garbage|trash|ugly|hideous)\b/i,
      detail: 'Contains derogatory or demeaning personal labels',
    },
    {
      category: 'Harassment',
      regex: /\b(nobody likes|everyone laughs|delete (your|all)|spamming|keep calling you names|stay away from|quit (school|college)|crybaby|weirdo|creep|shut up|get out of)\b/i,
      detail: 'Shows targeted exclusion, humiliation, or persistent harassment phrasing',
    },
    {
      category: 'Threatening language',
      regex: /\b(beat you up|hurt you|watch your back|find out where you live|i know your address|end up in the hospital|smash your|leak your|ruin your reputation|show up outside|regret it|drop dead|disappear from this world|hack your profile|spread fake rumors|edited pictures)\b/i,
      detail: 'Contains physical, reputational, doxxing, or intimidation threats',
    },
    {
      category: 'Abusive language',
      regex: /\b(filthy|disgusting|scumbag|jerk|parasite|vile|rat|coward|liar|nasty|freak|moron|trash)\b/i,
      detail: 'Uses harsh abusive or dehumanizing descriptors',
    },
    {
      category: 'Hate-related language',
      regex: /\b(people like you|your kind|go back to where|from your religion|from your region|those immigrants|do not belong|inferior and disgusting|banned from studying|curse on society)\b/i,
      detail: 'Contains group-based hostility or exclusionary language',
    },
  ];

  const indicatorCategories: string[] = [];
  const indicators: string[] = [];
  let patternBoost = 0;

  for (const check of categoryChecks) {
    if (check.regex.test(cleanText)) {
      indicatorCategories.push(check.category);
      indicators.push(`${check.category}: ${check.detail} (rule-based indicator)`);
      patternBoost += check.category === 'Threatening language' ? 18 : check.category === 'Hate-related language' ? 16 : 9;
    }
  }

  const baseScore = marginToBaseScore(decisionScore, 2.3);
  let riskScore = clampScore(baseScore + patternBoost);

  const hasThreat = indicatorCategories.includes('Threatening language');
  const isHarmful = decisionScore >= 0.05 || indicatorCategories.length >= 2 || hasThreat || riskScore >= 58;
  const finalScore = isHarmful ? Math.max(riskScore, hasThreat ? 78 : 54) : Math.min(riskScore, 42);
  const riskLevel = scoreToRiskLevel(finalScore);
  const prediction = isHarmful ? 'CYBERBULLYING' : 'SAFE';

  if (indicators.length === 0) {
    if (isHarmful) {
      indicators.push('Overall wording matches harmful patterns learned by the binary classification model');
    } else {
      indicators.push('No insulting, harassing, threatening, or hate-related indicators were detected');
    }
  }

  const explanation = isHarmful
    ? `The local binary Linear SVM classifier flagged this text as potentially harmful (risk score ${finalScore}/100, raw decision margin ${decisionScore > 0 ? '+' : ''}${decisionScore}). Note: the ML model outputs a binary decision (SAFE vs CYBERBULLYING); any specific categories listed below come from transparent keyword indicators rather than a multi-class ML prediction.`
    : `No strong cyberbullying signal was detected (risk score ${finalScore}/100, raw decision margin ${decisionScore > 0 ? '+' : ''}${decisionScore}). Constructive disagreement, neutral questions, and ordinary feedback are not treated as harassment.`;

  const recommendations = isHarmful
    ? [
        'Do not retaliate or respond directly to abusive messages — preserve calm and avoid escalating the thread.',
        'Capture screenshots showing usernames, timestamps, profile links, and complete message context before blocking.',
        'Use the platform’s built-in block, mute, and report tools to limit further contact.',
        'Share evidence with a trusted parent, faculty member, employer, or counselor, especially if threats are involved.',
        'For serious online harassment, blackmail, or threats in India, submit a report at https://cybercrime.gov.in/ or call 1930.',
      ]
    : [
        'If a message still feels uncomfortable or coercive in context, trust your judgment and save a copy.',
        'Automated models can miss subtle sarcasm, coded slang, or implicit threats — seek human support whenever needed.',
      ];

  return {
    scanType: originScanType,
    prediction,
    isFlagged: isHarmful,
    riskScore: finalScore,
    riskLevel,
    decisionScore,
    decisionScoreNote: 'Binary Linear SVM signed margin (NOT a calibrated probability). Category labels below are rule-based indicators, not multi-class ML predictions.',
    indicators,
    matchedTerms,
    indicatorCategories,
    explanation,
    recommendations,
    analysisMethod: 'Local TF-IDF + L2 Linear SVM (binary classification) + transparent rule-based indicators',
  };
}

export function analyzeUrlStatic(rawInput: string, originScanType: 'url' | 'qr' = 'url'): UnifiedScanResult {
  let trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Please enter a website URL to inspect.');
  }

  // Block dangerous non-http executable schemes immediately without evaluating them
  const lowerRaw = trimmed.toLowerCase();
  if (lowerRaw.startsWith('javascript:') || lowerRaw.startsWith('data:') || lowerRaw.startsWith('vbscript:')) {
    return {
      scanType: originScanType,
      prediction: 'SUSPICIOUS URL',
      isFlagged: true,
      riskScore: 95,
      riskLevel: 'CRITICAL',
      decisionScore: null,
      decisionScoreNote: null,
      indicators: ['Uses an executable URI scheme (javascript:/data:/vbscript:) instead of a normal web address'],
      explanation: 'This link uses a potentially dangerous browser script or embedded data scheme and must not be opened or pasted into the address bar.',
      recommendations: [
        'Do not open or interact with this link.',
        'Delete the message or close the source window where you encountered it.',
      ],
      analysisMethod: 'Static URL structural analysis only (no live website request was made)',
      urlDetails: {
        originalUrl: trimmed.slice(0, 300),
        normalizedScheme: lowerRaw.split(':')[0] + ':',
        hostname: 'N/A',
        pathAndQuery: '',
        usesHttps: false,
        isIpAddress: false,
        isShortener: false,
        subdomainCount: 0,
        urlLength: trimmed.length,
        staticNotice: 'Static check only — SafeGuard never fetches, renders, or executes submitted URLs.',
      },
    };
  }

  // If the user forgot the scheme, prepend http:// solely for static parsing and mark clearly
  const hadExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  const parseTarget = hadExplicitScheme ? trimmed : `http://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(parseTarget);
  } catch {
    throw new Error('Invalid URL format. Please enter a valid web address such as https://example.com.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || (!hostname.includes('.') && !/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) && !hostname.includes(':'))) {
    throw new Error('Please enter a valid domain name or IP address.');
  }

  const pathAndQuery = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  const usesHttps = hadExplicitScheme ? parsed.protocol === 'https:' : false;
  const isIpAddress = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(':');
  const isShortener = URL_SHORTENERS.has(hostname) || URL_SHORTENERS.has(hostname.replace(/^www\./, ''));
  const labels = hostname.split('.');
  const tld = labels[labels.length - 1] ?? '';
  const subdomainCount = isIpAddress ? 0 : Math.max(0, labels.length - 2);

  let riskScore = 0;
  const indicators: string[] = [];

  if (!usesHttps) {
    riskScore += hadExplicitScheme ? 18 : 10;
    indicators.push(
      hadExplicitScheme
        ? 'Uses unencrypted HTTP instead of HTTPS'
        : 'No HTTPS scheme specified — connection security cannot be inferred',
    );
  } else {
    indicators.push('Uses HTTPS (note: HTTPS only encrypts transit and does NOT prove a site is legitimate or safe)');
  }

  if (isIpAddress) {
    riskScore += 32;
    indicators.push('Uses a raw IP address instead of a registered domain name');
  }

  if (isShortener) {
    riskScore += 24;
    indicators.push(`Uses a URL shortening service (${hostname}) that conceals the final destination`);
  }

  if (parsed.username || parsed.password || trimmed.includes('@')) {
    riskScore += 28;
    indicators.push('Contains an "@" symbol or embedded credentials trick often used to disguise the real host');
  }

  if (hostname.includes('xn--')) {
    riskScore += 26;
    indicators.push('Contains Punycode (xn--), which can be used for look-alike homograph domains');
  }

  if (SUSPICIOUS_TLDS.has(tld)) {
    riskScore += 20;
    indicators.push(`Uses a top-level domain (.${tld}) frequently observed in disposable phishing pages`);
  }

  if (subdomainCount >= 3) {
    riskScore += 18;
    indicators.push(`Excessive subdomain nesting (${subdomainCount} subdomains), which can mislead users about the root domain`);
  }

  if (trimmed.length > 75) {
    const extra = trimmed.length > 120 ? 18 : 10;
    riskScore += extra;
    indicators.push(`Unusually long URL (${trimmed.length} characters), sometimes used to hide parameters or real hosts`);
  }

  const hyphenCount = (hostname.match(/-/g) ?? []).length;
  if (hyphenCount >= 2) {
    riskScore += 14;
    indicators.push(`Hostname contains multiple hyphens (${hyphenCount}), a common pattern in spoofed domains`);
  }

  if (/\.(apk|exe|bat|scr|msi|zip|rar)(\?|$)/i.test(parsed.pathname)) {
    riskScore += 26;
    indicators.push('Links directly to a downloadable executable or archive file');
  }

  const lowerFull = `${hostname}${pathAndQuery}`.toLowerCase();
  const matchedKeywords = PHISHING_KEYWORDS.filter((kw) => lowerFull.includes(kw));
  if (matchedKeywords.length >= 2) {
    riskScore += Math.min(26, matchedKeywords.length * 7);
    indicators.push(`Contains multiple sensitive/phishing-associated keywords: ${matchedKeywords.slice(0, 6).join(', ')}`);
  } else if (matchedKeywords.length === 1 && !usesHttps) {
    riskScore += 8;
    indicators.push(`Contains sensitive keyword "${matchedKeywords[0]}" over a non-HTTPS URL`);
  }

  // Brand impersonation check (brand appears in hostname but not matching official domain suffix)
  for (const target of BRAND_TARGETS) {
    if (hostname.includes(target.brand)) {
      const isOfficial = target.officialSuffixes.some(
        (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`),
      );
      if (!isOfficial) {
        riskScore += 30;
        indicators.push(`Possible brand impersonation: contains "${target.brand}" outside official domain(s) (${target.officialSuffixes.join(', ')})`);
        break;
      }
    }
  }

  if (/[^\x20-\x7E]/.test(trimmed) || trimmed.includes('//', 8)) {
    riskScore += 14;
    indicators.push('Contains unusual non-ASCII characters or extra double slashes inside the path');
  }

  const finalScore = clampScore(riskScore);
  const riskLevel = scoreToRiskLevel(finalScore);
  const isSuspicious = finalScore >= 35;
  const prediction = finalScore >= 60 ? 'SUSPICIOUS URL' : finalScore >= 35 ? 'CAUTION' : 'LOW RISK';

  const explanation =
    finalScore >= 60
      ? `Static structural inspection found multiple high-risk indicators (score ${finalScore}/100). This check is offline and does not contact the website or verify live threat-intelligence feeds.`
      : finalScore >= 35
        ? `Static structural inspection found some caution signals (score ${finalScore}/100). Verify the domain independently before entering any personal or payment information.`
        : `Static structural inspection found few obvious structural red flags (score ${finalScore}/100). IMPORTANT: this is NOT a live website reputation check and does not guarantee the website is safe.`;

  const recommendations = isSuspicious
    ? [
        'Do not open this URL directly or enter passwords, OTPs, UPI PINs, or card details on it.',
        'Navigate manually by typing the official website address or using the verified mobile app.',
        'If this link came from an SMS/email claiming to be a bank or government agency, report it at https://cybercrime.gov.in/.',
      ]
    : [
        'Static inspection cannot confirm whether a website is genuinely owned by the brand or recently compromised.',
        'Double-check the exact root domain name (immediately before the final slash) before logging in.',
        'Remember: HTTPS only encrypts traffic and does not guarantee trustworthiness.',
      ];

  return {
    scanType: originScanType,
    prediction,
    isFlagged: finalScore >= 50,
    riskScore: finalScore,
    riskLevel,
    decisionScore: null,
    decisionScoreNote: null,
    indicators,
    explanation,
    recommendations,
    analysisMethod: 'Static URL structural analysis (offline — URL was never visited, fetched, or executed)',
    urlDetails: {
      originalUrl: trimmed,
      normalizedScheme: hadExplicitScheme ? parsed.protocol : 'unspecified',
      hostname,
      pathAndQuery,
      usesHttps,
      isIpAddress,
      isShortener,
      subdomainCount,
      urlLength: trimmed.length,
      staticNotice: 'Static analysis only — SafeGuard does not make live requests to scanned URLs or claim live reputation verification.',
    },
  };
}

function decodeImageBuffer(buffer: Buffer, mimeType: string): { data: Uint8ClampedArray; width: number; height: number } {
  const normalizedMime = mimeType.toLowerCase();
  const isPng =
    normalizedMime === 'image/png' ||
    normalizedMime === 'image/x-png' ||
    (buffer.length >= 4 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47);
  const isJpeg =
    normalizedMime === 'image/jpeg' ||
    normalizedMime === 'image/jpg' ||
    normalizedMime === 'image/pjpeg' ||
    (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8);

  if (isPng) {
    try {
      const png = PNG.sync.read(buffer);
      return {
        data: new Uint8ClampedArray(png.data),
        width: png.width,
        height: png.height,
      };
    } catch {
      throw new Error('The uploaded PNG image appears corrupted or uses an unsupported color encoding.');
    }
  }
  if (isJpeg) {
    try {
      const raw = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
      return {
        data: new Uint8ClampedArray(raw.data),
        width: raw.width,
        height: raw.height,
      };
    } catch {
      throw new Error('The uploaded JPEG image appears corrupted or unreadable.');
    }
  }
  throw new Error('Unsupported image format. Please upload a valid PNG, JPG, or JPEG image.');
}

/** Composite any transparent pixels onto pure white so transparent PNG QR codes decode cleanly. */
function flattenAlphaToWhite(src: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3] / 255;
    out[i] = Math.round(src[i] * a + 255 * (1 - a));
    out[i + 1] = Math.round(src[i + 1] * a + 255 * (1 - a));
    out[i + 2] = Math.round(src[i + 2] * a + 255 * (1 - a));
    out[i + 3] = 255;
  }
  return out;
}

/** Adds a white quiet-zone border around tightly cropped QR screenshots. */
function addWhiteQuietZone(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  pad: number,
): { data: Uint8ClampedArray; width: number; height: number } {
  const newW = width + pad * 2;
  const newH = height + pad * 2;
  const out = new Uint8ClampedArray(newW * newH * 4);
  out.fill(255);
  for (let y = 0; y < height; y++) {
    const srcStart = y * width * 4;
    const dstStart = ((y + pad) * newW + pad) * 4;
    out.set(src.subarray(srcStart, srcStart + width * 4), dstStart);
  }
  return { data: out, width: newW, height: newH };
}

/** Grayscale contrast stretch to rescue washed-out, shadowed, or low-contrast QR photos. */
function stretchContrastRgba(src: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const n = width * height;
  const gray = new Uint8Array(n);
  let minV = 255;
  let maxV = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const g = Math.round(0.299 * src[o] + 0.587 * src[o + 1] + 0.114 * src[o + 2]);
    gray[i] = g;
    if (g < minV) minV = g;
    if (g > maxV) maxV = g;
  }
  const range = Math.max(1, maxV - minV);
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, Math.min(255, Math.round(((gray[i] - minV) * 255) / range)));
    const o = i * 4;
    out[o] = v;
    out[o + 1] = v;
    out[o + 2] = v;
    out[o + 3] = 255;
  }
  return out;
}

/** Otsu global binarization converts hazy gray QR captures into crisp black/white modules. */
function otsuBinarizeRgba(src: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const n = width * height;
  const gray = new Uint8Array(n);
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const g = Math.round(0.299 * src[o] + 0.587 * src[o + 1] + 0.114 * src[o + 2]);
    gray[i] = g;
    hist[g]++;
  }
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = n - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < n; i++) {
    const v = gray[i] >= threshold ? 255 : 0;
    const o = i * 4;
    out[o] = v;
    out[o + 1] = v;
    out[o + 2] = v;
    out[o + 3] = 255;
  }
  return out;
}

/** Nearest-neighbor scale for tiny QR codes or huge camera photos. */
function resizeRgbaNearest(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  newW: number,
  newH: number,
): { data: Uint8ClampedArray; width: number; height: number } {
  const out = new Uint8ClampedArray(newW * newH * 4);
  for (let y = 0; y < newH; y++) {
    const sy = Math.min(height - 1, Math.floor((y * height) / newH));
    for (let x = 0; x < newW; x++) {
      const sx = Math.min(width - 1, Math.floor((x * width) / newW));
      const si = (sy * width + sx) * 4;
      const di = (y * newW + x) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return { data: out, width: newW, height: newH };
}

function tryMultiPassQrDecode(raw: Uint8ClampedArray, width: number, height: number): { data: string; pass: string } | null {
  const base = flattenAlphaToWhite(raw);

  // Pass 1: Direct flattened RGBA
  const p1 = jsQR(base, width, height, { inversionAttempts: 'attemptBoth' });
  if (p1?.data.trim()) return { data: p1.data, pass: 'direct' };

  // Pass 2: Add white quiet-zone padding (rescues tightly cropped QR images)
  const pad = Math.max(20, Math.round(Math.min(width, height) * 0.08));
  const padded = addWhiteQuietZone(base, width, height, pad);
  const p2 = jsQR(padded.data, padded.width, padded.height, { inversionAttempts: 'attemptBoth' });
  if (p2?.data.trim()) return { data: p2.data, pass: 'quiet-zone-padded' };

  // Pass 3: Contrast-stretched grayscale + quiet zone
  const stretched = stretchContrastRgba(padded.data, padded.width, padded.height);
  const p3 = jsQR(stretched, padded.width, padded.height, { inversionAttempts: 'attemptBoth' });
  if (p3?.data.trim()) return { data: p3.data, pass: 'contrast-stretched' };

  // Pass 4: Otsu binary black/white + quiet zone
  const binary = otsuBinarizeRgba(padded.data, padded.width, padded.height);
  const p4 = jsQR(binary, padded.width, padded.height, { inversionAttempts: 'attemptBoth' });
  if (p4?.data.trim()) return { data: p4.data, pass: 'otsu-binarized' };

  // Pass 5: Multi-scale rescue (downscale huge images or upscale tiny QR thumbnails)
  const maxDim = Math.max(width, height);
  if (maxDim > 900) {
    const scale = 720 / maxDim;
    const scaled = resizeRgbaNearest(base, width, height, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    const sp = addWhiteQuietZone(scaled.data, scaled.width, scaled.height, 24);
    const p5 = jsQR(sp.data, sp.width, sp.height, { inversionAttempts: 'attemptBoth' });
    if (p5?.data.trim()) return { data: p5.data, pass: 'downscaled' };
  } else if (maxDim < 320) {
    const scaled = resizeRgbaNearest(base, width, height, width * 2, height * 2);
    const sp = addWhiteQuietZone(scaled.data, scaled.width, scaled.height, 24);
    const p5 = jsQR(sp.data, sp.width, sp.height, { inversionAttempts: 'attemptBoth' });
    if (p5?.data.trim()) return { data: p5.data, pass: 'upscaled-2x' };
  }

  return null;
}

function looksLikeUrl(content: string): boolean {
  const s = content.trim();
  if (/^(https?|upi|javascript|data|vbscript):/i.test(s)) return true;
  if (/^www\./i.test(s)) return true;
  // Single-token domain/path string
  if (!/\s/.test(s) && /^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(s)) return true;
  return false;
}

export function decodeAndAnalyzeQr(imageBuffer: Buffer, mimeType: string): UnifiedScanResult {
  const { data, width, height } = decodeImageBuffer(imageBuffer, mimeType);
  if (width === 0 || height === 0) {
    throw new Error('The uploaded image appears empty or corrupted.');
  }

  const decoded = tryMultiPassQrDecode(data, width, height);
  if (!decoded || !decoded.data.trim()) {
    throw new Error('No readable QR code was found in this image. Please upload a clear, well-lit QR code image with all four corners visible.');
  }

  const content = decoded.data.trim();
  if (/^upi:\/\//i.test(content)) {
    const suspiciousPay = /am=\d+/i.test(content) && !/pn=/i.test(content);
    const indicators = [
      'QR code encodes a UPI payment intent (upi://)',
      'Scanning a payment QR code can trigger money transfer OUT of your account — never scan a QR to receive money',
    ];
    if (suspiciousPay) {
      indicators.push('Contains a preset payment amount without a clear merchant payee name');
    }
    const riskScore = suspiciousPay ? 74 : 58;
    return {
      scanType: 'qr',
      prediction: suspiciousPay ? 'HIGH-RISK PAYMENT QR' : 'CAUTION',
      isFlagged: true,
      riskScore,
      riskLevel: scoreToRiskLevel(riskScore),
      decisionScore: null,
      decisionScoreNote: null,
      indicators,
      explanation: 'This QR code initiates a UPI payment request. Verify the merchant name and amount carefully before confirming any UPI PIN.',
      recommendations: [
        'Remember: you NEVER need to scan a QR code or enter your UPI PIN to receive money or refunds.',
        'Confirm the payee name directly with the merchant before authorizing any payment.',
        'If defrauded, call 1930 immediately and report at https://cybercrime.gov.in/.',
      ],
      analysisMethod: `Local multi-pass QR decoding (${decoded.pass}) → UPI payment URI inspection`,
      extractedContent: content,
      contentKind: 'url',
      contentType: 'upi',
    };
  }

  if (looksLikeUrl(content)) {
    const urlResult = analyzeUrlStatic(content, 'qr');
    return {
      ...urlResult,
      scanType: 'qr',
      extractedContent: content,
      contentKind: 'url',
      contentType: 'url',
      analysisMethod: `Local multi-pass QR decoding (${decoded.pass}) → static URL structural analysis (never opened automatically)`,
    };
  }

  // Otherwise inspect plain text with BOTH scam and cyberbullying models, returning full details
  const scamResult = detectScamMessage(content, 'qr');
  const bullyingResult = detectCyberbullying(content, 'qr');
  const primary = bullyingResult.riskScore > scamResult.riskScore ? bullyingResult : scamResult;
  return {
    ...primary,
    scanType: 'qr',
    extractedContent: content,
    contentKind: 'text',
    contentType: 'text',
    details: {
      scam: scamResult,
      cyberbullying: bullyingResult,
    },
    analysisMethod: `Local multi-pass QR decoding (${decoded.pass}) → local Scam & Cyberbullying Linear SVM engines`,
  };
}
