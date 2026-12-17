import { Accessibility, Flame, Sparkles, Star, Wind } from 'lucide-react';

const ZONE_SECTIONS = [
  {
    id: 'warm',
    title: 'VIP Warm Zone · Indoor Hall & Heater Canopy',
    tag: 'Heated · Priority for Elders & Families',
    icon: Flame,
    iconClass: 'text-amber-500',
    pillClass: 'bg-amber-50 text-amber-800 border-amber-200',
    seatClass: 'bg-amber-100 border-amber-400 border-b-amber-500 text-amber-900',
  },
  {
    id: 'moderate',
    title: 'Classic Zone · Shamiyana Center',
    tag: 'Covered · Comfortable',
    icon: Sparkles,
    iconClass: 'text-emerald-600',
    pillClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    seatClass: 'bg-slate-200/80 border-slate-300 border-b-slate-400 text-slate-700',
  },
  {
    id: 'draughty',
    title: 'Perimeter Breeze · Main Gate & Lawn Windows',
    tag: 'Cooler Edge · Zero Elders / Kids ✓',
    icon: Wind,
    iconClass: 'text-sky-500',
    pillClass: 'bg-sky-50 text-sky-800 border-sky-200',
    seatClass: 'bg-sky-100 border-sky-300 border-b-sky-400 text-sky-900',
  },
];

export default function BookMyShowFloor({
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
    <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
      {/* BookMyShow Iconic Curved Stage Arc */}
      <div className="mx-auto mb-8 max-w-md text-center">
        <svg viewBox="0 0 400 32" className="mx-auto h-7 w-full">
          <path
            d="M 16 26 Q 200 2 384 26"
            fill="none"
            stroke="#F59E0B"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M 32 28 Q 200 8 368 28"
            fill="none"
            stroke="#FDE68A"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400">
          Royal Mandap &amp; Stage — All eyes this way
        </p>
      </div>

      {/* Clean Tier Rows */}
      <div className="space-y-8">
        {ZONE_SECTIONS.map((section) => {
          const sectionTables = tables.filter((t) => t.warmth_tier === section.id);
          if (
            filterTier !== 'all' &&
            filterTier !== 'wheelchair' &&
            filterTier !== 'changed' &&
            filterTier !== section.id
          ) {
            return null;
          }

          const Icon = section.icon;
          const totalSeats = sectionTables.reduce((acc, t) => acc + t.capacity, 0);
          const filledSeats = sectionTables.reduce(
            (acc, t) => acc + (assignments[t.table_id]?.length || 0),
            0
          );

          return (
            <div key={section.id}>
              {/* Clean Hairline Section Header */}
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <Icon className={`h-4 w-4 ${section.iconClass}`} />
                  <h3 className="text-sm font-semibold text-slate-800">{section.title}</h3>
                  <span className="hidden text-xs text-slate-400 md:inline">· {section.tag}</span>
                </div>
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${section.pillClass}`}>
                  {filledSeats} / {totalSeats} seated
                </span>
              </div>

              {/* Spacious 3-4 Col Table Pods */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                {sectionTables.map((table) => {
                  const seatedIds = assignments[table.table_id] || [];
                  const free = table.capacity - seatedIds.length;
                  const isSelected = selectedTableId === table.table_id;
                  const isLateHost = lateRsvpTableIds.has(table.table_id);
                  const isChanged = changedTableIds.has(table.table_id);

                  const matchesFilter =
                    filterTier === 'all' ||
                    filterTier === section.id ||
                    (filterTier === 'wheelchair' && table.wheelchair_accessible) ||
                    (filterTier === 'changed' && (isChanged || isLateHost));

                  const matchesSearch = !hasSearch || highlightedTableIds.has(table.table_id);
                  const dimmed = !matchesFilter || !matchesSearch;

                  const seats = Array.from({ length: table.capacity }, (_, i) => {
                    const gid = seatedIds[i];
                    return { num: i + 1, guest: gid ? guestMap.get(gid) : null };
                  });

                  return (
                    <button
                      key={table.table_id}
                      type="button"
                      onClick={() => onSelectTable(table.table_id)}
                      className={`group rounded-2xl border p-3 text-left transition-all ${
                        isSelected
                          ? 'border-[#F84464] bg-rose-50/40 shadow-md ring-2 ring-[#F84464]/20'
                          : isLateHost
                            ? 'border-rose-300 bg-rose-50/50 shadow-sm hover:border-rose-400'
                            : isChanged
                              ? 'border-violet-300 bg-violet-50/40 shadow-sm hover:border-violet-400'
                              : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white hover:shadow-sm'
                      } ${dimmed ? 'opacity-25' : 'opacity-100'}`}
                    >
                      {/* Pod Header */}
                      <div className="mb-2.5 flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold tracking-tight text-slate-900">
                            {table.table_id}
                          </span>
                          {table.near_stage && (
                            <Star
                              className="h-3.5 w-3.5 fill-amber-400 text-amber-500"
                              title="Near Stage"
                            />
                          )}
                          {table.wheelchair_accessible && (
                            <span
                              title={`Wheelchair accessible (${table.max_wheelchairs} slots)`}
                              className="inline-flex items-center rounded bg-teal-50 px-1 py-0.5 text-[10px] font-semibold text-teal-700"
                            >
                              <Accessibility className="h-3 w-3" />
                            </span>
                          )}
                        </div>

                        {isLateHost ? (
                          <span className="rounded-full bg-[#F84464] px-2 py-0.5 text-[10px] font-bold text-white">
                            Chawla
                          </span>
                        ) : isChanged ? (
                          <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            Moved
                          </span>
                        ) : free > 0 ? (
                          <span className="text-[11px] font-semibold text-[#1EA83C]">
                            {free} open
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium text-slate-400">Full</span>
                        )}
                      </div>

                      {/* Numbered BookMyShow Seat Tiles */}
                      <div className="grid grid-cols-5 gap-1.5">
                        {seats.map((seat) => {
                          const g = seat.guest;
                          if (!g) {
                            return (
                              <span
                                key={seat.num}
                                title={`Seat ${seat.num}: Available`}
                                className="flex h-6 items-center justify-center rounded-t-md rounded-b-sm border border-[#1EA83C] border-b-2 bg-white text-[10px] font-semibold text-[#1EA83C]"
                              >
                                {seat.num}
                              </span>
                            );
                          }

                          const isLate = g.rsvp_status === 'late_rsvp';
                          const isMoved = movedGuestLookup.has(g.guest_id);
                          const isWc = g.requires_wheelchair;

                          let tileClass = section.seatClass;
                          if (isLate) {
                            tileClass = 'bg-[#F84464] border-[#E11D48] border-b-[#BE123C] text-white';
                          } else if (isMoved) {
                            tileClass = 'bg-violet-600 border-violet-700 border-b-violet-800 text-white';
                          } else if (isWc) {
                            tileClass = 'bg-teal-500 border-teal-600 border-b-teal-700 text-white';
                          }

                          return (
                            <span
                              key={seat.num}
                              title={`${g.name}${isWc ? ' (♿ Wheelchair)' : ''}${isLate ? ' (Late RSVP)' : ''}`}
                              className={`flex h-6 items-center justify-center rounded-t-md rounded-b-sm border border-b-2 text-[10px] font-semibold transition-transform group-hover:scale-[1.02] ${tileClass}`}
                            >
                              {isWc ? '♿' : seat.num}
                            </span>
                          );
                        })}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* BookMyShow Clean Legend Bar */}
      <div className="mt-7 flex flex-wrap items-center justify-center gap-5 border-t border-slate-100 pt-5 text-xs font-medium text-slate-600">
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded border border-[#1EA83C] border-b-2 bg-white" />
          Available
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded border border-amber-400 border-b-2 bg-amber-100" />
          Warm Seated
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded border border-slate-300 border-b-2 bg-slate-200" />
          Moderate Seated
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded border border-sky-300 border-b-2 bg-sky-100" />
          Breeze Seated
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="flex h-4 w-4 items-center justify-center rounded border border-teal-600 bg-teal-500 text-[9px] text-white">
            ♿
          </span>
          Wheelchair
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded border border-[#E11D48] bg-[#F84464]" />
          Late RSVP (Chawla)
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-4 w-4 rounded border border-violet-700 bg-violet-600" />
          Moved
        </span>
      </div>
    </div>
  );
}
