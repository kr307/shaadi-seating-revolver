import { useState } from 'react';
import {
  Accessibility,
  ChevronDown,
  ChevronUp,
  Flame,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  Wind,
} from 'lucide-react';

const ZONE_FRIENDLY = {
  indoor_core: 'Indoor Heated Hall',
  heater_patio: 'Heater Canopy',
  tent_center: 'Shamiyana Center',
  entrance_draught: 'Main Gate Breeze',
  window_draught: 'Lawn Window Breeze',
};

export default function TableInspector({
  table,
  seatedGuestIds,
  guestMap,
  guestToTable,
  keepApartPairs,
  movedGuestLookup,
  selectedKeepApartId,
  onSelectKeepApart,
  onSelectTable,
}) {
  const [showRivalries, setShowRivalries] = useState(false);

  if (!table) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 shadow-sm">
        Click any table to see who is seated there.
      </div>
    );
  }

  const guests = seatedGuestIds.map((id) => guestMap.get(id)).filter(Boolean);
  const wcUsed = guests.filter((g) => g.requires_wheelchair).length;
  const freeSeats = table.capacity - guests.length;

  return (
    <div className="sticky top-20 space-y-4">
      {/* BookMyShow Booking-Summary Ticket Card */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm">
        <div className="border-b border-dashed border-slate-200 bg-slate-50/70 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#F84464]">
                Table Summary
              </span>
              <div className="mt-1 flex items-center gap-2">
                <h3 className="text-lg font-bold text-slate-900">
                  {table.table_id} · {table.label}
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {ZONE_FRIENDLY[table.zone] || table.zone}
                {table.near_stage ? ' · ★ Near Stage' : ''}
              </p>
            </div>

            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${
                table.warmth_tier === 'warm'
                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                  : table.warmth_tier === 'draughty'
                    ? 'border-sky-200 bg-sky-50 text-sky-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              {table.warmth_tier === 'warm' && <Flame className="h-3.5 w-3.5" />}
              {table.warmth_tier === 'draughty' && <Wind className="h-3.5 w-3.5" />}
              {table.warmth_tier === 'draughty' ? 'Breeze' : table.warmth_tier}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-slate-700 shadow-xs ring-1 ring-slate-200">
              {guests.length} / {table.capacity} Seated
            </span>
            {freeSeats > 0 && (
              <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-[#1EA83C] ring-1 ring-emerald-200">
                {freeSeats} Open
              </span>
            )}
            {table.wheelchair_accessible && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1 font-semibold text-teal-800 ring-1 ring-teal-200">
                <Accessibility className="h-3.5 w-3.5" /> {wcUsed}/{table.max_wheelchairs} Wheelchair
              </span>
            )}
          </div>
        </div>

        {/* Clean Guest List */}
        <div className="max-h-[430px] divide-y divide-slate-100 overflow-y-auto px-5 py-2">
          {guests.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              All {table.capacity} seats at {table.table_id} are currently open.
            </p>
          ) : (
            guests.map((guest, idx) => {
              const movedInfo = movedGuestLookup.get(guest.guest_id);
              const isLate = guest.rsvp_status === 'late_rsvp';
              const rivalPairs = keepApartPairs.filter(
                (p) => p.guest_a === guest.guest_id || p.guest_b === guest.guest_id
              );

              return (
                <div key={guest.guest_id} className="py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${
                          isLate
                            ? 'bg-[#F84464] text-white'
                            : movedInfo
                              ? 'bg-violet-600 text-white'
                              : guest.requires_wheelchair
                                ? 'bg-teal-500 text-white'
                                : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div>
                        <p className="font-semibold text-slate-900">{guest.name}</p>
                        <p className="text-[11px] text-slate-500">{guest.family_name}</p>
                      </div>
                    </div>

                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                      {guest.dietary}
                    </span>
                  </div>

                  {(guest.requires_wheelchair ||
                    guest.avoid_draught ||
                    isLate ||
                    movedInfo ||
                    rivalPairs.length > 0) && (
                    <div className="mt-2 flex flex-wrap gap-1.5 pl-8">
                      {guest.requires_wheelchair && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-medium text-teal-800 ring-1 ring-teal-200">
                          <Accessibility className="h-3 w-3" /> Wheelchair
                        </span>
                      )}
                      {guest.avoid_draught && (
                        <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-800 ring-1 ring-sky-200">
                          Away from cold
                        </span>
                      )}
                      {isLate && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-[#F84464] ring-1 ring-rose-200">
                          <Sparkles className="h-3 w-3" /> Late RSVP
                        </span>
                      )}
                      {movedInfo && (
                        <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700 ring-1 ring-violet-200">
                          Moved {movedInfo.from_table} → {movedInfo.to_table}
                        </span>
                      )}
                      {rivalPairs.map((pair) => {
                        const otherId = pair.guest_a === guest.guest_id ? pair.guest_b : pair.guest_a;
                        const otherTable = guestToTable.get(otherId);
                        return (
                          <button
                            key={pair.rule_id}
                            type="button"
                            onClick={() => onSelectKeepApart(pair.rule_id)}
                            className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                          >
                            <ShieldAlert className="h-3 w-3" /> Kept apart from {guestMap.get(otherId)?.name} ({otherTable})
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Collapsible Rivalry Watch */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-sm">
        <button
          type="button"
          onClick={() => setShowRivalries((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-3.5 text-left"
        >
          <span className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Users className="h-4 w-4 text-[#F84464]" />
            Keep-Apart Rivalry Watch ({keepApartPairs.length} separated ✓)
          </span>
          {showRivalries ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {showRivalries && (
          <div className="space-y-2 border-t border-slate-100 p-4">
            {keepApartPairs.map((pair) => {
              const ga = guestMap.get(pair.guest_a);
              const gb = guestMap.get(pair.guest_b);
              const ta = guestToTable.get(pair.guest_a);
              const tb = guestToTable.get(pair.guest_b);
              const separated = Boolean(ta && tb && ta !== tb);
              const active = selectedKeepApartId === pair.rule_id;

              return (
                <button
                  key={pair.rule_id}
                  type="button"
                  onClick={() => {
                    onSelectKeepApart(active ? null : pair.rule_id);
                    if (ta) onSelectTable(ta);
                  }}
                  className={`w-full rounded-xl border p-2.5 text-left text-xs transition ${
                    active
                      ? 'border-[#F84464] bg-rose-50/50'
                      : 'border-slate-200 bg-slate-50/60 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      {ga?.name || pair.guest_a} <span className="font-normal text-slate-400">vs</span>{' '}
                      {gb?.name || pair.guest_b}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        separated ? 'bg-emerald-50 text-[#1EA83C]' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      <ShieldCheck className="h-3 w-3" />
                      {ta || '?'} ≠ {tb || '?'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{pair.reason}</p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
