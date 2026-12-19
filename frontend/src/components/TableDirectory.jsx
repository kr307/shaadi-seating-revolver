import { useState } from 'react';
import { Accessibility, ChevronDown, ChevronUp } from 'lucide-react';
import { ArchitecturalDivider, MandapSideGarland } from './WeddingDecor';

const PREVIEW_COUNT = 3;

const TIER_META = [
  {
    id: 'warm',
    title: 'Warm Section — Indoor Hall & Heater Canopy',
    subtitle: 'Priority for elders, wheelchairs, and warm requests',
    canopyColor: 'bg-[#C8A355]',
    seatClass: 'border-[#D97706] bg-[#FEF3C7] text-[#78350F]',
  },
  {
    id: 'moderate',
    title: 'Moderate Section — Shamiyana Center',
    subtitle: 'Covered center seating away from cold draughts',
    canopyColor: 'bg-[#0F766E]',
    seatClass: 'border-[#94A3B8] bg-[#E2E8F0] text-[#0E1A30]',
  },
  {
    id: 'draughty',
    title: 'Perimeter Breeze — Gate & Lawn Windows',
    subtitle: 'Near exits and windows; elders and children kept clear',
    canopyColor: 'bg-[#7D8CA3]',
    seatClass: 'border-[#9CA3AF] bg-[#FAF6EE] text-[#374151]',
  },
];

export default function TableDirectory({
  tables,
  assignments,
  guestMap,
  selectedTableId,
  onSelectTable,
  highlightedTableIds,
  changedTableIds,
  lateRsvpTableIds,
  movedGuestLookup,
  filterTier,
}) {
  const hasSearch = Boolean(highlightedTableIds);
  const [expandedSections, setExpandedSections] = useState({});

  function toggleSection(sectionId) {
    setExpandedSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  }

  return (
    <div className="relative overflow-hidden rounded-t-[32px] rounded-b-[12px] border border-[#D8C6A8] bg-[#FFFDF9] p-5 shadow-[0_14px_36px_-18px_rgba(14,26,48,0.14)] sm:p-6">
      {/* Mandap & Stage Arc flanked by Marigold Garlands */}
      <div className="mx-auto mb-6 flex max-w-3xl items-center justify-center gap-4 sm:gap-6">
        <MandapSideGarland side="left" className="h-18 w-16 shrink-0 sm:h-20 sm:w-18" />
        <div className="flex-1 text-center">
          <svg viewBox="0 0 400 28" className="mx-auto h-7 w-full max-w-md">
            <path
              d="M 16 23 Q 200 2 384 23"
              fill="none"
              stroke="#0E1A30"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M 32 25 Q 200 7 368 25"
              fill="none"
              stroke="#C8A355"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <p className="font-serif text-sm font-bold tracking-wide text-[#0E1A30] sm:text-base">
            Mandap &amp; Stage — All eyes this way
          </p>
          <ArchitecturalDivider className="mt-1.5" />
        </div>
        <MandapSideGarland side="right" className="h-18 w-16 shrink-0 sm:h-20 sm:w-18" />
      </div>

      <div className="space-y-6">
        {TIER_META.map((section) => {
          if (
            filterTier !== 'all' &&
            filterTier !== 'wheelchair' &&
            filterTier !== 'changed' &&
            filterTier !== section.id
          ) {
            return null;
          }

          const sectionTables = tables.filter((t) => {
            if (t.warmth_tier !== section.id) return false;
            if (filterTier === 'wheelchair' && !t.wheelchair_accessible) return false;
            if (
              filterTier === 'changed' &&
              !changedTableIds.has(t.table_id) &&
              !lateRsvpTableIds.has(t.table_id)
            ) {
              return false;
            }
            if (hasSearch && !highlightedTableIds.has(t.table_id)) return false;
            return true;
          });

          if (sectionTables.length === 0) return null;

          const totalSeats = sectionTables.reduce((sum, t) => sum + t.capacity, 0);
          const occupiedSeats = sectionTables.reduce(
            (sum, t) => sum + (assignments[t.table_id]?.length || 0),
            0
          );

          const isFilteredToSection = filterTier === section.id;
          const autoExpanded = hasSearch || isFilteredToSection;
          const isExpanded = autoExpanded || Boolean(expandedSections[section.id]);
          const hasMore = sectionTables.length > PREVIEW_COUNT;
          const visibleTables = isExpanded ? sectionTables : sectionTables.slice(0, PREVIEW_COUNT);
          const remainingCount = sectionTables.length - PREVIEW_COUNT;

          return (
            <section key={section.id} className="border-t border-[#EFE4D4] pt-4 first:border-t-0 first:pt-0">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#2A1810]">{section.title}</h2>
                  <p className="text-xs text-[#6B5344]">{section.subtitle}</p>
                </div>
                <span className="text-xs font-medium text-[#6B5344]">
                  {occupiedSeats} / {totalSeats} seated
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleTables.map((table) => {
                  const seatedIds = assignments[table.table_id] || [];
                  const free = table.capacity - seatedIds.length;
                  const isSelected = selectedTableId === table.table_id;
                  const isLateHost = lateRsvpTableIds.has(table.table_id);
                  const isChanged = changedTableIds.has(table.table_id);

                  const seats = Array.from({ length: table.capacity }, (_, idx) => {
                    const gid = seatedIds[idx];
                    return { num: idx + 1, guest: gid ? guestMap.get(gid) : null };
                  });

                  return (
                    <button
                      key={table.table_id}
                      type="button"
                      onClick={() => onSelectTable(table.table_id)}
                      className={`group relative overflow-hidden rounded-t-[20px] rounded-b-[6px] border px-3 pt-4 pb-3 text-left transition-all ${
                        isSelected
                          ? 'border-[#0E1A30] bg-[#FAF4E8] shadow-sm ring-1 ring-[#0E1A30]'
                          : isLateHost
                            ? 'border-[#C8A355] bg-[#FFF9EB] hover:bg-[#FEF0D1]'
                            : isChanged
                              ? 'border-[#0F766E]/60 bg-[#F2FBF8]'
                              : 'border-[#DFD0B8] bg-[#FCF9F2] hover:-translate-y-0.5 hover:border-[#C8A355] hover:bg-white hover:shadow-xs'
                      }`}
                    >
                      {/* Curved canopy hairline */}
                      <span
                        aria-hidden="true"
                        className={`absolute inset-x-0 top-0 h-1 ${section.canopyColor}`}
                      />

                      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="shrink-0 font-serif font-bold text-[#0E1A30]">{table.table_id}</span>
                          {table.wheelchair_accessible && (
                            <span
                              title={`Wheelchair accessible (${table.max_wheelchairs} slots)`}
                              className="inline-flex shrink-0 items-center text-[#0F766E]"
                            >
                              <Accessibility className="h-3.5 w-3.5" />
                            </span>
                          )}
                          {table.near_stage && (
                            <span title="Near stage" className="shrink-0 text-[10px] font-medium text-[#6A5A46]">
                              Stage
                            </span>
                          )}
                        </div>

                        {isLateHost ? (
                          <span className="shrink-0 whitespace-nowrap font-semibold text-[#B45309]">Late RSVP</span>
                        ) : isChanged ? (
                          <span className="shrink-0 whitespace-nowrap font-semibold text-[#0F766E]">Moved</span>
                        ) : free > 0 ? (
                          <span className="shrink-0 whitespace-nowrap font-semibold text-[#15803D]">{free} open</span>
                        ) : (
                          <span className="shrink-0 whitespace-nowrap text-[#6A5A46]">Full</span>
                        )}
                      </div>

                      {/* Circular Banquet Seat Medallions */}
                      <div
                        className={`grid justify-items-center gap-1.5 ${
                          table.capacity <= 8
                            ? 'grid-cols-4'
                            : table.capacity <= 10
                              ? 'grid-cols-5'
                              : 'grid-cols-6'
                        }`}
                      >
                        {seats.map((seat) => {
                          const g = seat.guest;
                          if (!g) {
                            return (
                              <span
                                key={seat.num}
                                title={`Seat ${seat.num}: Open`}
                                className="flex h-6 w-6 items-center justify-center rounded-full border border-[#15803D] bg-white text-[10px] font-semibold text-[#15803D]"
                              >
                                {seat.num}
                              </span>
                            );
                          }

                          const isLate = g.rsvp_status === 'late_rsvp';
                          const isMoved = movedGuestLookup.has(g.guest_id);
                          const isWc = g.requires_wheelchair;

                          let boxClass = section.seatClass;
                          if (isLate) {
                            boxClass = 'border-[#B45309] bg-[#C8A355] text-[#0E1A30]';
                          } else if (isMoved) {
                            boxClass = 'border-[#0E1A30] bg-[#0E1A30] text-[#FAF3E8]';
                          } else if (isWc) {
                            boxClass = 'border-[#0F766E] bg-[#0F766E] text-white';
                          }

                          return (
                            <span
                              key={seat.num}
                              title={`${g.name}${isWc ? ' (Wheelchair)' : ''}${isLate ? ' (Late RSVP)' : ''}`}
                              className={`flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-semibold ${boxClass}`}
                            >
                              {isWc ? <Accessibility className="h-3 w-3" /> : seat.num}
                            </span>
                          );
                        })}
                      </div>
                    </button>
                  );
                })}
              </div>

              {hasMore && !autoExpanded && (
                <div className="mt-3 flex justify-center">
                  <button
                    type="button"
                    onClick={() => toggleSection(section.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8C6A8] bg-[#FAF4E8]/70 px-3.5 py-1.5 text-xs font-semibold text-[#0E1A30] transition-colors hover:border-[#C8A355] hover:bg-white"
                  >
                    {isExpanded ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5 text-[#8A6612]" />
                        Show less
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5 text-[#8A6612]" />
                        Show {remainingCount} more tables
                      </>
                    )}
                  </button>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Circular Medallion Legend */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-5 border-t border-[#EDE1CE] pt-4 text-xs text-[#6A5A46]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-full border border-[#15803D] bg-white" /> Open
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-full border border-[#D97706] bg-[#FEF3C7]" /> Warm
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-full border border-[#94A3B8] bg-[#E2E8F0]" /> Moderate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-full border border-[#9CA3AF] bg-[#FAF6EE]" /> Breeze
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#0F766E] text-white">
            <Accessibility className="h-2.5 w-2.5" />
          </span>
          Wheelchair
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-full border border-[#B45309] bg-[#C8A355]" /> Late RSVP
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-full bg-[#0E1A30]" /> Moved
        </span>
      </div>
    </div>
  );
}
