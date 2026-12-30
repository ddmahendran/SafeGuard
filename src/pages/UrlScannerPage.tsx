import { useState, type FormEvent } from 'react';
import { Link2, Loader2, RotateCcw } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { ScanResultResponse } from '../types';
import { ScanResultCard } from '../components/ScanResultCard';

const EXAMPLES = [
  { label: 'Spoofed KYC link', url: 'http://sbi-kyc-update-secure.login.verify.xyz/account/otp' },
  { label: 'IP host link', url: 'http://192.168.14.22/free-reward/claim.apk' },
  { label: 'Shortened link', url: 'https://bit.ly/3xDemoLink' },
  { label: 'Official Indian portal', url: 'https://cybercrime.gov.in/' },
];

export function UrlScannerPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResultResponse | null>(null);

  const handleScan = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Please paste a website URL to inspect.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.scanUrl(trimmed);
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to inspect URL right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#1A2947] bg-[#0A1121] px-5 py-3.5 text-xs text-slate-300 leading-relaxed">
        SafeGuard performs <strong className="text-white">offline static URL inspection only</strong>. Submitted links are never visited, downloaded, or executed, and HTTPS alone never guarantees a site is safe.
      </div>

      <form
        onSubmit={handleScan}
        className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-5"
      >
        <div className="flex items-center gap-2.5">
          <Link2 className="h-5 w-5 text-blue-400 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-white">
            Static website URL inspection
          </h2>
        </div>

        <div className="space-y-2">
          <label htmlFor="url-input" className="block text-xs font-medium text-slate-300">
            Paste URL (do not open suspicious links first)
          </label>
          <input
            id="url-input"
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example-check.com/path"
            className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-4 py-3 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <span className="text-slate-500">Sample URLs:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => {
                setUrl(ex.url);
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
            <span>{loading ? 'Inspecting…' : 'Inspect URL'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setUrl('');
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
