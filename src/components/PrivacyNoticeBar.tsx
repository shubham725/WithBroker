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
      className="fixed right-[4.75rem] bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 z-30 rounded-[12px] border border-[#E8E5ED] bg-white/98 px-3 py-2 shadow-[0_10px_26px_-14px_rgba(21,17,38,0.22)] backdrop-blur-sm md:right-auto md:bottom-4 md:left-1/2 md:max-w-[calc(100vw-11rem)] md:-translate-x-1/2 md:px-3.5 md:py-2 lg:max-w-max"
    >
      <div className="flex items-center gap-2 md:gap-2.5">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#7024D8]" aria-hidden="true" />
        <div className="min-w-0 flex-1 md:flex md:items-center md:gap-3">
          <p className="text-[11px] leading-snug text-[#4B465A] lg:whitespace-nowrap">
            Allow privacy-safe analytics to improve Pune rental search?
          </p>
          <div className="mt-1.5 flex shrink-0 items-center gap-1.5 md:mt-0 md:gap-2">
            <button
              type="button"
              onClick={() => {
                setAnalyticsConsent('accepted');
                setConsent('accepted');
              }}
              className="rounded-[7px] bg-[#7024D8] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#5B16B8]"
            >
              Allow
            </button>
            <button
              type="button"
              onClick={() => {
                setAnalyticsConsent('opted_out');
                setConsent('opted_out');
              }}
              className="rounded-[7px] border border-[#E8E5ED] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#151126] transition-colors hover:bg-[#F4F2F8]"
            >
              Opt Out
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss privacy notice"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#4B465A] hover:bg-[#F4F2F8] hover:text-[#151126]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
};
