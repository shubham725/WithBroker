import React from 'react';
import { Users } from 'lucide-react';
import type { PreferredGender, RoommateFlatOccupancy } from '../types/roommate';

interface RoommateBannerSectionProps {
  activeRoommateCount: number;
  onOpenPostModal: () => void;
  onScrollToRoommates: (preset?: {
    flatOccupancy?: RoommateFlatOccupancy;
    preferredGender?: PreferredGender;
  }) => void;
  onOpenPostRoommate: (preset?: {
    flatOccupancy?: RoommateFlatOccupancy;
    preferredGender?: PreferredGender;
  }) => void;
  onOpenMyRoommates: () => void;
}

export const RoommateBannerSection: React.FC<RoommateBannerSectionProps> = ({
  onScrollToRoommates,
  onOpenPostRoommate,
}) => {
  return (
    <section
      aria-label="Roommate quick actions"
      className="bg-[#FAF9FC] pt-2 pb-8 sm:pt-3 sm:pb-10"
    >
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col items-start justify-between gap-4 rounded-[16px] border border-[#E5DBFB] bg-[#F4EFFF] px-5 py-4 sm:flex-row sm:items-center sm:px-7 sm:py-5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-white/80 text-[#7024D8]">
              <Users className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="text-[18px] font-bold tracking-[-0.02em] text-[#151126] sm:text-[21px]">
              Need a room or a flatmate?
            </h2>
          </div>

          <div className="flex w-full shrink-0 items-center gap-2.5 sm:w-auto">
            <button
              type="button"
              data-testid="banner-find-roommate-btn"
              onClick={() => onScrollToRoommates()}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] bg-[#7024D8] px-5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#5B16B8] sm:flex-none"
            >
              <span>I need a room</span>
            </button>
            <button
              type="button"
              data-testid="banner-have-room-btn"
              onClick={() => onOpenPostRoommate()}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] border border-[#7024D8]/35 bg-white px-5 text-[13.5px] font-semibold text-[#7024D8] transition-colors hover:border-[#7024D8] hover:bg-[#EBE2FF] sm:flex-none"
            >
              <span>I have a room</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
