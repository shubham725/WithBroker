import React, { useEffect, useState } from 'react';
import { Building2, Home, Phone, PlusSquare, Users, X } from 'lucide-react';

export type MobileNavSection = 'home' | 'flats' | 'roommates' | 'post' | 'contact';

interface MobileBottomNavProps {
  activeSection: MobileNavSection;
  onGoHome: () => void;
  onGoFlats: () => void;
  onGoRoommates: () => void;
  onOpenPostProperty: () => void;
  onOpenPostRoommate: () => void;
  onOpenContact: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeSection,
  onGoHome,
  onGoFlats,
  onGoRoommates,
  onOpenPostProperty,
  onOpenPostRoommate,
  onOpenContact,
}) => {
  const [postSheetOpen, setPostSheetOpen] = useState(false);

  useEffect(() => {
    if (!postSheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPostSheetOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [postSheetOpen]);

  const items: Array<{
    id: MobileNavSection;
    label: string;
    icon: React.FC<{ className?: string; 'aria-hidden'?: boolean }>;
    onClick: () => void;
  }> = [
    { id: 'home', label: 'Home', icon: Home, onClick: onGoHome },
    { id: 'flats', label: 'Flats', icon: Building2, onClick: onGoFlats },
    { id: 'roommates', label: 'Roommates', icon: Users, onClick: onGoRoommates },
    { id: 'post', label: 'Post Free', icon: PlusSquare, onClick: () => setPostSheetOpen(true) },
    { id: 'contact', label: 'Contact', icon: Phone, onClick: onOpenContact },
  ];

  return (
    <>
      <nav
        aria-label="Mobile quick navigation"
        data-testid="mobile-bottom-nav"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E8E5ED] bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-14px_rgba(21,17,38,0.14)] md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-current={isActive ? 'page' : undefined}
                data-testid={`mobile-nav-${item.id}`}
                className={`relative flex min-h-[64px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#7024D8] ${
                  isActive
                    ? 'font-semibold text-[#7024D8]'
                    : 'font-medium text-[#151126] active:text-[#7024D8]'
                }`}
              >
                <Icon
                  className={`h-[20px] w-[20px] ${
                    isActive ? 'text-[#7024D8]' : 'text-[#4B465A]'
                  }`}
                  aria-hidden={true}
                />
                <span className="truncate leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Post Chooser Bottom Sheet */}
      {postSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-post-chooser-title"
          data-testid="mobile-post-chooser-sheet"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#151126]/50 backdrop-blur-[2px] md:hidden"
          onClick={() => setPostSheetOpen(false)}
        >
          <div
            className="w-full rounded-t-[20px] bg-white px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <span
              aria-hidden="true"
              className="mx-auto mb-3 block h-1 w-10 rounded-full bg-[#E8E5ED]"
            />
            <div className="flex items-center justify-between gap-3">
              <h2
                id="mobile-post-chooser-title"
                className="text-[17px] font-bold tracking-[-0.015em] text-[#151126]"
              >
                What would you like to post?
              </h2>
              <button
                type="button"
                onClick={() => setPostSheetOpen(false)}
                aria-label="Close post options"
                className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-[#E8E5ED] text-[#4B465A] hover:text-[#151126]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-[13px] text-[#4B465A]">
              Listing on WithBroker Pune is completely free.
            </p>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                data-testid="mobile-post-choice-property"
                onClick={() => {
                  setPostSheetOpen(false);
                  onOpenPostProperty();
                }}
                className="flex w-full items-center gap-3.5 rounded-[14px] border border-[#EAB94F]/45 bg-[#FDF3DA] p-4 text-left transition-colors active:bg-[#FBEAC1]"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#C48E1A]">
                  <Home className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-bold text-[#151126]">List a property</p>
                  <p className="mt-0.5 text-[12.5px] text-[#4B465A]">
                    Post a 1RK, 1BHK, 2BHK, or 3BHK flat for rent
                  </p>
                </div>
              </button>

              <button
                type="button"
                data-testid="mobile-post-choice-roommate"
                onClick={() => {
                  setPostSheetOpen(false);
                  onOpenPostRoommate();
                }}
                className="flex w-full items-center gap-3.5 rounded-[14px] border border-[#E5DBFB] bg-[#F4EFFF] p-4 text-left transition-colors active:bg-[#EBE2FF]"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#7024D8]">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-bold text-[#151126]">
                    Post an available room / find a flatmate
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-[#4B465A]">
                    Direct WhatsApp replies for pre-occupied flats
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
