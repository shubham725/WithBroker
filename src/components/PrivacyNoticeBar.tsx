import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import {
  getAnalyticsConsent,
  setAnalyticsConsent,
  syncConsentModeOnLoad,
} from '../lib/analyticsTracker';

export const PrivacyNoticeBar: React.FC = () => {
  const [consent, setConsent] = useState(() => getAnalyticsConsent());
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    syncConsentModeOnLoad();
  }, []);

  if (consent !== 'unset' || dismissed) return null;

  return (
    <aside
      aria-label="Privacy and analytics preferences"
      className="fixed bottom-3 left-3 right-20 z-30 rounded-xl border border-[#140A29]/10 bg-white/96 px-3.5 py-2.5 shadow-[0_12px_28px_-14px_rgba(20,10,41,0.28)] backdrop-blur-md sm:bottom-5 sm:left-5 sm:right-auto sm:max-w-sm"
    >
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6B1CD4]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] leading-snug text-[#463F59]">
            Allow privacy-safe analytics to help improve Pune rental discovery? No personal data is collected.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAnalyticsConsent('accepted');
                setConsent('accepted');
              }}
              className="rounded-lg bg-[#6B1CD4] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#5714B5]"
            >
              Allow
            </button>
            <button
              type="button"
              onClick={() => {
                setAnalyticsConsent('opted_out');
                setConsent('opted_out');
              }}
              className="rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#140A29] transition-colors hover:bg-[#F7F3FF]"
            >
              Opt Out
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss privacy notice"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#6E6782] hover:bg-[#F7F3FF] hover:text-[#140A29]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
};
