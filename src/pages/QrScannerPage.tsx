import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Loader2, QrCode, RotateCcw, Upload } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { normalizeQrImageForServer } from '../lib/imagePreprocess';
import type { ScanResultResponse } from '../types';
import { ScanResultCard } from '../components/ScanResultCard';

const ALLOWED_TYPES = ['image/png', 'image/x-png', 'image/jpeg', 'image/jpg', 'image/pjpeg'];
const ALLOWED_EXTENSIONS = /\.(png|jpe?g)$/i;
const MAX_BYTES = 5 * 1024 * 1024;

export function QrScannerPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [stageText, setStageText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResultResponse | null>(null);

  const loadFile = (file: File) => {
    setError(null);
    setResult(null);

    const validMime = ALLOWED_TYPES.includes(file.type.toLowerCase());
    const validExt = ALLOWED_EXTENSIONS.test(file.name);
    if (!validMime && !validExt) {
      setError('Unsupported format. Please upload a valid PNG, JPG, or JPEG QR code image.');
      return;
    }
    if (file.size === 0) {
      setError('The selected file appears to be empty.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('File exceeds the 5 MB upload size limit.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewUrl(reader.result);
        setFileName(file.name);
      }
    };
    reader.onerror = () => setError('Failed to read the selected image file.');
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

  const handleDecodeAndScan = async () => {
    if (!previewUrl) {
      setError('Please select a QR code image first.');
      return;
    }
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      setStageText('Normalizing image & quiet zone…');
      let uploadDataUrl = previewUrl;
      try {
        const normalized = await normalizeQrImageForServer(previewUrl);
        uploadDataUrl = normalized.pngDataUrl;
      } catch {
        // Fallback to raw uploaded image so server returns exact decoding error
        uploadDataUrl = previewUrl;
      }

      setStageText('Decoding QR & running threat checks…');
      const res = await api.scanQr(uploadDataUrl, fileName);
      setResult(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to decode a QR code from this image. Ensure all four corners are clear and well-lit.',
      );
    } finally {
      setLoading(false);
      setStageText('');
    }
  };

  const reset = () => {
    setPreviewUrl(null);
    setFileName('');
    setError(null);
    setResult(null);
    setStageText('');
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#1A2947] bg-[#0A1121] px-5 py-3.5 text-xs text-slate-300 leading-relaxed">
        QR images are normalized locally with a white quiet-zone border (handling transparent PNGs, cropped screenshots, low-contrast captures, and large photos), then decoded in memory on the server using multi-pass <strong className="text-white">jsQR</strong>. Extracted links are inspected statically and never opened automatically.
      </div>

      <section className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <QrCode className="h-5 w-5 text-blue-400 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-white">
            Upload a QR code image
          </h2>
        </div>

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
          className={`rounded-xl border border-dashed p-8 text-center transition-colors cursor-pointer ${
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
          {previewUrl ? (
            <div className="space-y-3">
              <img
                src={previewUrl}
                alt="Selected QR code preview"
                className="mx-auto max-h-52 rounded-lg border border-[#1E2F52] bg-white p-2 object-contain"
              />
              <p className="text-xs text-slate-400">{fileName} · Click to choose another image</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <Upload className="h-8 w-8 text-blue-400 mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-200">
                Drop a QR code image here, or click to browse
              </p>
              <p className="text-xs text-slate-500">Supports PNG, JPG, JPEG up to 5 MB · Images are never stored on disk</p>
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={loading || !previewUrl}
            onClick={handleDecodeAndScan}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-sm font-medium text-white transition-colors cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{loading ? stageText || 'Decoding & scanning…' : 'Decode & inspect QR'}</span>
          </button>
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#22355A] text-sm font-medium text-slate-300 hover:text-white hover:border-[#334E80] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </section>

      {result && (
        <div className="space-y-4">
          <ScanResultCard result={result} onNavigate={onNavigate} />
          {result.details?.scam && result.details?.cyberbullying && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-4 space-y-1">
                <p className="text-slate-400">Scam engine verdict (plain text QR)</p>
                <p className="font-semibold text-white">
                  {result.details.scam.prediction} · {result.details.scam.riskScore}/100 ({result.details.scam.riskLevel})
                </p>
              </div>
              <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-4 space-y-1">
                <p className="text-slate-400">Cyberbullying engine verdict (plain text QR)</p>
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
