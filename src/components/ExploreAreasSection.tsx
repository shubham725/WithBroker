import React from 'react';
import { ArrowRight } from 'lucide-react';
import { PUNE_SEO_AREA_MAP } from '../data/seoCatalog';
import { LocalityConfig, PropertyListing } from '../types/property';
import {
  getLocalityListingCount,
  isRawCoordinateOrCode,
  matchesLocality,
} from '../utils/propertyLogic';
import { SafeImage } from './SafeImage';

interface ExploreAreasSectionProps {
  allProperties: PropertyListing[];
  localities: LocalityConfig[];
  selectedLocation: string;
  onSelectLocation: (slug: string) => void;
  onNavigatePath?: (path: string) => void;
}

export const ExploreAreasSection: React.FC<ExploreAreasSectionProps> = ({
  allProperties,
  localities,
  selectedLocation,
  onSelectLocation,
  onNavigatePath,
}) => {
  if (localities.length === 0) {
    return null;
  }

  return (
    <section id="areas" className="scroll-mt-20 bg-[#F8F6FC] pt-7 pb-8 sm:pt-9 sm:pb-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-[#140A29] sm:text-2xl">
              Explore Flats by <span className="text-[#6B1CD4]">Area</span>
            </h2>
            <p className="mt-1 text-xs text-[#58526A] sm:text-sm">
              Find verified rental flats across top Pune neighborhoods.
            </p>
          </div>

          <a
            href="/flats-for-rent-in-pune"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onSelectLocation('all');
            }}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#6B1CD4] transition-colors hover:text-[#5412AD] sm:text-sm"
          >
            <span>View All Areas</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>

        {/* Horizontal Snap Rail on Mobile, Balanced Multi-Column Grid on Tablet & Desktop */}
        <div className="no-scrollbar -mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:mt-5 sm:grid sm:grid-cols-3 sm:gap-3.5 sm:overflow-visible sm:px-0 sm:pb-0 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
          {localities.map((loc) => {
            const availCount = getLocalityListingCount(allProperties, loc);
            const totalInArea = allProperties.filter((p) => matchesLocality(p, loc)).length;
            const isSelected = selectedLocation === loc.slug;
            const rawName = loc.slug === 'other' ? 'Nearby Areas' : loc.name;
            const displayName =
              isRawCoordinateOrCode(rawName) || rawName.trim().length < 3
                ? 'Pune Nearby Areas'
                : rawName;
            const hasSeoAreaPage = PUNE_SEO_AREA_MAP.has(loc.slug);
            const areaHref = hasSeoAreaPage
              ? `/flats-for-rent-in-${loc.slug}-pune`
              : '/flats-for-rent-in-pune';

            return (
              <a
                key={loc.id}
                href={areaHref}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  if (hasSeoAreaPage && onNavigatePath) {
                    onNavigatePath(areaHref);
                  } else {
                    onSelectLocation(loc.slug);
                  }
                }}
                className={`group flex w-[132px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border bg-white text-left transition-all duration-150 sm:w-auto ${
                  isSelected
                    ? 'border-[#6B1CD4] bg-[#F7F2FF] shadow-[0_12px_26px_-16px_rgba(107,28,212,0.38)] ring-1 ring-[#6B1CD4]/25'
                    : 'border-[#140A29]/[0.07] shadow-[0_8px_22px_-18px_rgba(42,19,86,0.2)] hover:border-[#6B1CD4]/35 hover:shadow-[0_14px_28px_-18px_rgba(95,24,200,0.26)]'
                }`}
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-[#EFEAF9]">
                  <SafeImage
                    src={loc.image}
                    alt={`Flats for rent in ${displayName}, Pune`}
                    width={240}
                    height={150}
                    className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-3">
                  <span className="line-clamp-1 font-display text-[13px] font-bold leading-snug text-[#140A29] transition-colors group-hover:text-[#6B1CD4]">
                    {displayName}
                  </span>
                  <p className="mt-0.5 text-[11px] font-semibold text-[#6B1CD4] tabular-nums">
                    {availCount} Available
                    {totalInArea > availCount ? (
                      <span className="font-normal text-[#756E87]">
                        {' '}
                        · {totalInArea - availCount} Rented
                      </span>
                    ) : null}
                  </p>
                </div>
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
};
