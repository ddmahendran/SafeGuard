import { useState, type FormEvent } from 'react';
import { Loader2, RotateCcw, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { ScanResultResponse } from '../types';
import { ScanResultCard } from '../components/ScanResultCard';

const EXAMPLES = [
  {
    label: 'KYC phishing SMS',
    text: 'URGENT: Your bank account will be blocked today. Update KYC immediately at http://sbi-kyc-update.xyz/verify and share your OTP to avoid suspension.',
  },
  {
    label: 'Legitimate OTP notice',
    text: 'Your OTP for logging into your bank portal is 482910. Valid for 5 minutes. Do not share this OTP with anyone including bank staff.',
  },
  {
    label: 'Urgent work reminder',
    text: 'Urgent: Can you bring the spare laptop charger to the seminar hall before 2 PM? My battery is down to 8 percent.',
  },
];

export function ScamScannerPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResultResponse | null>(null);

  const handleScan = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) {
      setError('Please paste or type a message to scan.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.scanScam(trimmed);
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to scan message right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleScan}
        className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-5 w-5 text-blue-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-white">
              Inspect SMS, WhatsApp, or email text
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {text.length} / 5000 chars
          </span>
        </div>

        <div className="space-y-2">
          <label htmlFor="scam-input" className="sr-only">
            Message to analyze for scams or phishing
          </label>
          <textarea
            id="scam-input"
            rows={6}
            maxLength={5000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste a suspicious SMS, WhatsApp forward, payment request, or email body here..."
            className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none leading-relaxed resize-y"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">Try sample text:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => {
                setText(ex.text);
                setError(null);
              }}
              className="text-slate-300 hover:text-blue-400 underline underline-offset-4 decoration-[#2C4575] hover:decoration-blue-400 transition-colors cursor-pointer"
            >
              {ex.label}
            </button>
          ))}
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-sm font-medium text-white transition-colors cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{loading ? 'Analyzing…' : 'Scan message'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setText('');
              setResult(null);
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#22355A] text-sm font-medium text-slate-300 hover:text-white hover:border-[#334E80] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      </form>

      {result && <ScanResultCard result={result} onNavigate={onNavigate} />}
    </div>
  );
}
