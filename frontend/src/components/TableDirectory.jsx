import { Accessibility } from 'lucide-react';

const TIER_META = [
  {
    id: 'warm',
    title: 'Warm Section — Indoor Hall & Heater Canopy',
    subtitle: 'Priority for elders, wheelchairs, and warm requests',
    seatClass: 'border-[#D97706] bg-[#FEF3C7] text-[#78350F]',
  },
  {
    id: 'moderate',
    title: 'Moderate Section — Shamiyana Center',
    subtitle: 'Covered center seating away from cold draughts',
    seatClass: 'border-[#94A3B8] bg-[#E2E8F0] text-[#0F1111]',
  },
  {
    id: 'draughty',
    title: 'Perimeter Breeze — Gate & Lawn Windows',
    subtitle: 'Near exits and windows; elders and children kept clear',
    seatClass: 'border-[#9CA3AF] bg-[#F3F4F6] text-[#374151]',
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

  return (
    <div className="rounded-lg border border-[#D5D9D9] bg-white p-5">
      {/* BookMyShow-style Stage Arc */}
      <div className="mx-auto mb-6 max-w-md text-center">
        <svg viewBox="0 0 400 26" className="mx-auto h-6 w-full">
          <path
            d="M 20 22 Q 200 3 380 22"
            fill="none"
            stroke="#232F3E"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </svg>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[#565959]">
          Stage / Mandap — All eyes this way
        </p>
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

          return (
            <section key={section.id} className="border-t border-[#EAEDED] pt-4 first:border-t-0 first:pt-0">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0F1111]">{section.title}</h2>
                  <p className="text-xs text-[#565959]">{section.subtitle}</p>
                </div>
                <span className="text-xs font-medium text-[#565959]">
                  {occupiedSeats} / {totalSeats} seated
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                {sectionTables.map((table) => {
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
                      className={`rounded-lg border p-3 text-left transition-colors ${isSelected
                          ? 'border-[#007185] bg-[#F2F9FA] ring-1 ring-[#007185]'
                          : isLateHost
                            ? 'border-[#C45500] bg-[#FFF8F3] hover:bg-[#FFF2E8]'
                            : isChanged
                              ? 'border-[#007185]/60 bg-[#F7FAFA]'
                              : 'border-[#D5D9D9] bg-[#FAFAFA] hover:bg-white'
                        }`}
                    >
                      <div className="mb-2 flex items-center justify-between gap-1 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[#0F1111]">{table.table_id}</span>
                          {table.wheelchair_accessible && (
                            <span
                              title={`Wheelchair accessible (${table.max_wheelchairs} slots)`}
                              className="inline-flex items-center text-[#007185]"
                            >
                              <Accessibility className="h-3.5 w-3.5" />
                            </span>
                          )}
                          {table.near_stage && (
                            <span title="Near stage" className="text-[10px] text-[#565959]">
                              Stage
                            </span>
                          )}
                        </div>

                        {isLateHost ? (
                          <span className="font-semibold text-[#C45500]">Late RSVP</span>
                        ) : isChanged ? (
                          <span className="font-semibold text-[#007185]">Moved</span>
                        ) : free > 0 ? (
                          <span className="font-semibold text-[#067D62]">{free} open</span>
                        ) : (
                          <span className="text-[#565959]">Full</span>
                        )}
                      </div>

                      {/* BookMyShow 2x5 Seat Boxes */}
                      <div className="grid grid-cols-5 gap-1">
                        {seats.map((seat) => {
                          const g = seat.guest;
                          if (!g) {
                            return (
                              <span
                                key={seat.num}
                                title={`Seat ${seat.num}: Open`}
                                className="flex h-6 items-center justify-center rounded border border-[#067D62] bg-white text-[10px] font-semibold text-[#067D62]"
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
                            boxClass = 'border-[#C45500] bg-[#FF9900] text-[#0F1111]';
                          } else if (isMoved) {
                            boxClass = 'border-[#232F3E] bg-[#232F3E] text-white';
                          } else if (isWc) {
                            boxClass = 'border-[#007185] bg-[#007185] text-white';
                          }

                          return (
                            <span
                              key={seat.num}
                              title={`${g.name}${isWc ? ' (Wheelchair)' : ''}${isLate ? ' (Late RSVP)' : ''}`}
                              className={`flex h-6 items-center justify-center rounded border text-[10px] font-semibold ${boxClass}`}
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
            </section>
          );
        })}
      </div>

      {/* Clean Legend */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-5 border-t border-[#EAEDED] pt-4 text-xs text-[#565959]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border border-[#067D62] bg-white" /> Open
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border border-[#D97706] bg-[#FEF3C7]" /> Warm
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border border-[#94A3B8] bg-[#E2E8F0]" /> Moderate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border border-[#9CA3AF] bg-[#F3F4F6]" /> Breeze
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="flex h-3.5 w-3.5 items-center justify-center rounded bg-[#007185] text-white">
            <Accessibility className="h-2.5 w-2.5" />
          </span>
          Wheelchair
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded border border-[#C45500] bg-[#FF9900]" /> Late RSVP
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded bg-[#232F3E]" /> Moved
        </span>
      </div>
    </div>
  );
}
