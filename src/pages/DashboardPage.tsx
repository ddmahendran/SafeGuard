import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, FileImage, Link2, MessageSquareWarning, QrCode, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { DashboardStats, RiskLevel } from '../types';
import { formatDateTime, formatScanType, RiskIndicator } from '../components/RiskBadge';

interface DashboardPageProps {
  onNavigate: (path: string) => void;
}

const RISK_BAR_HEX: Record<RiskLevel, string> = {
  LOW: '#10B981',
  MEDIUM: '#F59E0B',
  HIGH: '#F97316',
  CRITICAL: '#EF4444',
};

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getDashboardStats()
      .then((res) => {
        if (active) {
          setStats(res);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Unable to load dashboard statistics.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl border border-[#1A2947] bg-[#0D1528] animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 rounded-xl border border-[#1A2947] bg-[#0D1528] animate-pulse" />
          <div className="h-72 rounded-xl border border-[#1A2947] bg-[#0D1528] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-200">
        {error ?? 'Dashboard data is unavailable right now.'}
      </div>
    );
  }

  const { summary } = stats;

  return (
    <div className="space-y-6">
      {/* Live KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-5 space-y-1">
          <p className="text-xs text-slate-400">Total scans</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-white">{summary.totalScans}</p>
        </div>
        <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-5 space-y-1">
          <p className="text-xs text-slate-400">Scam detections</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-red-400">{summary.scamDetections}</p>
        </div>
        <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-5 space-y-1">
          <p className="text-xs text-slate-400">Cyberbullying</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-orange-400">{summary.cyberbullyingDetections}</p>
        </div>
        <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-5 space-y-1">
          <p className="text-xs text-slate-400">Flagged URL / QR</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-amber-400">{summary.suspiciousUrlDetections}</p>
        </div>
        <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-5 space-y-1 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-400">Safe results</p>
          <p className="font-mono tabular-nums text-3xl font-semibold text-emerald-400">{summary.safeResults}</p>
        </div>
      </div>

      {/* Quick Scanner Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Scan scam SMS', path: '/scan/scam', Icon: ShieldAlert },
          { label: 'Cyberbullying', path: '/scan/cyberbullying', Icon: MessageSquareWarning },
          { label: 'Inspect URL', path: '/scan/url', Icon: Link2 },
          { label: 'Decode QR code', path: '/scan/qr', Icon: QrCode },
          { label: 'Screenshot OCR', path: '/scan/image', Icon: FileImage },
        ].map(({ label, path, Icon }) => (
          <button
            key={path}
            type="button"
            onClick={() => onNavigate(path)}
            className="flex items-center gap-2.5 px-4 py-3 rounded-xl border border-[#1A2947] bg-[#0D1528] hover:border-blue-500/60 hover:bg-[#111C34] text-sm font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <Icon className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">Risk distribution</h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Avg {summary.avgRiskScore}/100
            </span>
          </div>
          {summary.totalScans === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-500">
              No scan data yet — run a scan to populate risk levels.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.riskDistribution} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#182644" vertical={false} />
                  <XAxis dataKey="level" tick={{ fill: '#94A3B8', fontSize: 12 }} axisLine={{ stroke: '#1E2F52' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'rgba(59,130,246,0.08)' }}
                    contentStyle={{
                      backgroundColor: '#0A1121',
                      border: '1px solid #1E2F52',
                      borderRadius: '8px',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Scans" radius={[6, 6, 0, 0]} maxBarSize={56}>
                    {stats.riskDistribution.map((entry) => (
                      <Cell key={entry.level} fill={RISK_BAR_HEX[entry.level]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">Scans by category</h2>
            <span className="text-xs text-slate-400">Live database counts</span>
          </div>
          {summary.totalScans === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-500">
              Category totals update automatically as you scan.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.categoryBreakdown} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#182644" vertical={false} />
                  <XAxis dataKey="category" tick={{ fill: '#94A3B8', fontSize: 12 }} axisLine={{ stroke: '#1E2F52' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'rgba(59,130,246,0.08)' }}
                    contentStyle={{
                      backgroundColor: '#0A1121',
                      border: '1px solid #1E2F52',
                      borderRadius: '8px',
                      color: '#F1F5F9',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Scans" fill="#3B82F6" radius={[6, 6, 0, 0]} maxBarSize={52} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Scans Table */}
      <section className="rounded-xl border border-[#1A2947] bg-[#0D1528] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1A2947] flex items-center justify-between gap-4">
          <h2 className="font-display text-base font-semibold text-white">Recent scan activity</h2>
          <button
            type="button"
            onClick={() => onNavigate('/history')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer whitespace-nowrap"
          >
            <span>View all history</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {stats.recentScans.length === 0 ? (
          <div className="p-10 text-center space-y-4">
            <p className="text-sm text-slate-400">
              You have not run any scans yet. Your real scan records will appear here automatically.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/scan/scam')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
            >
              Run your first scan
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#182644] text-xs text-slate-400">
                <tr>
                  <th className="py-3 px-6 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Input preview</th>
                  <th className="py-3 px-4 font-medium">Verdict</th>
                  <th className="py-3 px-4 font-medium">Risk level</th>
                  <th className="py-3 px-4 font-medium text-right">Score</th>
                  <th className="py-3 px-6 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#15223D]">
                {stats.recentScans.map((scan) => (
                  <tr
                    key={scan.id}
                    onClick={() => onNavigate(`/history?open=${scan.id}`)}
                    className="hover:bg-[#111C34] transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-6 whitespace-nowrap text-slate-300">
                      {formatScanType(scan.scanType)}
                    </td>
                    <td className="py-3.5 px-4 max-w-[280px] truncate text-slate-300">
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
                    <td className="py-3.5 px-6 text-right font-mono text-xs text-slate-400 whitespace-nowrap">
                      {formatDateTime(scan.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
