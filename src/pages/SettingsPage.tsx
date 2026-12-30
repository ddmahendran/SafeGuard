import { useEffect, useState } from 'react';
import { LogOut, Trash2 } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { ModelMetricBlock, ModelMetricsResponse, UserProfile } from '../types';

interface SettingsPageProps {
  user: UserProfile;
  onNavigate: (path: string) => void;
  onLogout: () => Promise<void>;
}

function MetricCard({ block }: { block: ModelMetricBlock }) {
  const { confusionMatrix: cm } = block;
  return (
    <div className="rounded-xl border border-[#1A2947] bg-[#080E1C] p-5 space-y-4">
      <div className="space-y-1">
        <h3 className="font-display text-sm font-semibold text-white capitalize">
          {block.task === 'scam' ? 'Scam detection model' : 'Cyberbullying detection model'}
        </h3>
        <p className="text-xs text-slate-400">{block.algorithm}</p>
      </div>

      <div className="grid grid-cols-4 gap-3 text-center">
        {[
          { label: 'Accuracy', value: `${block.accuracy}%` },
          { label: 'Precision', value: `${block.precision}%` },
          { label: 'Recall', value: `${block.recall}%` },
          { label: 'F1-score', value: `${block.f1Score}%` },
        ].map((item) => (
          <div key={item.label} className="rounded-lg border border-[#182644] bg-[#0D1528] py-2.5 px-2">
            <p className="font-mono tabular-nums text-sm font-semibold text-white">{item.value}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">{item.label}</p>
          </div>
        ))}
      </div>

      <div className="space-y-1.5 text-xs">
        <p className="text-slate-400">
          Dataset: {block.uniqueRows} unique rows ({block.duplicatesRemoved} duplicates removed) · Train {block.trainCount} / Held-out test {block.testCount}
          {typeof block.cvF1Score === 'number' && (
            <> · 5-fold CV F1: <span className="text-slate-200 font-mono tabular-nums">{block.cvF1Score}%</span></>
          )}
          {typeof block.selectedLambda === 'number' && (
            <> (λ={block.selectedLambda})</>
          )}
        </p>
        <div className="grid grid-cols-2 gap-2 pt-1 font-mono tabular-nums text-[11px]">
          <div className="rounded border border-[#182644] px-3 py-1.5 text-emerald-300">TN: {cm.tn}</div>
          <div className="rounded border border-[#182644] px-3 py-1.5 text-amber-300">FP: {cm.fp}</div>
          <div className="rounded border border-[#182644] px-3 py-1.5 text-orange-300">FN: {cm.fn}</div>
          <div className="rounded border border-[#182644] px-3 py-1.5 text-blue-300">TP: {cm.tp}</div>
        </div>
      </div>
    </div>
  );
}

export function SettingsPage({ user, onNavigate, onLogout }: SettingsPageProps) {
  const [metrics, setMetrics] = useState<ModelMetricsResponse | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    let active = true;
    api.getModelMetrics()
      .then((res) => {
        if (active) setMetrics(res);
      })
      .catch(() => { /* leave null */ });
    return () => {
      active = false;
    };
  }, []);

  const handleClearHistory = async () => {
    setClearing(true);
    setStatusMsg(null);
    try {
      const res = await api.clearHistory();
      setStatusMsg({ type: 'ok', text: res.message });
      setConfirmClear(false);
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof ApiError ? err.message : 'Unable to clear scan history.' });
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Account & Security Overview */}
      <section className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-white">Account &amp; security</h2>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-[#182644] pt-4 text-sm">
          <div>
            <p className="text-white font-medium">{user.name}</p>
            <p className="text-slate-400 text-xs">{user.email}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/profile')}
              className="px-4 py-2 rounded-lg border border-[#22355A] text-xs font-medium text-slate-200 hover:text-white hover:border-blue-500/60 transition-colors cursor-pointer"
            >
              Manage profile &amp; password
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#22355A] text-xs font-medium text-slate-300 hover:text-red-300 hover:border-red-500/40 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </section>

      {/* Model Evaluation Metrics (Real held-out data) */}
      <section className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-white">
            Local machine learning evaluation metrics
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            {metrics?.disclaimer ?? 'Loading held-out test metrics from the local model evaluation file…'}
          </p>
        </div>
        {metrics && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <MetricCard block={metrics.scam} />
            <MetricCard block={metrics.cyberbullying} />
          </div>
        )}
      </section>

      {/* Privacy & Data Handling */}
      <section className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-white">Privacy &amp; data handling</h2>
        <ul className="space-y-2 text-sm text-slate-300 leading-relaxed list-disc pl-5">
          <li>Passwords are salted and hashed with scrypt and never exposed in API responses.</li>
          <li>Uploaded QR images are decoded in memory and discarded immediately.</li>
          <li>Screenshot OCR runs locally in your browser so raw image files are never saved to disk.</li>
          <li>Scan records are strictly scoped to your authenticated user ID.</li>
        </ul>
        <div className="pt-2 border-t border-[#182644] space-y-3">
          {statusMsg && (
            <p
              role="status"
              className={`text-xs rounded-lg px-3.5 py-2.5 border ${
                statusMsg.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/30 bg-red-500/10 text-red-200'
              }`}
            >
              {statusMsg.text}
            </p>
          )}
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-500/30 text-xs font-medium text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear all personal scan history</span>
            </button>
          ) : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={clearing}
                onClick={handleClearHistory}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-medium text-white cursor-pointer"
              >
                {clearing ? 'Clearing…' : 'Confirm delete all'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-4 py-2 rounded-lg border border-[#22355A] text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
