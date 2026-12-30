import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getDb } from '../db.ts';
import { requireAuth } from '../auth.ts';
import {
  analyzeUrlStatic,
  decodeAndAnalyzeQr,
  detectCyberbullying,
  detectScamMessage,
  getModelMetrics,
  type UnifiedScanResult,
} from '../ml/engine.ts';

const router = Router();

const MAX_TEXT_LENGTH = 5000;
const MAX_QR_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const textScanSchema = z.object({
  text: z.string().trim().min(1, 'Please enter text to analyze.').max(MAX_TEXT_LENGTH, `Text must be ${MAX_TEXT_LENGTH} characters or fewer.`),
});

const urlScanSchema = z.object({
  url: z.string().trim().min(1, 'Please enter a URL to scan.').max(2048, 'URL is too long.'),
});

const imageTextScanSchema = z.object({
  text: z.string().trim().min(1, 'Extracted text is empty.').max(MAX_TEXT_LENGTH, `Text must be ${MAX_TEXT_LENGTH} characters or fewer.`),
  analysisMode: z.enum(['scam', 'cyberbullying', 'both']).default('both'),
});

const qrScanSchema = z.object({
  imageDataUrl: z.string().min(1, 'Please upload a QR code image.'),
  fileName: z.string().optional(),
});

function truncatePreview(value: string, maxLen = 280): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen)}…`;
}

function saveScanRecord(userId: number, inputPreview: string, result: UnifiedScanResult): number {
  const db = getDb();
  const metadata = {
    analysisMethod: result.analysisMethod,
    decisionScoreNote: result.decisionScoreNote,
    matchedTerms: result.matchedTerms ?? [],
    indicatorCategories: result.indicatorCategories ?? [],
    extractedContent: result.extractedContent ? truncatePreview(result.extractedContent, 500) : undefined,
    contentKind: result.contentKind,
    contentType: result.contentType,
    urlDetails: result.urlDetails,
  };

  const info = db
    .prepare(
      `INSERT INTO scans (
        user_id, scan_type, input_preview, prediction, risk_score, risk_level,
        decision_score, is_flagged, indicators_json, explanation, recommendations_json, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      userId,
      result.scanType,
      truncatePreview(inputPreview, 400),
      result.prediction,
      result.riskScore,
      result.riskLevel,
      result.decisionScore,
      result.isFlagged ? 1 : 0,
      JSON.stringify(result.indicators),
      result.explanation,
      JSON.stringify(result.recommendations),
      JSON.stringify(metadata),
    );

  return Number(info.lastInsertRowid);
}

interface ScanRow {
  id: number;
  user_id: number;
  scan_type: string;
  input_preview: string;
  prediction: string;
  risk_score: number;
  risk_level: string;
  decision_score: number | null;
  is_flagged: number;
  indicators_json: string;
  explanation: string;
  recommendations_json: string;
  metadata_json: string;
  created_at: string;
}

function mapScanRow(row: ScanRow) {
  let indicators: string[] = [];
  let recommendations: string[] = [];
  let metadata: Record<string, unknown> = {};
  try { indicators = JSON.parse(row.indicators_json); } catch { /* noop */ }
  try { recommendations = JSON.parse(row.recommendations_json); } catch { /* noop */ }
  try { metadata = JSON.parse(row.metadata_json); } catch { /* noop */ }

  return {
    id: row.id,
    scanType: row.scan_type,
    inputPreview: row.input_preview,
    prediction: row.prediction,
    riskScore: row.risk_score,
    riskLevel: row.risk_level,
    decisionScore: row.decision_score,
    isFlagged: Boolean(row.is_flagged),
    indicators,
    explanation: row.explanation,
    recommendations,
    metadata,
    createdAt: row.created_at,
  };
}

// Public read-only endpoint exposing real held-out evaluation metrics (transparency)
router.get('/models/metrics', (_req: Request, res: Response) => {
  try {
    const metrics = getModelMetrics();
    res.json(metrics);
  } catch (err) {
    res.status(503).json({
      error: err instanceof Error ? err.message : 'Evaluation metrics are currently unavailable.',
    });
  }
});

// Scam message detection
router.post('/scan/scam', requireAuth, (req: Request, res: Response) => {
  const parsed = textScanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid message text.' });
    return;
  }

  try {
    const result = detectScamMessage(parsed.data.text, 'scam');
    const scanId = saveScanRecord(req.user!.id, parsed.data.text, result);
    res.json({ id: scanId, ...result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Scam detection failed.' });
  }
});

// Cyberbullying detection
router.post('/scan/cyberbullying', requireAuth, (req: Request, res: Response) => {
  const parsed = textScanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid message text.' });
    return;
  }

  try {
    const result = detectCyberbullying(parsed.data.text, 'cyberbullying');
    const scanId = saveScanRecord(req.user!.id, parsed.data.text, result);
    res.json({ id: scanId, ...result });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Cyberbullying detection failed.' });
  }
});

// Static URL security scanner (never visits or fetches URLs)
router.post('/scan/url', requireAuth, (req: Request, res: Response) => {
  const parsed = urlScanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid URL.' });
    return;
  }

  try {
    const result = analyzeUrlStatic(parsed.data.url, 'url');
    const scanId = saveScanRecord(req.user!.id, parsed.data.url, result);
    res.json({ id: scanId, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not analyze URL.' });
  }
});

// Image / OCR extracted text analysis (browser OCR sends text only — image never stored on server)
router.post('/scan/image-text', requireAuth, (req: Request, res: Response) => {
  const parsed = imageTextScanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid extracted text.' });
    return;
  }

  try {
    const { text, analysisMode } = parsed.data;
    const scamResult = analysisMode === 'cyberbullying' ? null : detectScamMessage(text, 'image');
    const bullyingResult = analysisMode === 'scam' ? null : detectCyberbullying(text, 'image');

    let primary: UnifiedScanResult;
    if (scamResult && bullyingResult) {
      primary = bullyingResult.riskScore > scamResult.riskScore ? bullyingResult : scamResult;
      primary = {
        ...primary,
        extractedContent: text,
        analysisMethod: 'Screenshot OCR text → Local Scam + Cyberbullying Linear SVM engines',
      };
    } else {
      primary = {
        ...(scamResult ?? bullyingResult)!,
        extractedContent: text,
      };
    }

    const scanId = saveScanRecord(req.user!.id, text, primary);
    res.json({
      id: scanId,
      ...primary,
      details: {
        scam: scamResult,
        cyberbullying: bullyingResult,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to analyze screenshot text.' });
  }
});

// QR code image decoding & unified scanning (in-memory only — image never persisted to disk)
router.post('/scan/qr', requireAuth, (req: Request, res: Response) => {
  const parsed = qrScanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Please upload a QR image.' });
    return;
  }

  const dataUrl = parsed.data.imageDataUrl.replace(/\s+/g, '');
  const match = dataUrl.match(/^data:(image\/(png|x-png|jpeg|jpg|pjpeg));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    res.status(400).json({ error: 'Unsupported format. Please upload a valid PNG, JPG, or JPEG image.' });
    return;
  }

  const mimeType = match[1].toLowerCase();
  const buffer = Buffer.from(match[3], 'base64');
  if (buffer.length === 0) {
    res.status(400).json({ error: 'Uploaded image file is empty.' });
    return;
  }
  if (buffer.length > MAX_QR_IMAGE_BYTES) {
    res.status(413).json({ error: 'Image exceeds the 5 MB upload size limit.' });
    return;
  }

  try {
    const result = decodeAndAnalyzeQr(buffer, mimeType);
    const preview = result.extractedContent ?? parsed.data.fileName ?? 'QR image';
    const scanId = saveScanRecord(req.user!.id, preview, result);
    res.json({ id: scanId, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not decode QR code from image.' });
  }
});

// Dashboard statistics from real database records scoped to req.user
router.get('/dashboard/stats', requireAuth, (req: Request, res: Response) => {
  const db = getDb();
  const userId = req.user!.id;

  const totals = db
    .prepare(
      `SELECT
        COUNT(*) AS totalScans,
        SUM(CASE WHEN prediction = 'SCAM' THEN 1 ELSE 0 END) AS scamDetections,
        SUM(CASE WHEN prediction = 'CYBERBULLYING' THEN 1 ELSE 0 END) AS cyberbullyingDetections,
        SUM(CASE WHEN scan_type IN ('url', 'qr') AND is_flagged = 1 THEN 1 ELSE 0 END) AS suspiciousUrlDetections,
        SUM(CASE WHEN is_flagged = 0 THEN 1 ELSE 0 END) AS safeResults,
        AVG(risk_score) AS avgRiskScore
       FROM scans
       WHERE user_id = ?`,
    )
    .get(userId) as {
    totalScans: number;
    scamDetections: number | null;
    cyberbullyingDetections: number | null;
    suspiciousUrlDetections: number | null;
    safeResults: number | null;
    avgRiskScore: number | null;
  };

  const riskRows = db
    .prepare(`SELECT risk_level AS level, COUNT(*) AS count FROM scans WHERE user_id = ? GROUP BY risk_level`)
    .all(userId) as Array<{ level: string; count: number }>;

  const riskMap = new Map(riskRows.map((r) => [r.level, r.count]));
  const riskDistribution = [
    { level: 'LOW', count: riskMap.get('LOW') ?? 0 },
    { level: 'MEDIUM', count: riskMap.get('MEDIUM') ?? 0 },
    { level: 'HIGH', count: riskMap.get('HIGH') ?? 0 },
    { level: 'CRITICAL', count: riskMap.get('CRITICAL') ?? 0 },
  ];

  const categoryRows = db
    .prepare(`SELECT scan_type AS category, COUNT(*) AS count FROM scans WHERE user_id = ? GROUP BY scan_type`)
    .all(userId) as Array<{ category: string; count: number }>;

  const categoryMap = new Map(categoryRows.map((r) => [r.category, r.count]));
  const categoryBreakdown = [
    { category: 'Scam', key: 'scam', count: categoryMap.get('scam') ?? 0 },
    { category: 'Cyberbullying', key: 'cyberbullying', count: categoryMap.get('cyberbullying') ?? 0 },
    { category: 'URL', key: 'url', count: categoryMap.get('url') ?? 0 },
    { category: 'QR', key: 'qr', count: categoryMap.get('qr') ?? 0 },
    { category: 'Image OCR', key: 'image', count: categoryMap.get('image') ?? 0 },
  ];

  const recentRows = db
    .prepare(`SELECT * FROM scans WHERE user_id = ? ORDER BY datetime(created_at) DESC, id DESC LIMIT 6`)
    .all(userId) as unknown as ScanRow[];

  res.json({
    summary: {
      totalScans: totals.totalScans ?? 0,
      scamDetections: totals.scamDetections ?? 0,
      cyberbullyingDetections: totals.cyberbullyingDetections ?? 0,
      suspiciousUrlDetections: totals.suspiciousUrlDetections ?? 0,
      safeResults: totals.safeResults ?? 0,
      avgRiskScore: totals.avgRiskScore !== null ? Math.round(totals.avgRiskScore) : 0,
    },
    riskDistribution,
    categoryBreakdown,
    recentScans: recentRows.map(mapScanRow),
  });
});

// List personal scan history with filtering and search
router.get('/history', requireAuth, (req: Request, res: Response) => {
  const db = getDb();
  const userId = req.user!.id;

  const scanType = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '';
  const riskLevel = typeof req.query.risk === 'string' ? req.query.risk.trim().toUpperCase() : '';
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  const clauses: string[] = ['user_id = ?'];
  const params: Array<string | number> = [userId];

  if (['scam', 'cyberbullying', 'url', 'qr', 'image'].includes(scanType)) {
    clauses.push('scan_type = ?');
    params.push(scanType);
  }
  if (['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(riskLevel)) {
    clauses.push('risk_level = ?');
    params.push(riskLevel);
  }
  if (query) {
    clauses.push('(input_preview LIKE ? OR prediction LIKE ? OR explanation LIKE ?)');
    const likePattern = `%${query}%`;
    params.push(likePattern, likePattern, likePattern);
  }

  const rows = db
    .prepare(`SELECT * FROM scans WHERE ${clauses.join(' AND ')} ORDER BY datetime(created_at) DESC, id DESC LIMIT 200`)
    .all(...params) as unknown as ScanRow[];

  res.json({ scans: rows.map(mapScanRow) });
});

// Single scan detail (strictly scoped to req.user)
router.get('/history/:id', requireAuth, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid scan ID.' });
    return;
  }

  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM scans WHERE id = ? AND user_id = ?`)
    .get(id, req.user!.id) as unknown as ScanRow | undefined;

  if (!row) {
    res.status(404).json({ error: 'Scan record not found.' });
    return;
  }
  res.json({ scan: mapScanRow(row) });
});

// Delete individual scan record (strictly scoped to req.user)
router.delete('/history/:id', requireAuth, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid scan ID.' });
    return;
  }

  const db = getDb();
  const info = db.prepare(`DELETE FROM scans WHERE id = ? AND user_id = ?`).run(id, req.user!.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Scan record not found.' });
    return;
  }
  res.json({ message: 'Scan record deleted.' });
});

// Clear all scan history belonging to the authenticated user
router.delete('/history', requireAuth, (req: Request, res: Response) => {
  const db = getDb();
  const info = db.prepare(`DELETE FROM scans WHERE user_id = ?`).run(req.user!.id);
  res.json({ message: `Cleared ${info.changes} scan record(s).`, deletedCount: info.changes });
});

export default router;
