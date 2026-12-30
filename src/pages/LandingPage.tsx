import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  FileImage,
  Link2,
  MessageSquareWarning,
  QrCode,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../lib/api';
import type { ModelMetricsResponse } from '../types';
import { PublicTopBar } from '../components/Layout';

interface LandingPageProps {
  onNavigate: (path: string) => void;
  isAuthenticated: boolean;
}

const CAPABILITIES = [
  {
    index: '01',
    title: 'Scam & phishing detection',
    description: 'Local TF-IDF and Linear SVM classifier evaluates SMS, email, and WhatsApp messages in context rather than blindly flagging isolated words like OTP or bank.',
    Icon: ShieldAlert,
    route: '/scan/scam',
  },
  {
    index: '02',
    title: 'Cyberbullying protection',
    description: 'Identifies harmful, abusive, harassing, threatening, and hate-related phrasing with transparent safety steps and clear binary-model explanations.',
    Icon: MessageSquareWarning,
    route: '/scan/cyberbullying',
  },
  {
    index: '03',
    title: 'Static URL inspection',
    description: 'Checks suspicious schemes, raw IP hosts, shorteners, Punycode look-alikes, excessive subdomains, and brand spoofing without ever opening the link.',
    Icon: Link2,
    route: '/scan/url',
  },
  {
    index: '04',
    title: 'QR & screenshot scanning',
    description: 'Decodes QR images locally and extracts text from screenshots using open-source OCR so you can edit text before scanning.',
    Icon: QrCode,
    route: '/scan/qr',
  },
];

export function LandingPage({ onNavigate, isAuthenticated }: LandingPageProps) {
  const [metrics, setMetrics] = useState<ModelMetricsResponse | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [layersImgFailed, setLayersImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api.getModelMetrics()
      .then((res) => {
        if (active) setMetrics(res);
      })
      .catch(() => {
        // Leave null if metrics endpoint unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#080E1C] text-slate-100 flex flex-col">
      <PublicTopBar onNavigate={onNavigate} isAuthenticated={isAuthenticated} />

      <main className="flex-1">
        {/* Hero Split */}
        <section className="max-w-[1200px] mx-auto px-4 sm:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-xs font-medium text-blue-400">
                Open-source local cybersecurity workbench · Zero paid APIs
              </p>
              <h1 className="font-display text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.08] font-bold tracking-tight text-white">
                Detect scams and online harm before you click
              </h1>
              <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                SafeGuard inspects suspicious messages, cyberbullying text, website URLs, QR codes, and screenshots locally using trained machine learning models and transparent risk explanations.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate(isAuthenticated ? '/dashboard' : '/register')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>{isAuthenticated ? 'Open workspace' : 'Create free account'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/resources')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-slate-200 border border-[#24375C] hover:border-blue-500/60 hover:text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Reporting resources</span>
                </button>
              </div>
              <p className="text-xs text-slate-500 pt-2">
                Predictions are decision-support estimates and never claim 100% accuracy. No complaints are submitted automatically.
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] rounded-2xl overflow-hidden border border-[#1B2B4B] bg-gradient-to-br from-[#0D1629] via-[#101E38] to-[#080E1C] flex items-center justify-center">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_shield_network_1798614329009.jpg"
                    alt="Layered dark navy glass and anodized steel sculpture representing digital defense"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="p-10 text-center space-y-3">
                    <Shield className="h-14 w-14 text-blue-500 mx-auto" aria-hidden="true" />
                    <p className="font-display text-lg font-medium text-slate-200">SafeGuard Protection Layers</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-column summary strip directly below hero split */}
          <div className="mt-14 pt-8 border-t border-[#182644] grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="space-y-1">
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">5 tools</p>
              <p className="text-xs text-slate-400">Scam, bullying, URL, QR &amp; OCR scanners</p>
            </div>
            <div className="space-y-1">
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">
                {metrics ? `${metrics.scam.accuracy}%` : '—'}
              </p>
              <p className="text-xs text-slate-400">
                Scam model held-out accuracy{metrics ? ` (n=${metrics.scam.testCount})` : ''}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">
                {metrics ? `${metrics.cyberbullying.accuracy}%` : '—'}
              </p>
              <p className="text-xs text-slate-400">
                Cyberbullying held-out accuracy{metrics ? ` (n=${metrics.cyberbullying.testCount})` : ''}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">100% local</p>
              <p className="text-xs text-slate-400">No external LLM APIs or paid keys</p>
            </div>
          </div>
        </section>

        {/* Capabilities */}
        <section id="capabilities" className="border-t border-[#162340] bg-[#0A1121]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-16 lg:py-24 space-y-12">
            <div className="max-w-2xl space-y-3">
              <h2 className="font-display text-3xl font-bold tracking-tight text-white">
                Unified detection built for everyday threats
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                Every scanner runs through one consistent local engine that explains why content was flagged, logs your personal scan history, and recommends concrete next steps.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {CAPABILITIES.map(({ index, title, description, Icon, route }) => (
                <article
                  key={index}
                  className="rounded-xl border border-[#1B2B4B] bg-[#0D1528] p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-slate-500">{index}.</span>
                      <Icon className="h-5 w-5 text-blue-400" aria-hidden="true" />
                    </div>
                    <h3 className="font-display text-lg font-semibold text-white">{title}</h3>
                    <p className="text-sm text-slate-400 leading-relaxed">{description}</p>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => onNavigate(isAuthenticated ? route : '/login')}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
                    >
                      <span>Open scanner</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How it works / Verification layers */}
        <section id="how-it-works" className="border-t border-[#162340]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-16 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6">
                <div className="h-full min-h-[260px] rounded-2xl overflow-hidden border border-[#1B2B4B] bg-[#0D1528]">
                  {!layersImgFailed ? (
                    <img
                      src="/src/assets/images/verification_layers_1798614327689.jpg"
                      alt="Stacked smoked blue glass planes illustrating multi-layer local verification"
                      referrerPolicy="no-referrer"
                      onError={() => setLayersImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center p-10 text-center space-y-3">
                      <FileImage className="h-12 w-12 text-blue-500" aria-hidden="true" />
                      <p className="text-sm text-slate-300">Multi-layer local verification pipeline</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 flex flex-col justify-center space-y-7">
                <div className="space-y-2.5">
                  <h2 className="font-display text-3xl font-bold tracking-tight text-white">
                    Transparent analysis, never a black box
                  </h2>
                  <p className="text-sm text-slate-400 leading-relaxed">
                    Instead of sending personal screenshots or messages to paid cloud AI endpoints, SafeGuard keeps text classification, URL inspection, QR decoding, and OCR strictly local.
                  </p>
                </div>

                <div className="space-y-5 divide-y divide-[#182644]">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-white">01. Clean input &amp; local extraction</h3>
                    <p className="text-sm text-slate-400">
                      Text is normalized before scoring. QR codes decode in memory, and screenshots run OCR locally in your browser so uploaded images are never stored unnecessarily.
                    </p>
                  </div>
                  <div className="pt-5 space-y-1">
                    <h3 className="text-sm font-semibold text-white">02. Context-aware classification &amp; indicators</h3>
                    <p className="text-sm text-slate-400">
                      Linear SVM decision margins are paired with explicit indicator notes — clearly distinguishing model margins from calibrated probabilities and static URL checks from live reputation lookups.
                    </p>
                  </div>
                  <div className="pt-5 space-y-1">
                    <h3 className="text-sm font-semibold text-white">03. User-isolated history &amp; safe guidance</h3>
                    <p className="text-sm text-slate-400">
                      Every scan is stored inside your own protected account record, with search, filters, deletion, and direct links to official Indian cybercrime portals.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Official Indian Reporting Callout */}
        <section className="border-t border-[#162340] bg-[#0A1121]">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-14 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <h2 className="font-display text-2xl font-semibold text-white">
                Need official help in India?
              </h2>
              <p className="text-sm text-slate-400 leading-relaxed">
                SafeGuard only provides detection guidance and does not file police complaints on your behalf. Report cyber fraud immediately via the National Cyber Crime Reporting Portal or helpline <strong className="font-mono text-slate-200">1930</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href="https://cybercrime.gov.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#162442] hover:bg-[#1F3258] border border-[#24375C] rounded-lg transition-colors whitespace-nowrap"
              >
                <span>cybercrime.gov.in</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => onNavigate('/resources')}
                className="px-4 py-2.5 text-xs font-medium text-blue-400 hover:text-blue-300 border border-[#24375C] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                View safety guide
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-[#162340] bg-[#080E1C]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-blue-500" aria-hidden="true" />
            <span className="font-medium text-slate-200">SafeGuard</span>
            <span aria-hidden="true">·</span>
            <span>Local cybersecurity &amp; safety platform</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => onNavigate('/resources')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Safety resources
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
