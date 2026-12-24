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
    <section id="areas" className="scroll-mt-20 border-t border-[#E5E2E9]/70 bg-[#F8F7FA] pt-8 pb-9 sm:pt-10 sm:pb-11">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-[21px] font-bold tracking-[-0.02em] text-[#181627] sm:text-[24px]">
              Explore Flats by <span className="text-[#6D28D9]">Area</span>
            </h2>
            <p className="mt-1 text-xs text-[#575466] sm:text-sm">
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
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-[#6D28D9] transition-colors hover:text-[#5B21B6] sm:text-sm"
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
                className={`group flex w-[132px] shrink-0 snap-start flex-col overflow-hidden rounded-[12px] border bg-white text-left transition-colors duration-150 sm:w-auto ${
                  isSelected
                    ? 'border-[#6D28D9] bg-[#F3EDFF]'
                    : 'border-[#E5E2E9] hover:border-[#6D28D9]/45'
                }`}
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-[#F3EDFF]">
                  <SafeImage
                    src={loc.image}
                    alt={`Flats for rent in ${displayName}, Pune`}
                    width={240}
                    height={150}
                    className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-3">
                  <span className="line-clamp-1 text-[13px] font-bold leading-snug text-[#181627] transition-colors group-hover:text-[#6D28D9]">
                    {displayName}
                  </span>
                  <p className="mt-0.5 text-[11px] font-semibold text-[#6D28D9] tabular-nums">
                    {availCount} Available
                    {totalInArea > availCount ? (
                      <span className="font-normal text-[#575466]">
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
