import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Instagram,
  Loader2,
  MapPin,
  MessageSquareText,
  PhoneCall,
  PlusCircle,
  Send,
  Users,
  X,
} from 'lucide-react';
import {
  INSTAGRAM_HANDLE,
  INSTAGRAM_URL,
  WHATSAPP_COMMUNITY_URL,
  WHATSAPP_NUMBER_DISPLAY,
} from '../data/properties';
import { captureAndGetUtmParams, trackAnalyticsEvent } from '../lib/analyticsTracker';
import { submitPublicCrmEnquiry } from '../lib/crmRepo';
import { PUNE_CORE_LOCALITIES } from '../utils/crmLogic';
import { buildGeneralWhatsAppUrl } from '../utils/propertyLogic';
import { WhatsAppIcon } from './WhatsAppButton';

interface ContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenPostModal: () => void;
  initialPropertyCode?: string;
}

export const ContactModal: React.FC<ContactModalProps> = ({
  isOpen,
  onClose,
  onOpenPostModal,
  initialPropertyCode = '',
}) => {
  const [activeTab, setActiveTab] = useState<'contact' | 'enquiry'>('contact');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [enquiryType, setEnquiryType] = useState<
    'Tenant' | 'Property Owner' | 'Broker' | 'Roommate Seeker' | 'General Enquiry'
  >('Tenant');
  const [preferredLocation, setPreferredLocation] = useState('Viman Nagar');
  const [propertyType, setPropertyType] = useState('1BHK');
  const [budgetMax, setBudgetMax] = useState('');
  const [moveInDate, setMoveInDate] = useState('Immediate');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedOk, setSubmittedOk] = useState(false);
  const [trackedStart, setTrackedStart] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setSubmittedOk(false);
      setError(null);
      setTrackedStart(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleOpenEnquiryTab = () => {
    setActiveTab('enquiry');
    if (!trackedStart) {
      setTrackedStart(true);
      void trackAnalyticsEvent('enquiry_form_started', {
        propertyCode: initialPropertyCode,
        channel: 'website_modal',
      });
    }
  };

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const utm = captureAndGetUtmParams();
      await submitPublicCrmEnquiry({
        name,
        phone,
        whatsapp: phone,
        enquiryType,
        preferredLocation,
        propertyType,
        budgetMax: budgetMax.trim() ? Number(budgetMax) : null,
        moveInDate,
        propertyCode: initialPropertyCode,
        message,
        sourcePage: typeof window !== 'undefined' ? window.location.pathname : '/',
        utmSource: utm.utmSource,
        utmMedium: utm.utmMedium,
        utmCampaign: utm.utmCampaign,
      });
      void trackAnalyticsEvent('enquiry_form_submitted', {
        locality: preferredLocation,
        propertyType,
        propertyCode: initialPropertyCode,
        channel: 'website_modal',
      });
      setSubmittedOk(true);
      setName('');
      setPhone('');
      setBudgetMax('');
      setMessage('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit enquiry. Please check your details.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="contact-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#140928]/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#6B1CD4]/16 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#6B1CD4]/12 px-5 py-4">
          <div>
            <p className="text-xs font-semibold text-[#6B1CD4]">WithBroker Pune</p>
            <h2
              id="contact-modal-title"
              className="font-display text-lg font-bold text-[#140A29]"
            >
              Contact &amp; Rental Enquiry
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contact dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#6B1CD4]/18 text-[#140A29] transition-colors hover:bg-[#F7F3FF] hover:text-[#6B1CD4]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-[#6B1CD4]/10 bg-[#FAF8FE] px-5 py-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('contact')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'contact'
                ? 'bg-[#6B1CD4] text-white shadow-xs'
                : 'text-[#544E66] hover:bg-white hover:text-[#140A29]'
            }`}
          >
            <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
            <span>WhatsApp &amp; Group</span>
          </button>
          <button
            type="button"
            onClick={handleOpenEnquiryTab}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'enquiry'
                ? 'bg-[#6B1CD4] text-white shadow-xs'
                : 'text-[#544E66] hover:bg-white hover:text-[#140A29]'
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Share Requirement</span>
          </button>
        </div>

        {activeTab === 'contact' ? (
          <div className="divide-y divide-[#6B1CD4]/10 px-5">
            {/* Direct WhatsApp Helpdesk */}
            <div className="py-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#7C2AE8] to-[#5F18C8] text-white">
                  <PhoneCall className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-medium text-[#544E66]">WhatsApp Helpdesk</p>
                  <p className="font-display text-base font-bold text-[#140A29] tabular-nums">
                    {WHATSAPP_NUMBER_DISPLAY}
                  </p>
                </div>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[#544E66]">
                Message us directly for flat visits, availability checks, rent &amp; brokerage details in Pune.
              </p>
              <a
                href={buildGeneralWhatsAppUrl()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  void trackAnalyticsEvent('whatsapp_click', { channel: 'contact_modal_helpdesk' })
                }
                className="mt-3.5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_22px_-10px_rgba(107,28,212,0.5)] transition-all hover:from-[#6B1CD4] hover:to-[#4E11A8]"
              >
                <WhatsAppIcon className="h-4 w-4 text-white" />
                <span>Chat on WhatsApp</span>
              </a>
            </div>

            {/* WhatsApp Community */}
            <div className="py-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1A0B36] text-white">
                  <Users className="h-4 w-4 text-[#D5B6FF]" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-medium text-[#544E66]">Daily Flat Alerts</p>
                  <p className="font-display text-sm font-bold text-[#140A29]">
                    WithBroker WhatsApp Group
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#544E66]">
                Join our Pune rental community for instant updates on new 1RK, 1BHK, 2BHK &amp; 3BHK flats.
              </p>
              <a
                href={WHATSAPP_COMMUNITY_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  void trackAnalyticsEvent('whatsapp_click', { channel: 'whatsapp_community' })
                }
                className="mt-3.5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#6B1CD4]/22 bg-white px-4 py-2.5 text-sm font-semibold text-[#140A29] transition-colors hover:border-[#6B1CD4] hover:bg-[#F7F3FF] hover:text-[#6B1CD4]"
              >
                <WhatsAppIcon className="h-4 w-4 text-[#25D366]" />
                <span>Join WhatsApp Group</span>
              </a>
            </div>

            {/* Service Areas & Quick Post Trigger */}
            <div className="space-y-3 py-5">
              <div className="flex items-start gap-2 text-xs text-[#544E66]">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#6B1CD4]" aria-hidden="true" />
                <span>
                  Serving rental flats &amp; roommates across{' '}
                  <strong className="font-semibold text-[#140A29]">all of Pune, Maharashtra</strong>{' '}
                  — official Instagram:{' '}
                  <a
                    href={INSTAGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#6B1CD4] hover:underline"
                  >
                    <Instagram className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{INSTAGRAM_HANDLE}</span>
                  </a>
                  .
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPostModal();
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#6B1CD4]/15 bg-[#F7F3FF] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#6B1CD4] transition-colors hover:bg-[#EFE5FF]"
              >
                <PlusCircle className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
                <span>Have a Flat for Rent? Post It Here</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5">
            {submittedOk ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 text-center">
                <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
                <h3 className="mt-2 font-display text-base font-bold text-[#140A29]">
                  Requirement Received!
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#544E66]">
                  Our Pune rental team has received your requirement and will send matching verified flats shortly.
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  <a
                    href={buildGeneralWhatsAppUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#6B1CD4] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5714B5]"
                  >
                    <WhatsAppIcon className="h-4 w-4 text-white" />
                    <span>Message Us on WhatsApp for Faster Reply</span>
                  </a>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-[#140A29]/15 px-4 py-2 text-xs font-semibold text-[#140A29] hover:bg-[#F7F3FF]"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleEnquirySubmit} className="space-y-3">
                <p className="text-xs leading-relaxed text-[#544E66]">
                  Tell us your preferred Pune area and budget — we will match verified available flats or roommates for you.
                </p>

                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#140A29]">
                      Your Name *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Full name"
                      className="w-full rounded-xl border border-[#140A29]/15 px-3 py-2 text-sm text-[#140A29] outline-none focus:border-[#6B1CD4]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#140A29]">
                      Mobile / WhatsApp *
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile"
                      className="w-full rounded-xl border border-[#140A29]/15 px-3 py-2 text-sm text-[#140A29] outline-none focus:border-[#6B1CD4]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#140A29]">
                      I am a
                    </label>
                    <select
                      value={enquiryType}
                      onChange={(e) =>
                        setEnquiryType(e.target.value as typeof enquiryType)
                      }
                      className="w-full rounded-xl border border-[#140A29]/15 bg-white px-3 py-2 text-sm text-[#140A29] outline-none focus:border-[#6B1CD4]"
                    >
                      <option value="Tenant">Tenant (Looking for Flat)</option>
                      <option value="Roommate Seeker">Roommate Seeker</option>
                      <option value="Property Owner">Property Owner</option>
                      <option value="Broker">Broker / Partner</option>
                      <option value="General Enquiry">General Enquiry</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#140A29]">
                      Preferred Pune Area
                    </label>
                    <select
                      value={preferredLocation}
                      onChange={(e) => setPreferredLocation(e.target.value)}
                      className="w-full rounded-xl border border-[#140A29]/15 bg-white px-3 py-2 text-sm text-[#140A29] outline-none focus:border-[#6B1CD4]"
                    >
                      {PUNE_CORE_LOCALITIES.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                      <option value="Other Pune Area">Other Pune Area</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#140A29]">
                      Flat Type
                    </label>
                    <select
                      value={propertyType}
                      onChange={(e) => setPropertyType(e.target.value)}
                      className="w-full rounded-xl border border-[#140A29]/15 bg-white px-2.5 py-2 text-xs font-medium text-[#140A29] outline-none focus:border-[#6B1CD4]"
                    >
                      <option value="1RK">1RK</option>
                      <option value="1BHK">1BHK</option>
                      <option value="2BHK">2BHK</option>
                      <option value="3BHK">3BHK</option>
                      <option value="Shared Room">Shared</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#140A29]">
                      Max Rent (₹)
                    </label>
                    <input
                      type="number"
                      min={2000}
                      max={500000}
                      value={budgetMax}
                      onChange={(e) => setBudgetMax(e.target.value)}
                      placeholder="20000"
                      className="w-full rounded-xl border border-[#140A29]/15 px-2.5 py-2 text-xs text-[#140A29] outline-none focus:border-[#6B1CD4]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#140A29]">
                      Move-in
                    </label>
                    <select
                      value={moveInDate}
                      onChange={(e) => setMoveInDate(e.target.value)}
                      className="w-full rounded-xl border border-[#140A29]/15 bg-white px-2.5 py-2 text-xs font-medium text-[#140A29] outline-none focus:border-[#6B1CD4]"
                    >
                      <option value="Immediate">Immediate</option>
                      <option value="Within 15 Days">15 Days</option>
                      <option value="Next Month">Next Month</option>
                      <option value="Flexible">Flexible</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#140A29]">
                    Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={800}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Furnishing preference, bachelor/family, parking, or specific flat code..."
                    className="w-full rounded-xl border border-[#140A29]/15 px-3 py-2 text-xs text-[#140A29] outline-none focus:border-[#6B1CD4]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#7C2AE8] to-[#5F18C8] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:from-[#6B1CD4] hover:to-[#4E11A8] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>{submitting ? 'Submitting...' : 'Submit Rental Enquiry'}</span>
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
