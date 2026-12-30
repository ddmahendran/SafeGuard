import { useState, type FormEvent } from 'react';
import { Loader2, MessageSquareWarning, RotateCcw } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { ScanResultResponse } from '../types';
import { ScanResultCard } from '../components/ScanResultCard';

const EXAMPLES = [
  {
    label: 'Harassment example',
    text: 'Everyone in the class laughs behind your back because you are such a hopeless loser and embarrassment.',
  },
  {
    label: 'Threat example',
    text: 'If you dare tell the teacher about this, I will leak your private messages to the entire campus.',
  },
  {
    label: 'Constructive feedback',
    text: 'I disagree with your database choice, though adding an index on user_id would make the query faster.',
  },
];

export function CyberbullyingScannerPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResultResponse | null>(null);

  const handleScan = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) {
      setError('Please enter a message or comment to inspect.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api.scanCyberbullying(trimmed);
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to analyze text right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#1A2947] bg-[#0A1121] px-5 py-3.5 text-xs text-slate-300 leading-relaxed">
        The trained ML model performs <strong className="text-white">binary classification</strong> (SAFE vs CYBERBULLYING).
        Indicator labels such as insulting, harassing, threatening, abusive, or hate-related language are rule-based hints to help review context — not separate multi-class ML predictions.
      </div>

      <form
        onSubmit={handleScan}
        className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <MessageSquareWarning className="h-5 w-5 text-blue-400 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-white">
              Check messages or comments for harmful language
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {text.length} / 5000 chars
          </span>
        </div>

        <textarea
          id="cyberbullying-input"
          aria-label="Message to analyze for cyberbullying"
          rows={6}
          maxLength={5000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste a social media comment, chat message, or email excerpt to check for bullying, threats, or harassment..."
          className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none leading-relaxed resize-y"
        />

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
            <span>{loading ? 'Analyzing…' : 'Analyze message'}</span>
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
