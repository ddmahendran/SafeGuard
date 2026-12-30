import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { createWorker, PSM } from 'tesseract.js';
import { FileImage, Loader2, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { cleanOcrText, preprocessImageForOcr, type OcrPreprocessMode } from '../lib/imagePreprocess';
import type { ScanResultResponse } from '../types';
import { ScanResultCard } from '../components/ScanResultCard';

const ALLOWED_TYPES = ['image/png', 'image/x-png', 'image/jpeg', 'image/jpg', 'image/pjpeg'];
const ALLOWED_EXTENSIONS = /\.(png|jpe?g)$/i;
const MAX_BYTES = 5 * 1024 * 1024;

type OcrLang = 'eng' | 'eng+tam' | 'tam';

export function ImageScannerPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [showProcessed, setShowProcessed] = useState(false);
  const [appliedSteps, setAppliedSteps] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [dragging, setDragging] = useState(false);

  const [preprocessMode, setPreprocessMode] = useState<OcrPreprocessMode>('auto');
  const [ocrLang, setOcrLang] = useState<OcrLang>('eng');
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrStage, setOcrStage] = useState('');
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [winningPassLabel, setWinningPassLabel] = useState<string>('');

  const [extractedText, setExtractedText] = useState('');
  const [analysisMode, setAnalysisMode] = useState<'both' | 'scam' | 'cyberbullying'>('both');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResultResponse | null>(null);

  const scoreOcrCandidate = (text: string, confidence: number | null): number => {
    const alnumLen = text.replace(/[^a-zA-Z0-9\u0B80-\u0BFF]/g, '').length;
    const conf = confidence ?? 0;
    return conf * 0.72 + Math.min(alnumLen, 140) * 0.25;
  };

  const runOcr = async (
    sourceDataUrl: string,
    mode: OcrPreprocessMode = preprocessMode,
    lang: OcrLang = ocrLang,
  ) => {
    setOcrRunning(true);
    setOcrProgress(0);
    setOcrConfidence(null);
    setWinningPassLabel('');
    setError(null);
    setNotice(null);
    setResult(null);

    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      setOcrStage('Preprocessing image (scale, dark-mode check, contrast)…');
      const prep = await preprocessImageForOcr(sourceDataUrl, mode);
      setProcessedUrl(prep.dataUrl);
      setAppliedSteps(prep.appliedSteps);

      if (prep.looksBlank) {
        setExtractedText('');
        setError('This image appears blank or has almost no contrast. Please upload a screenshot containing clear readable text.');
        return;
      }

      setOcrStage(
        lang === 'eng'
          ? 'Initializing English OCR engine…'
          : lang === 'tam'
            ? 'Loading Tamil OCR model…'
            : 'Loading English + Tamil OCR models…',
      );

      worker = await createWorker(lang, 1, {
        logger: (m) => {
          if (m.status === 'loading language traineddata') {
            setOcrStage(`Downloading ${lang.toUpperCase()} OCR language data…`);
          } else if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            setOcrProgress(Math.round(m.progress * 100));
          }
        },
      });

      const primaryPsm =
        mode === 'sparse'
          ? PSM.SPARSE_TEXT
          : mode === 'original'
            ? PSM.AUTO
            : PSM.SINGLE_BLOCK;

      await worker.setParameters({
        tessedit_pageseg_mode: primaryPsm,
        preserve_interword_spaces: '1',
      });

      setOcrStage(
        mode === 'sparse'
          ? 'Pass 1: extracting scattered chat bubbles…'
          : 'Pass 1: extracting multi-line text…',
      );
      const firstRun = await worker.recognize(prep.dataUrl);
      let bestText = cleanOcrText(firstRun.data.text ?? '');
      let bestConf = typeof firstRun.data.confidence === 'number' ? Math.round(firstRun.data.confidence) : null;
      let bestSteps = prep.appliedSteps;
      let bestPreview = prep.dataUrl;
      let bestLabel =
        mode === 'sparse'
          ? 'Chat bubbles (sparse)'
          : mode === 'binary'
            ? 'Adaptive B&W'
            : mode === 'original'
              ? 'Original auto layout'
              : 'Pass 1 (grayscale block)';

      const firstAlnum = bestText.replace(/[^a-zA-Z0-9\u0B80-\u0BFF]/g, '').length;

      // In Auto mode, retry with adaptive B&W + AUTO layout whenever confidence is soft or text looks sparse
      if (mode === 'auto' && ((bestConf !== null && bestConf < 78) || firstAlnum < 10)) {
        setOcrStage('Pass 2: retrying with adaptive B&W threshold…');
        setOcrProgress(0);
        const binaryPrep = await preprocessImageForOcr(sourceDataUrl, 'binary');
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.AUTO,
          preserve_interword_spaces: '1',
        });
        const secondRun = await worker.recognize(binaryPrep.dataUrl);
        const secondText = cleanOcrText(secondRun.data.text ?? '');
        const secondConf = typeof secondRun.data.confidence === 'number' ? Math.round(secondRun.data.confidence) : null;

        if (scoreOcrCandidate(secondText, secondConf) > scoreOcrCandidate(bestText, bestConf)) {
          bestText = secondText;
          bestConf = secondConf;
          bestSteps = binaryPrep.appliedSteps;
          bestPreview = binaryPrep.dataUrl;
          bestLabel = 'Pass 2 (adaptive B&W)';
        }
      }

      setProcessedUrl(bestPreview);
      setAppliedSteps(bestSteps);
      setOcrConfidence(bestConf);
      setWinningPassLabel(bestLabel);

      if (!bestText || bestText.replace(/[^a-zA-Z0-9\u0B80-\u0BFF]/g, '').length < 2) {
        setExtractedText('');
        setError(
          'No readable text was detected in this image. Try switching to "Adaptive B&W" or "Chat bubbles" and re-running OCR, or upload a sharper screenshot.',
        );
      } else {
        setExtractedText(bestText);
        if (bestConf !== null && bestConf < 60) {
          setNotice(
            `Low OCR confidence (${bestConf}%). Blurry or stylized fonts can misread characters — review and fix the text below before scanning, or try "Chat bubbles" / "Adaptive B&W".`,
          );
        }
      }
    } catch {
      const langHint =
        lang !== 'eng'
          ? ' The Tamil OCR language data could not be loaded (check internet access for first-time download, or switch back to English).'
          : '';
      setError(
        `OCR could not process this image.${langHint} You can try another preprocessing mode or enter the text manually below.`,
      );
    } finally {
      if (worker) {
        await worker.terminate().catch(() => { /* noop */ });
      }
      setOcrRunning(false);
      setOcrStage('');
      setOcrProgress(0);
    }
  };

  const loadFile = (file: File) => {
    setError(null);
    setNotice(null);
    setResult(null);
    setExtractedText('');
    setProcessedUrl(null);
    setShowProcessed(false);
    setAppliedSteps([]);
    setOcrConfidence(null);

    const validMime = ALLOWED_TYPES.includes(file.type.toLowerCase());
    const validExt = ALLOWED_EXTENSIONS.test(file.name);
    if (!validMime && !validExt) {
      setError('Unsupported file format. Please upload a PNG, JPG, or JPEG screenshot.');
      return;
    }
    if (file.size === 0) {
      setError('The uploaded image appears empty.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('Image exceeds the 5 MB file size limit.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setOriginalUrl(reader.result);
        setFileName(file.name);
        void runOcr(reader.result, preprocessMode, ocrLang);
      }
    };
    reader.onerror = () => setError('Could not read the selected file.');
    reader.readAsDataURL(file);
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) loadFile(file);
  };

  const handleAnalyzeText = async () => {
    const trimmed = extractedText.trim();
    if (!trimmed) {
      setError('Please extract or enter text before running analysis.');
      return;
    }
    setError(null);
    setScanning(true);
    try {
      const res = await api.scanImageText(trimmed, analysisMode);
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to analyze extracted text.');
    } finally {
      setScanning(false);
    }
  };

  const reset = () => {
    setOriginalUrl(null);
    setProcessedUrl(null);
    setShowProcessed(false);
    setAppliedSteps([]);
    setFileName('');
    setExtractedText('');
    setOcrConfidence(null);
    setWinningPassLabel('');
    setError(null);
    setNotice(null);
    setResult(null);
    setOcrProgress(0);
    setOcrStage('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const activePreview = showProcessed && processedUrl ? processedUrl : originalUrl;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#1A2947] bg-[#0A1121] px-5 py-3.5 text-xs text-slate-300 leading-relaxed">
        Screenshots are preprocessed locally (border-median dark-mode inversion, smart upscaling, conditional blur sharpening, and integral-image adaptive thresholding) and read with multi-pass <strong className="text-white">Tesseract.js OCR</strong> in your browser. Extracted text then passes through OCR typo repair and hybrid word + character n-gram Linear SVM analysis. Raw screenshots are never saved to disk.
      </div>

      <section className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileImage className="h-5 w-5 text-blue-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-white">
              Upload a screenshot for text extraction
            </h2>
          </div>
          {ocrConfidence !== null && (
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              OCR confidence:{' '}
              <strong className={ocrConfidence >= 72 ? 'text-emerald-400' : 'text-amber-400'}>{ocrConfidence}%</strong>
              {winningPassLabel ? ` · ${winningPassLabel}` : ''}
            </span>
          )}
        </div>

        {/* Preprocessing & Language Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-400">Image preprocessing mode</label>
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#080E1C] border border-[#1E2F52] p-1">
              {[
                { id: 'auto', label: 'Auto multi-pass' },
                { id: 'binary', label: 'Adaptive B&W' },
                { id: 'sparse', label: 'Chat bubbles' },
                { id: 'original', label: 'Original' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPreprocessMode(m.id as OcrPreprocessMode)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    preprocessMode === m.id ? 'bg-[#1A2D52] text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ocr-lang" className="block text-xs font-medium text-slate-400">
              OCR language
            </label>
            <select
              id="ocr-lang"
              value={ocrLang}
              onChange={(e) => setOcrLang(e.target.value as OcrLang)}
              className="w-full sm:w-auto min-w-[210px] rounded-lg border border-[#22355A] bg-[#080E1C] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="eng">English (eng)</option>
              <option value="eng+tam">English + Tamil (eng+tam)</option>
              <option value="tam">Tamil only (tam)</option>
            </select>
          </div>
        </div>

        {/* Upload / Preview Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`rounded-xl border border-dashed p-7 text-center transition-colors cursor-pointer ${
            dragging
              ? 'border-blue-400 bg-blue-500/10'
              : 'border-[#2C4575] bg-[#080E1C] hover:border-blue-500/70'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".png,.jpg,.jpeg,image/png,image/jpeg"
            onChange={onFileChange}
            className="hidden"
          />
          {activePreview ? (
            <div className="space-y-3">
              <img
                src={activePreview}
                alt={showProcessed ? 'Preprocessed OCR image preview' : 'Uploaded screenshot preview'}
                className="mx-auto max-h-60 rounded-lg border border-[#1E2F52] bg-white object-contain"
              />
              <p className="text-xs text-slate-400">{fileName} · Click to replace screenshot</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <Upload className="h-8 w-8 text-blue-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-200">
                Drop a PNG, JPG, or JPEG screenshot here, or click to select
              </p>
              <p className="text-xs text-slate-500">
                Supports light &amp; dark-mode screenshots, blurry text, and multi-line messages (max 5 MB)
              </p>
            </div>
          )}
        </div>

        {/* Preprocessing steps summary + preview toggle + Re-run OCR */}
        {originalUrl && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-slate-400">
              {appliedSteps.length > 0 && <span>Applied: {appliedSteps.join(' · ')}</span>}
              {processedUrl && (
                <button
                  type="button"
                  onClick={() => setShowProcessed((s) => !s)}
                  className="text-blue-400 hover:text-blue-300 underline underline-offset-4 cursor-pointer"
                >
                  {showProcessed ? 'Show original image' : 'Inspect preprocessed image'}
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={ocrRunning}
              onClick={() => void runOcr(originalUrl, preprocessMode, ocrLang)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#22355A] text-slate-200 hover:text-white hover:border-blue-500/60 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${ocrRunning ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Re-run OCR</span>
            </button>
          </div>
        )}

        {ocrRunning && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400" aria-hidden="true" />
                <span>{ocrStage || 'Extracting readable text…'}</span>
              </span>
              <span className="font-mono tabular-nums">{ocrProgress}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#162442] overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-all duration-150"
                style={{ width: `${ocrProgress}%` }}
              />
            </div>
          </div>
        )}

        {notice && (
          <div role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            {notice}
          </div>
        )}

        {/* Editable Extracted Text */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="ocr-text" className="text-xs font-medium text-slate-300">
              Extracted text (editable before scanning)
            </label>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {extractedText.length} / 5000 chars
            </span>
          </div>
          <textarea
            id="ocr-text"
            rows={6}
            maxLength={5000}
            value={extractedText}
            onChange={(e) => setExtractedText(e.target.value)}
            placeholder="Text extracted from your screenshot will appear here. You can fix OCR typos or paste text manually."
            className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none leading-relaxed resize-y"
          />
        </div>

        {/* Interactive Detection Mode */}
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-slate-400">Analyze extracted text with:</span>
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#080E1C] border border-[#1E2F52] p-1">
            {[
              { id: 'both', label: 'Scam & cyberbullying' },
              { id: 'scam', label: 'Scam only' },
              { id: 'cyberbullying', label: 'Cyberbullying only' },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setAnalysisMode(mode.id as 'both' | 'scam' | 'cyberbullying')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  analysisMode === mode.id
                    ? 'bg-[#1A2D52] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={scanning || ocrRunning || !extractedText.trim()}
            onClick={handleAnalyzeText}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-sm font-medium text-white transition-colors cursor-pointer"
          >
            {scanning && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{scanning ? 'Analyzing…' : 'Analyze extracted text'}</span>
          </button>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#22355A] text-sm font-medium text-slate-300 hover:text-white hover:border-[#334E80] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </section>

      {result && (
        <div className="space-y-4">
          <ScanResultCard result={result} onNavigate={onNavigate} />
          {result.details?.scam && result.details?.cyberbullying && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-4 space-y-1">
                <p className="text-slate-400">Scam engine verdict</p>
                <p className="font-semibold text-white">
                  {result.details.scam.prediction} · {result.details.scam.riskScore}/100 ({result.details.scam.riskLevel})
                </p>
              </div>
              <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-4 space-y-1">
                <p className="text-slate-400">Cyberbullying engine verdict</p>
                <p className="font-semibold text-white">
                  {result.details.cyberbullying.prediction} · {result.details.cyberbullying.riskScore}/100 ({result.details.cyberbullying.riskLevel})
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
