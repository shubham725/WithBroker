import React, { useState } from 'react';
import { ArrowRight, ChevronDown, Plus } from 'lucide-react';
import { WHATSAPP_COMMUNITY_URL } from '../data/properties';
import { WhatsAppIcon } from './WhatsAppButton';

interface BottomSectionsProps {
  onOpenPostModal: () => void;
}

const VALUE_PILLARS = [
  {
    index: '01',
    title: 'Pune-Wide Live Inventory',
    description:
      'Verified rental flats and roommate openings across Pune neighborhoods, organized automatically by live availability.',
  },
  {
    index: '02',
    title: 'Transparent Terms Upfront',
    description:
      'Monthly rent, security deposit, brokerage, furnishing, and move-in dates are clearly stated on every listing before you visit.',
  },
  {
    index: '03',
    title: 'Direct WhatsApp Coordination',
    description:
      'Skip endless portal forms. Reach our local team directly on WhatsApp for quick availability checks and site visits.',
  },
];

const SEO_FAQS = [
  {
    question: 'How do I find a rental flat in Pune on WithBroker?',
    answer:
      'Filter verified 1RK, 1BHK, 2BHK, and 3BHK flats across Pune by area, flat type, and monthly budget on withbrokers.in, review photos and deposit terms, and message directly on WhatsApp to book a visit.',
  },
  {
    question: 'Can I find or post a roommate vacancy for a pre-occupied or new flat?',
    answer:
      'Yes. Use Roommate Connect to browse verified Male and Female flatmate openings in pre-occupied and new flats with per-person rent, deposit, and joining dates, or post your available room for free.',
  },
  {
    question: 'Is listing a rental property or roommate vacancy free on WithBroker?',
    answer:
      'Yes. Property owners, brokers, and flatmates can submit listings at zero cost with no mandatory login. Every listing is verified before going live on withbrokers.in.',
  },
  {
    question: 'How do I get instant alerts for new Pune flats and roommate openings?',
    answer:
      'Join the WithBroker Pune WhatsApp Rental Community directly from this page to receive real-time alerts whenever new verified flats and roommate vacancies are posted.',
  },
];

export const BottomSections: React.FC<BottomSectionsProps> = ({ onOpenPostModal }) => {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  return (
    <div className="border-t border-[#E8E5ED] bg-[#FAF9FC] pt-10 pb-14 sm:pt-12 sm:pb-16">
      <div className="mx-auto max-w-[1440px] space-y-10 px-4 sm:space-y-12 sm:px-6 lg:px-10">
        {/* Owner / Broker List Property Banner */}
        <section
          id="list-property"
          aria-labelledby="owner-banner-title"
          className="scroll-mt-24 rounded-[16px] border border-[#EAB94F]/45 bg-[#FDF3DA] px-6 py-6 sm:px-8 sm:py-7"
        >
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#7024D8]">For Property Owners &amp; Brokers</p>
              <h2
                id="owner-banner-title"
                className="mt-1 text-xl font-bold tracking-[-0.02em] text-[#151126] sm:text-2xl"
              >
                Have a Property to Rent?
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4B465A]">
                Submit your flat photos and rental details in under a minute. Listings are reviewed
                and published directly on WithBroker with zero listing fees.
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenPostModal}
              className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] bg-[#7024D8] px-6 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#5B16B8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7024D8]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>List Property Free</span>
            </button>
          </div>
        </section>

        {/* Clean Editorial 3-Column Platform Proof Row */}
        <section id="about" aria-label="Why use WithBroker" className="scroll-mt-24 py-1">
          <div className="grid grid-cols-1 gap-8 border-t border-[#E8E5ED] pt-8 sm:grid-cols-3">
            {VALUE_PILLARS.map((item) => (
              <div key={item.index}>
                <span className="text-xs font-bold tracking-wider text-[#7024D8] tabular-nums">
                  {item.index}
                </span>
                <h3 className="mt-2 text-base font-bold text-[#151126]">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4B465A]">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* On-Page SEO Frequently Asked Questions */}
        <section id="faq" aria-labelledby="faq-section-title" className="scroll-mt-24">
          <div className="mb-5">
            <p className="text-xs font-semibold text-[#7024D8]">Quick Answers</p>
            <h2
              id="faq-section-title"
              className="mt-1 text-xl font-bold tracking-[-0.02em] text-[#151126] sm:text-2xl"
            >
              Frequently Asked Questions about Renting in Pune
            </h2>
          </div>

          <div className="divide-y divide-[#E8E5ED] overflow-hidden rounded-[14px] border border-[#E8E5ED] bg-white">
            {SEO_FAQS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.question}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[#FAF9FC] sm:px-6"
                  >
                    <h3 className="text-sm font-semibold text-[#151126] sm:text-[15px]">
                      {item.question}
                    </h3>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#7024D8] transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-sm leading-relaxed text-[#4B465A] sm:px-6">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Deep Purple WhatsApp Community Banner */}
        <section
          aria-labelledby="community-banner-title"
          className="rounded-[16px] bg-[#4A1196] px-6 py-6 text-white sm:px-8 sm:py-7"
        >
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4 sm:items-center">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[#16A34A] text-white">
                <WhatsAppIcon className="h-5 w-5" />
              </span>
              <div>
                <h2
                  id="community-banner-title"
                  className="text-lg font-bold tracking-[-0.015em] text-white sm:text-xl"
                >
                  Join the WithBroker Rental Community
                </h2>
                <p className="mt-1 text-xs text-[#EBE2FF] sm:text-sm">
                  Receive instant alerts when new flats and roommate vacancies go live in Pune.
                </p>
              </div>
            </div>

            <a
              href={WHATSAPP_COMMUNITY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] bg-white px-5 py-2.5 text-sm font-semibold text-[#4A1196] transition-colors duration-150 hover:bg-[#F4EFFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <span>Join WhatsApp Group</span>
              <ArrowRight className="h-4 w-4 text-[#7024D8]" aria-hidden="true" />
            </a>
          </div>
        </section>
      </div>
    </div>
  );
};
