const ZONE_LABELS = {
  indoor_core: 'Indoor Hall (Warm)',
  heater_patio: 'Heater Canopy (Warm)',
  tent_center: 'Shamiyana Center (Moderate)',
  entrance_draught: 'Main Gate (Breeze)',
  window_draught: 'Lawn Window (Breeze)',
};

export default function TableInspector({
  table,
  seatedGuestIds,
  guestMap,
  guestToTable,
  keepApartPairs,
  movedGuestLookup,
  onSelectTable,
}) {
  if (!table) {
    return (
      <div className="rounded-lg border border-[#D5D9D9] bg-white p-5 text-sm text-[#565959]">
        Select a table to view its guest list.
      </div>
    );
  }

  const guests = seatedGuestIds.map((id) => guestMap.get(id)).filter(Boolean);
  const wcUsed = guests.filter((g) => g.requires_wheelchair).length;
  const freeSeats = table.capacity - guests.length;

  return (
    <aside className="sticky top-4 rounded-lg border border-[#D5D9D9] bg-white">
      <div className="border-b border-[#EAEDED] p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#0F1111]">
              {table.table_id} — {table.label}
            </h3>
            <p className="mt-0.5 text-xs text-[#565959]">
              {ZONE_LABELS[table.zone] || table.zone}
              {table.near_stage ? ' · Near stage' : ''}
            </p>
          </div>
          <span
            className={`text-xs font-semibold ${
              freeSeats > 0 ? 'text-[#067D62]' : 'text-[#565959]'
            }`}
          >
            {freeSeats > 0 ? `${freeSeats} open` : 'Full'}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#EAEDED] pt-3 text-xs text-[#565959]">
          <div>
            Seated:{' '}
            <strong className="text-[#0F1111]">
              {guests.length} of {table.capacity}
            </strong>
          </div>
          <div>
            Wheelchair slots:{' '}
            <strong className="text-[#0F1111]">
              {table.wheelchair_accessible ? `${wcUsed} of ${table.max_wheelchairs}` : 'None'}
            </strong>
          </div>
        </div>
      </div>

      <div className="max-h-[540px] divide-y divide-[#EAEDED] overflow-y-auto">
        {guests.length === 0 ? (
          <p className="p-6 text-center text-xs text-[#565959]">
            No guests seated at {table.table_id}.
          </p>
        ) : (
          guests.map((guest, idx) => {
            const movedInfo = movedGuestLookup.get(guest.guest_id);
            const isLate = guest.rsvp_status === 'late_rsvp';
            const rivalPairs = keepApartPairs.filter(
              (p) => p.guest_a === guest.guest_id || p.guest_b === guest.guest_id
            );

            const notes = [];
            if (guest.requires_wheelchair) notes.push('Wheelchair');
            if (guest.avoid_draught) notes.push('Avoid cold draught');
            if (guest.prefers_warm_table) notes.push('Prefers warm');
            notes.push(guest.dietary.toUpperCase());

            return (
              <div key={guest.guest_id} className="px-4 py-3 text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-semibold text-[#0F1111]">
                    {idx + 1}. {guest.name}
                  </p>
                  <span className="shrink-0 text-[11px] text-[#565959]">{guest.guest_id}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#565959]">{guest.family_name}</p>
                <p className="mt-1 text-[11px] text-[#565959]">{notes.join(' · ')}</p>

                {isLate && (
                  <p className="mt-1 text-[11px] font-semibold text-[#C45500]">
                    Late RSVP arrival (Chawla family)
                  </p>
                )}

                {movedInfo && (
                  <p className="mt-1 text-[11px] font-semibold text-[#007185]">
                    Moved from {movedInfo.from_table} to {movedInfo.to_table}
                  </p>
                )}

                {rivalPairs.map((pair) => {
                  const otherId = pair.guest_a === guest.guest_id ? pair.guest_b : pair.guest_a;
                  const otherTable = guestToTable.get(otherId);
                  return (
                    <p key={pair.rule_id} className="mt-1 text-[11px] text-[#565959]">
                      Kept apart from {guestMap.get(otherId)?.name} (at{' '}
                      <button
                        type="button"
                        onClick={() => otherTable && onSelectTable(otherTable)}
                        className="font-semibold text-[#007185] hover:underline"
                      >
                        {otherTable}
                      </button>
                      )
                    </p>
                  );
                })}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
