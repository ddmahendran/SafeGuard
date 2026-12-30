import { CheckCircle2, ExternalLink, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { ScanResultResponse } from '../types';
import { getRiskBarColor, getRiskTextColor, RiskIndicator } from './RiskBadge';

interface ScanResultCardProps {
  result: ScanResultResponse;
  onNavigate?: (path: string) => void;
}

export function ScanResultCard({ result, onNavigate }: ScanResultCardProps) {
  const barColor = getRiskBarColor(result.riskLevel);
  const textColor = getRiskTextColor(result.riskLevel);

  return (
    <section
      aria-label="Scan analysis result"
      className="rounded-xl border border-[#1E2F52] bg-[#0D1528] p-6 space-y-6"
    >
      {/* Primary Verdict Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between border-b border-[#1A2947] pb-5">
        <div className="space-y-1.5">
          <p className="text-xs text-slate-400">
            Detection verdict · Saved to personal history
          </p>
          <div className="flex items-center gap-3 flex-wrap">
            {result.isFlagged ? (
              <ShieldAlert className={`h-6 w-6 shrink-0 ${textColor}`} aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-6 w-6 shrink-0 text-emerald-400" aria-hidden="true" />
            )}
            <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
              {result.prediction}
            </h2>
          </div>
          <p className="text-sm text-slate-300 max-w-2xl leading-relaxed pt-1">
            {result.explanation}
          </p>
        </div>

        <div className="sm:text-right shrink-0 space-y-1">
          <p className="text-xs text-slate-400">Risk score</p>
          <div className="flex items-baseline sm:justify-end gap-1">
            <span className={`font-mono tabular-nums text-4xl font-semibold ${textColor}`}>
              {result.riskScore}
            </span>
            <span className="font-mono text-sm text-slate-500">/ 100</span>
          </div>
          <div className="pt-0.5 flex sm:justify-end">
            <RiskIndicator level={result.riskLevel} />
          </div>
        </div>
      </div>

      {/* Risk Progress Bar */}
      <div className="space-y-2">
        <div className="h-2 w-full overflow-hidden rounded-full bg-[#162442]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
            style={{ width: `${Math.max(3, result.riskScore)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 tabular-nums">
          <span>0 · Low</span>
          <span>35 · Medium</span>
          <span>60 · High</span>
          <span>80 · Critical</span>
        </div>
      </div>

      {/* Extracted QR or OCR Content */}
      {result.extractedContent && (
        <div className="space-y-2 border-t border-[#1A2947] pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-slate-200">
              Extracted {result.contentKind === 'url' ? 'URL' : 'text'} content
            </h3>
            {result.contentType && (
              <span className="text-xs text-slate-400">
                Content type:{' '}
                <strong className="text-slate-200 font-medium">
                  {result.contentType === 'url'
                    ? 'Website URL'
                    : result.contentType === 'upi'
                      ? 'UPI payment URI'
                      : 'Plain text'}
                </strong>
              </span>
            )}
          </div>
          <p className="font-mono text-xs text-slate-300 bg-[#080E1C] border border-[#1A2947] rounded-lg p-3 break-all leading-relaxed">
            {result.extractedContent}
          </p>
          {result.contentKind === 'url' && (
            <p className="text-xs text-amber-300/90">
              For your safety, this application never automatically opens or fetches extracted links.
            </p>
          )}
        </div>
      )}

      {/* Static URL Breakdown */}
      {result.urlDetails && (
        <div className="space-y-3 border-t border-[#1A2947] pt-5">
          <h3 className="text-sm font-medium text-slate-200">Static URL breakdown</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="space-y-1">
              <p className="text-slate-400">Scheme</p>
              <p className="font-mono text-slate-100">{result.urlDetails.normalizedScheme}</p>
            </div>
            <div className="space-y-1">
              <p className="text-slate-400">Host</p>
              <p className="font-mono text-slate-100 break-all">{result.urlDetails.hostname}</p>
            </div>
            <div className="space-y-1">
              <p className="text-slate-400">URL length</p>
              <p className="font-mono tabular-nums text-slate-100">{result.urlDetails.urlLength} chars</p>
            </div>
            <div className="space-y-1">
              <p className="text-slate-400">Subdomains / IP</p>
              <p className="font-mono tabular-nums text-slate-100">
                {result.urlDetails.isIpAddress ? 'Raw IP host' : `${result.urlDetails.subdomainCount} subdomain(s)`}
              </p>
            </div>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            {result.urlDetails.staticNotice}
          </p>
        </div>
      )}

      {/* Decision Score Transparency */}
      {result.decisionScore !== null && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-[#1A2947] pt-5 text-xs">
          <span className="text-slate-400">
            Model decision margin:{' '}
            <strong className="font-mono tabular-nums text-slate-100 font-medium">
              {result.decisionScore > 0 ? '+' : ''}
              {result.decisionScore.toFixed(4)}
            </strong>
          </span>
          <span className="text-slate-400 sm:text-right max-w-xl">
            {result.decisionScoreNote}
          </span>
        </div>
      )}

      {/* Indicator Categories (Cyberbullying rule-assisted note) */}
      {result.indicatorCategories && result.indicatorCategories.length > 0 && (
        <div className="space-y-1.5 border-t border-[#1A2947] pt-5">
          <h3 className="text-sm font-medium text-slate-200">
            Rule-based harmful language indicators
          </h3>
          <p className="text-xs text-slate-300">
            {result.indicatorCategories.join(' · ')}
          </p>
          <p className="text-xs text-slate-500">
            These category hints are pattern indicators supplementing the binary ML classifier — they are not separate multi-class ML predictions.
          </p>
        </div>
      )}

      {/* Indicators & Recommendations Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 border-t border-[#1A2947] pt-5">
        <div className="space-y-2.5">
          <h3 className="text-sm font-medium text-slate-200">Why this result was assigned</h3>
          <ul className="space-y-2 text-sm text-slate-300">
            {result.indicators.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          {result.matchedTerms && result.matchedTerms.length > 0 && (
            <div className="pt-2">
              <p className="text-xs text-slate-400 mb-1.5">Top contributing model terms</p>
              <p className="font-mono text-xs text-slate-300 leading-relaxed">
                {result.matchedTerms
                  .slice(0, 6)
                  .map((t) => `${t.term} (${t.contribution > 0 ? '+' : ''}${t.contribution.toFixed(2)})`)
                  .join(' · ')}
              </p>
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-medium text-slate-200">Recommended safety steps</h3>
          <ul className="space-y-2 text-sm text-slate-300">
            {result.recommendations.map((step, idx) => (
              <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-400 mt-0.5" aria-hidden="true" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
          {result.isFlagged && onNavigate && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onNavigate('/resources')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
              >
                <span>Open official reporting resources (1930 · cybercrime.gov.in)</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Footer method note */}
      <div className="border-t border-[#1A2947] pt-4 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <span>Method: {result.analysisMethod}</span>
        <span>Scan ID #{result.id}</span>
      </div>
    </section>
  );
}
