import { useCallback, useEffect, useState } from 'react';
import { Eye, Loader2, Search, Trash2, X } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { ScanHistoryItem } from '../types';
import { formatDateTime, formatScanType, RiskIndicator } from '../components/RiskBadge';

export function HistoryPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [scans, setScans] = useState<ScanHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState('all');
  const [riskFilter, setRiskFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selected, setSelected] = useState<ScanHistoryItem | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [clearingAll, setClearingAll] = useState(false);

  const fetchScans = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getHistory({
        type: typeFilter,
        risk: riskFilter,
        q: searchQuery.trim(),
      });
      setScans(res.scans);
      setError(null);
      // Support ?open=<id> deep-link from Dashboard
      const params = new URLSearchParams(window.location.search);
      const openId = Number(params.get('open'));
      if (Number.isInteger(openId) && openId > 0) {
        const match = res.scans.find((s) => s.id === openId);
        if (match) setSelected(match);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load scan history.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, riskFilter, searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchScans();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchScans]);

  const handleDelete = async (id: number) => {
    setBusyId(id);
    try {
      await api.deleteScan(id);
      setScans((prev) => prev.filter((item) => item.id !== id));
      if (selected?.id === id) setSelected(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete scan record.');
    } finally {
      setBusyId(null);
    }
  };

  const handleClearAll = async () => {
    setClearingAll(true);
    try {
      await api.clearHistory();
      setScans([]);
      setSelected(null);
      setConfirmClearAll(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not clear scan history.');
    } finally {
      setClearingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filters Toolbar */}
      <section className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search scanned text, URL, or verdict…"
              aria-label="Search scan history"
              className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] pl-10 pr-4 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by scan type"
              className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="all">All scan types</option>
              <option value="scam">Scam message</option>
              <option value="cyberbullying">Cyberbullying</option>
              <option value="url">Website URL</option>
              <option value="qr">QR code</option>
              <option value="image">Screenshot OCR</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              aria-label="Filter by risk level"
              className="w-full rounded-lg border border-[#22355A] bg-[#080E1C] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="all">All risk levels</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>
          <div className="md:col-span-2 flex justify-end">
            {!confirmClearAll ? (
              <button
                type="button"
                disabled={scans.length === 0}
                onClick={() => setConfirmClearAll(true)}
                className="w-full md:w-auto px-3.5 py-2 rounded-lg border border-[#2A3F68] text-xs font-medium text-slate-300 hover:text-red-300 hover:border-red-500/40 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
              >
                Clear history
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={handleClearAll}
                  className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
                >
                  {clearingAll ? 'Clearing…' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2.5 py-2 rounded-lg border border-[#2A3F68] text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Results Table */}
      <section className="rounded-xl border border-[#1A2947] bg-[#0D1528] overflow-hidden">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-blue-400" aria-hidden="true" />
            <span>Loading scan records…</span>
          </div>
        ) : scans.length === 0 ? (
          <div className="p-12 text-center space-y-4">
            <p className="text-sm text-slate-400">
              {typeFilter !== 'all' || riskFilter !== 'all' || searchQuery.trim()
                ? 'No scan records match your current filters.'
                : 'Your scan history is currently empty.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/scan/scam')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
            >
              Start a new scan
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#182644] text-xs text-slate-400">
                <tr>
                  <th className="py-3 px-6 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Input preview</th>
                  <th className="py-3 px-4 font-medium">Verdict</th>
                  <th className="py-3 px-4 font-medium">Risk</th>
                  <th className="py-3 px-4 font-medium text-right">Score</th>
                  <th className="py-3 px-4 font-medium text-right">Timestamp</th>
                  <th className="py-3 px-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#15223D]">
                {scans.map((scan) => (
                  <tr key={scan.id} className="hover:bg-[#111C34] transition-colors">
                    <td className="py-3.5 px-6 whitespace-nowrap text-slate-300">
                      {formatScanType(scan.scanType)}
                    </td>
                    <td className="py-3.5 px-4 max-w-[260px] truncate text-slate-300">
                      {scan.inputPreview}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap font-medium text-white">
                      {scan.prediction}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <RiskIndicator level={scan.riskLevel} compact />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      {scan.riskScore}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-400 whitespace-nowrap">
                      {formatDateTime(scan.createdAt)}
                    </td>
                    <td className="py-3.5 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={`View scan ${scan.id}`}
                          onClick={() => setSelected(scan)}
                          className="p-1.5 text-slate-400 hover:text-blue-400 transition-colors cursor-pointer"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete scan ${scan.id}`}
                          disabled={busyId === scan.id}
                          onClick={() => handleDelete(scan.id)}
                          className="p-1.5 text-slate-400 hover:text-red-400 disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Scan Detail Modal */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="scan-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-[#1E2F52] bg-[#0D1528] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#1A2947] pb-4">
              <div className="space-y-1">
                <p className="text-xs text-slate-400">
                  {formatScanType(selected.scanType)} · {formatDateTime(selected.createdAt)} · Scan #{selected.id}
                </p>
                <h2 id="scan-detail-title" className="font-display text-xl font-semibold text-white">
                  {selected.prediction}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close scan details"
                onClick={() => setSelected(null)}
                className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center justify-between text-sm">
              <RiskIndicator level={selected.riskLevel} />
              <span className="font-mono tabular-nums text-slate-200">
                Score: <strong>{selected.riskScore}</strong> / 100
                {selected.decisionScore !== null && ` · Margin: ${selected.decisionScore > 0 ? '+' : ''}${selected.decisionScore}`}
              </span>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xs font-medium text-slate-400">Saved input preview</h3>
              <p className="font-mono text-xs text-slate-200 bg-[#080E1C] border border-[#1A2947] rounded-lg p-3 break-words">
                {selected.inputPreview}
              </p>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xs font-medium text-slate-400">Explanation</h3>
              <p className="text-sm text-slate-300 leading-relaxed">{selected.explanation}</p>
            </div>

            {selected.indicators.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-medium text-slate-400">Indicators</h3>
                <ul className="space-y-1.5 text-sm text-slate-300 list-disc pl-5">
                  {selected.indicators.map((ind, i) => (
                    <li key={i}>{ind}</li>
                  ))}
                </ul>
              </div>
            )}

            {selected.recommendations.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-medium text-slate-400">Safety recommendations</h3>
                <ul className="space-y-1.5 text-sm text-slate-300 list-disc pl-5">
                  {selected.recommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="pt-4 border-t border-[#1A2947] flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleDelete(selected.id)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-red-400 hover:text-red-300 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete this record</span>
              </button>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-4 py-2 rounded-lg bg-[#162442] hover:bg-[#1F3258] text-xs font-medium text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
