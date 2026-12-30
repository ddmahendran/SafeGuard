import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, describe, after } from 'node:test';
import QRCode from 'qrcode';
import express from 'express';
import http from 'node:http';

// Use an isolated temporary SQLite database for automated tests
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'safeguard-test-'));
process.env.DATABASE_PATH = path.join(tempDir, 'test.sqlite');

const { getDb, closeDb } = await import('../server/db.ts');
const { hashPassword, verifyPassword, attachAuth } = await import('../server/auth.ts');
const {
  analyzeUrlStatic,
  decodeAndAnalyzeQr,
  detectCyberbullying,
  detectScamMessage,
  getModelMetrics,
} = await import('../server/ml/engine.ts');
const authRoutes = (await import('../server/routes/authRoutes.ts')).default;
const scanRoutes = (await import('../server/routes/scanRoutes.ts')).default;

after(() => {
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Password hashing & verification', () => {
  test('hashes with random salt and verifies matching password only', () => {
    const h1 = hashPassword('SecurePass123');
    const h2 = hashPassword('SecurePass123');
    assert.notEqual(h1, h2);
    assert.equal(verifyPassword('SecurePass123', h1), true);
    assert.equal(verifyPassword('WrongPass123', h1), false);
    assert.equal(verifyPassword('SecurePass123', 'malformed-hash'), false);
  });
});

describe('Local ML model integrity & detection engine', () => {
  test('held-out metrics and 5-fold CV scores are internally consistent', () => {
    const metrics = getModelMetrics() as Record<string, {
      testCount: number;
      confusionMatrix: { tn: number; fp: number; fn: number; tp: number };
      accuracy: number;
      f1Score: number;
      cvF1Score?: number;
      selectedLambda?: number;
    }>;
    for (const key of ['scam', 'cyberbullying']) {
      const m = metrics[key];
      const sum = m.confusionMatrix.tn + m.confusionMatrix.fp + m.confusionMatrix.fn + m.confusionMatrix.tp;
      assert.equal(sum, m.testCount);
      assert.ok(m.accuracy >= 0 && m.accuracy <= 100);
      assert.ok(m.f1Score >= 0 && m.f1Score <= 100);
      assert.ok(typeof m.cvF1Score === 'number' && m.cvF1Score > 0 && m.cvF1Score <= 100);
      assert.ok(typeof m.selectedLambda === 'number' && m.selectedLambda > 0);
    }
  });

  test('detectScamMessage flags phishing and respects legitimate OTP/bank/urgent messages', () => {
    const scam = detectScamMessage(
      'URGENT: Your bank account will be blocked today. Update KYC immediately at http://sbi-kyc-update.xyz/verify and share your OTP.',
    );
    assert.equal(scam.prediction, 'SCAM');
    assert.equal(scam.isFlagged, true);
    assert.ok(scam.riskScore >= 60);

    const ocrScam = detectScamMessage(
      'URQENT: Your b4nk acc0unt is bl0cked. Update KVC at http : // sbi-alert . xyz and share 0TP now.',
    );
    assert.equal(ocrScam.prediction, 'SCAM');
    assert.equal(ocrScam.isFlagged, true);

    const legitOtp = detectScamMessage(
      'Your OTP for logging into your bank portal is 482910. Valid for 5 minutes. Do not share this OTP with anyone including bank staff.',
    );
    assert.equal(legitOtp.prediction, 'SAFE');
    assert.equal(legitOtp.isFlagged, false);

    const legitAdvisory = detectScamMessage(
      'Bank safety reminder: Never share your OTP, CVV, or UPI PIN with anyone claiming to be support staff.',
    );
    assert.equal(legitAdvisory.prediction, 'SAFE');
    assert.equal(legitAdvisory.isFlagged, false);

    const legitUrgent = detectScamMessage(
      'Urgent: Can you bring the spare laptop charger to the seminar hall before 2 PM? My battery is down to 8 percent.',
    );
    assert.equal(legitUrgent.prediction, 'SAFE');
    assert.equal(legitUrgent.isFlagged, false);
  });

  test('detectScamMessage rejects empty input', () => {
    assert.throws(() => detectScamMessage('   '));
  });

  test('detectCyberbullying flags threats/harassment/OCR noise and clears benign idioms', () => {
    const threat = detectCyberbullying(
      'If you dare tell the teacher about this, I will leak your private messages to the entire campus.',
    );
    assert.equal(threat.prediction, 'CYBERBULLYING');
    assert.equal(threat.isFlagged, true);
    assert.ok(threat.riskScore >= 70);
    assert.ok(threat.indicatorCategories?.includes('Threatening language'));

    const ocrBully = detectCyberbullying(
      'Shut up you st0pid id10t l0ser, nobody likes you in this group.',
    );
    assert.equal(ocrBully.prediction, 'CYBERBULLYING');
    assert.equal(ocrBully.isFlagged, true);

    const benign = detectCyberbullying(
      'I disagree with your database choice, though adding an index on user_id would make the query faster.',
    );
    assert.equal(benign.prediction, 'SAFE');
    assert.equal(benign.isFlagged, false);

    const benignIdiom = detectCyberbullying(
      'I am dead tired of this stupid bug and the pathetic Wi-Fi in the lab today.',
    );
    assert.equal(benignIdiom.prediction, 'SAFE');
    assert.equal(benignIdiom.isFlagged, false);
  });

  test('analyzeUrlStatic catches phishing structures and never claims HTTPS equals safety', () => {
    const phishing = analyzeUrlStatic('http://sbi-kyc-update-secure.login.verify.xyz/account/otp');
    assert.equal(phishing.isFlagged, true);
    assert.ok(phishing.riskScore >= 60);

    const ipHost = analyzeUrlStatic('http://192.168.14.22/free-reward/claim.apk');
    assert.equal(ipHost.isFlagged, true);
    assert.equal(ipHost.urlDetails?.isIpAddress, true);

    const scriptUri = analyzeUrlStatic('javascript:alert(1)');
    assert.equal(scriptUri.riskLevel, 'CRITICAL');

    const httpsSite = analyzeUrlStatic('https://cybercrime.gov.in/');
    assert.equal(httpsSite.urlDetails?.usesHttps, true);
    assert.ok(httpsSite.indicators.some((i) => i.includes('does NOT prove')));
    assert.ok(httpsSite.explanation.includes('NOT a live website reputation check'));
  });

  test('decodeAndAnalyzeQr decodes URL, UPI, plain text, cropped, and transparent PNG QR codes', async () => {
    const urlPng = await QRCode.toBuffer('http://hdfc-secure-login.top/verify-kyc', { type: 'png' });
    const urlRes = decodeAndAnalyzeQr(urlPng, 'image/png');
    assert.equal(urlRes.scanType, 'qr');
    assert.equal(urlRes.contentKind, 'url');
    assert.equal(urlRes.contentType, 'url');
    assert.equal(urlRes.isFlagged, true);

    const upiPng = await QRCode.toBuffer('upi://pay?pa=unknown@ybl&am=5000', { type: 'png' });
    const upiRes = decodeAndAnalyzeQr(upiPng, 'image/png');
    assert.equal(upiRes.scanType, 'qr');
    assert.equal(upiRes.contentType, 'upi');
    assert.equal(upiRes.isFlagged, true);

    const textPng = await QRCode.toBuffer('Meeting moved to room 204 at 4 PM.', { type: 'png' });
    const textRes = decodeAndAnalyzeQr(textPng, 'image/png');
    assert.equal(textRes.scanType, 'qr');
    assert.equal(textRes.contentType, 'text');
    assert.equal(textRes.isFlagged, false);
    assert.ok(textRes.details?.scam);
    assert.ok(textRes.details?.cyberbullying);

    // Plain scam text QR should flag as SCAM
    const scamTextPng = await QRCode.toBuffer('URGENT: Share your OTP and pay Rs 5000 penalty fee immediately!', { type: 'png' });
    const scamTextRes = decodeAndAnalyzeQr(scamTextPng, 'image/png');
    assert.equal(scamTextRes.contentType, 'text');
    assert.equal(scamTextRes.isFlagged, true);

    // Tightly cropped QR (margin = 0) rescued by quiet-zone padding pass
    const croppedPng = await QRCode.toBuffer('https://example.org/test-cropped', { type: 'png', margin: 0, width: 220 });
    const croppedRes = decodeAndAnalyzeQr(croppedPng, 'image/png');
    assert.equal(croppedRes.extractedContent, 'https://example.org/test-cropped');
    assert.equal(croppedRes.contentType, 'url');

    // Transparent background PNG QR rescued by alpha-on-white flattening
    const transparentPng = await QRCode.toBuffer('https://example.org/transparent-qr', {
      type: 'png',
      color: { dark: '#000000ff', light: '#00000000' },
    });
    const transparentRes = decodeAndAnalyzeQr(transparentPng, 'image/png');
    assert.equal(transparentRes.extractedContent, 'https://example.org/transparent-qr');
  });

  test('decodeAndAnalyzeQr rejects invalid buffer and image without QR clearly', async () => {
    assert.throws(() => decodeAndAnalyzeQr(Buffer.from('not-an-image'), 'image/png'));

    const { PNG } = await import('pngjs');
    const blank = new PNG({ width: 120, height: 120 });
    blank.data.fill(255);
    const blankBuf = PNG.sync.write(blank);
    assert.throws(() => decodeAndAnalyzeQr(blankBuf, 'image/png'), /No readable QR code/);
  });
});

describe('REST API integration & user isolation', () => {
  test('full auth, scanning, dashboard, history isolation, profile, and logout flow', async () => {
    getDb();
    const app = express();
    app.use('/api/scan/qr', express.json({ limit: '8mb' }));
    app.use(express.json({ limit: '256kb' }));
    app.use(attachAuth);
    app.use('/api/auth', authRoutes);
    app.use('/api', scanRoutes);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const apiCall = async (route: string, init: RequestInit = {}, token?: string) => {
      const headers: Record<string, string> = {
        'X-Requested-With': 'SafeGuardAI',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      const res = await fetch(`${baseUrl}${route}`, { ...init, headers });
      const data = await res.json();
      return { status: res.status, data };
    };

    try {
      // Unauthenticated protected routes return 401
      const unauthDash = await apiCall('/api/dashboard/stats');
      assert.equal(unauthDash.status, 401);

      // Register User A
      const regA = await apiCall('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: 'Alice Tester', email: 'alice@example.com', password: 'Password123' }),
      });
      assert.equal(regA.status, 201);
      const tokenA = regA.data.token as string;
      assert.ok(tokenA);

      // Duplicate email rejected with 409
      const dup = await apiCall('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: 'Alice Two', email: 'alice@example.com', password: 'Password123' }),
      });
      assert.equal(dup.status, 409);

      // Register User B
      const regB = await apiCall('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name: 'Bob Tester', email: 'bob@example.com', password: 'Password123' }),
      });
      assert.equal(regB.status, 201);
      const tokenB = regB.data.token as string;

      // User A runs scans across all modules
      const s1 = await apiCall(
        '/api/scan/scam',
        { method: 'POST', body: JSON.stringify({ text: 'Congratulations! You won Rs 25,00,000 lottery. Send Rs 5000 fee immediately.' }) },
        tokenA,
      );
      assert.equal(s1.status, 200);
      assert.equal(s1.data.prediction, 'SCAM');

      const s2 = await apiCall(
        '/api/scan/cyberbullying',
        { method: 'POST', body: JSON.stringify({ text: 'You are worthless and stupid, shut up idiot.' }) },
        tokenA,
      );
      assert.equal(s2.status, 200);
      assert.equal(s2.data.prediction, 'CYBERBULLYING');

      const s3 = await apiCall(
        '/api/scan/url',
        { method: 'POST', body: JSON.stringify({ url: 'http://192.168.1.5/login/verify.apk' }) },
        tokenA,
      );
      assert.equal(s3.status, 200);
      assert.equal(s3.data.isFlagged, true);

      const qrBuf = await QRCode.toBuffer('https://bit.ly/demo-suspicious-link', { type: 'png' });
      const qrDataUrl = `data:image/png;base64,${qrBuf.toString('base64')}`;
      const s4 = await apiCall(
        '/api/scan/qr',
        { method: 'POST', body: JSON.stringify({ imageDataUrl: qrDataUrl, fileName: 'test-qr.png' }) },
        tokenA,
      );
      assert.equal(s4.status, 200);
      assert.equal(s4.data.contentKind, 'url');

      const s5 = await apiCall(
        '/api/scan/image-text',
        { method: 'POST', body: JSON.stringify({ text: 'Great presentation today on machine learning metrics!', analysisMode: 'both' }) },
        tokenA,
      );
      assert.equal(s5.status, 200);
      assert.equal(s5.data.isFlagged, false);

      // Reject unsupported QR format
      const badQr = await apiCall(
        '/api/scan/qr',
        { method: 'POST', body: JSON.stringify({ imageDataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }) },
        tokenA,
      );
      assert.equal(badQr.status, 400);

      // Dashboard reflects real counts for User A
      const dashA = await apiCall('/api/dashboard/stats', {}, tokenA);
      assert.equal(dashA.status, 200);
      assert.equal(dashA.data.summary.totalScans, 5);
      assert.equal(dashA.data.summary.scamDetections, 1);
      assert.equal(dashA.data.summary.cyberbullyingDetections, 1);

      // User B sees 0 scans and cannot access or delete User A's scan record
      const dashB = await apiCall('/api/dashboard/stats', {}, tokenB);
      assert.equal(dashB.data.summary.totalScans, 0);

      const stealGet = await apiCall(`/api/history/${s1.data.id}`, {}, tokenB);
      assert.equal(stealGet.status, 404);

      const stealDel = await apiCall(`/api/history/${s1.data.id}`, { method: 'DELETE' }, tokenB);
      assert.equal(stealDel.status, 404);

      // Filter and search User A history
      const filtered = await apiCall('/api/history?type=scam', {}, tokenA);
      assert.equal(filtered.data.scans.length, 1);

      const searched = await apiCall('/api/history?q=lottery', {}, tokenA);
      assert.equal(searched.data.scans.length, 1);

      // Profile update & password change
      const upd = await apiCall(
        '/api/auth/profile',
        { method: 'PUT', body: JSON.stringify({ name: 'Alice Updated', bio: 'Cybersecurity student' }) },
        tokenA,
      );
      assert.equal(upd.status, 200);
      assert.equal(upd.data.user.name, 'Alice Updated');

      const chPw = await apiCall(
        '/api/auth/change-password',
        { method: 'POST', body: JSON.stringify({ currentPassword: 'Password123', newPassword: 'NewPassword456' }) },
        tokenA,
      );
      assert.equal(chPw.status, 200);
      const newTokenA = chPw.data.token as string;

      // Old token invalidated after password change
      const oldMe = await apiCall('/api/auth/me', {}, tokenA);
      assert.equal(oldMe.status, 401);

      // Delete individual scan and clear remaining
      const delOne = await apiCall(`/api/history/${s1.data.id}`, { method: 'DELETE' }, newTokenA);
      assert.equal(delOne.status, 200);

      const clearAll = await apiCall('/api/history', { method: 'DELETE' }, newTokenA);
      assert.equal(clearAll.status, 200);
      assert.equal(clearAll.data.deletedCount, 4);

      // Logout revokes session
      const out = await apiCall('/api/auth/logout', { method: 'POST' }, newTokenA);
      assert.equal(out.status, 200);
      const postOut = await apiCall('/api/auth/me', {}, newTokenA);
      assert.equal(postOut.status, 401);
    } finally {
      server.close();
    }
  });
});
