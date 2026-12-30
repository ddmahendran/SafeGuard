import { useState } from 'react';
import { ArrowLeft, ExternalLink, PhoneCall, ShieldCheck } from 'lucide-react';
import { PublicTopBar } from '../components/Layout';

const OFFICIAL_PORTALS = [
  {
    name: 'National Cyber Crime Reporting Portal',
    url: 'https://cybercrime.gov.in/',
    displayUrl: 'cybercrime.gov.in',
    description:
      'Official Government of India portal operated by the Ministry of Home Affairs to report financial cyber fraud, phishing, impersonation, and online harassment.',
  },
  {
    name: 'Indian Cyber Crime Helpline',
    url: 'tel:1930',
    displayUrl: 'Call 1930',
    description:
      'Dedicated 24×7 helpline for immediate reporting of online financial fraud so banks and law enforcement can attempt to freeze unauthorized transfers quickly.',
  },
  {
    name: 'CERT-In (Indian Computer Emergency Response Team)',
    url: 'https://www.cert-in.org.in/',
    displayUrl: 'cert-in.org.in',
    description:
      'National nodal agency for cybersecurity advisories, vulnerability alerts, and reporting technical incidents or phishing campaigns in India.',
  },
  {
    name: 'Cyber Dost & Awareness Portal',
    url: 'https://cybercrime.gov.in/Webform/Crime_CyberSafetyTips.aspx',
    displayUrl: 'cybercrime.gov.in/SafetyTips',
    description:
      'Official cyber safety guidance, handbooks, and awareness tips covering UPI fraud, digital arrest scams, social media privacy, and safe browsing.',
  },
];

interface ResourcesPageProps {
  embedded?: boolean;
  isAuthenticated?: boolean;
  onNavigate: (path: string) => void;
}

export function ResourcesPage({ embedded = false, isAuthenticated = false, onNavigate }: ResourcesPageProps) {
  const [bannerFailed, setBannerFailed] = useState(false);

  const content = (
    <div className="space-y-8">
      {/* Calm Header Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-[#1B2B4B] min-h-[190px] flex items-end">
        {!bannerFailed ? (
          <img
            src="/src/assets/images/resources_calm_banner_1798614329507.jpg"
            alt="Calm dark blue frosted glass corridor symbolizing clear guidance and safety"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0F1E3A] to-[#080E1C]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#080E1C]/95 via-[#080E1C]/70 to-[#080E1C]/35" />
        <div className="relative p-6 sm:p-8 max-w-3xl space-y-2">
          <p className="text-xs font-medium text-blue-300">Official reporting &amp; support · India</p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Where to get help and report cyber incidents
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            SafeGuard only provides detection guidance and does not automatically submit police complaints or reports. Always report incidents directly through official channels below.
          </p>
        </div>
      </div>

      {/* Emergency Helpline Notice */}
      <div className="rounded-xl border border-blue-500/30 bg-[#0E1A33] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <PhoneCall className="h-5 w-5 text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-white">Financial fraud just happened?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Call <strong className="font-mono text-white">1930</strong> right away and contact your bank’s official fraud desk to freeze cards, UPI, or netbanking.
            </p>
          </div>
        </div>
        <a
          href="https://cybercrime.gov.in/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white whitespace-nowrap shrink-0"
        >
          <span>Report at cybercrime.gov.in</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      {/* Official Portals */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {OFFICIAL_PORTALS.map((portal) => (
          <article
            key={portal.name}
            className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <h3 className="font-display text-base font-semibold text-white">{portal.name}</h3>
              <p className="text-sm text-slate-400 leading-relaxed">{portal.description}</p>
            </div>
            <div>
              <a
                href={portal.url}
                target={portal.url.startsWith('http') ? '_blank' : undefined}
                rel={portal.url.startsWith('http') ? 'noopener noreferrer' : undefined}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors"
              >
                <span>{portal.displayUrl}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </article>
        ))}
      </div>

      {/* Step-by-step Action Checklists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-white">If you encountered a scam or phishing attack</h3>
          <ol className="space-y-3 text-sm text-slate-300 list-decimal pl-5 leading-relaxed">
            <li>Stop all communication with the sender and do not click additional links or scan QR codes.</li>
            <li>If you shared an OTP, PIN, or card details, immediately contact your bank via its official app or back-of-card helpline to block the account.</li>
            <li>Uninstall any remote-access apps (AnyDesk, TeamViewer, QuickSupport, RustDesk) if installed under pressure.</li>
            <li>Save evidence: screenshots of SMS/WhatsApp chats, phone numbers, URLs, UPI IDs, and transaction reference numbers (UTR).</li>
            <li>Change passwords for your email, banking, and social accounts from a clean device and enable two-factor authentication.</li>
            <li>Report financial loss immediately on <strong className="font-mono text-white">1930</strong> and file an official complaint at <strong className="text-slate-100">cybercrime.gov.in</strong>.</li>
          </ol>
        </section>

        <section className="rounded-xl border border-[#1A2947] bg-[#0D1528] p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-white">If you are experiencing cyberbullying or harassment</h3>
          <ol className="space-y-3 text-sm text-slate-300 list-decimal pl-5 leading-relaxed">
            <li>Do not reply or retaliate — stepping back helps avoid escalating the situation.</li>
            <li>Collect clear screenshots showing messages, usernames, profile links, dates, and times before deleting or blocking.</li>
            <li>Use platform safety controls to block, mute, restrict comments, and report the offending account directly.</li>
            <li>Tell a trusted adult, parent, faculty member, counselor, or HR contact — especially if you feel unsafe or threatened.</li>
            <li>Review privacy settings on social platforms to restrict unknown followers and direct messages.</li>
            <li>For severe threats, blackmail, morphing, or stalking in India, file a complaint directly at <strong className="text-slate-100">cybercrime.gov.in</strong> or contact local law enforcement.</li>
          </ol>
        </section>
      </div>

      {/* Transparency Note */}
      <div className="flex items-start gap-3 text-xs text-slate-400 border-t border-[#182644] pt-5 leading-relaxed">
        <ShieldCheck className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          Disclaimer: SafeGuard is an educational cybersecurity assistance tool. Its models cannot guarantee 100% accuracy and do not replace professional legal, financial, or law enforcement advice.
        </p>
      </div>
    </div>
  );

  if (embedded) return content;

  return (
    <div className="min-h-screen bg-[#080E1C] text-slate-100 flex flex-col">
      <PublicTopBar onNavigate={onNavigate} isAuthenticated={isAuthenticated} />
      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-8 py-8 space-y-6">
        <button
          type="button"
          onClick={() => onNavigate(isAuthenticated ? '/dashboard' : '/')}
          className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back</span>
        </button>
        {content}
      </main>
    </div>
  );
}
