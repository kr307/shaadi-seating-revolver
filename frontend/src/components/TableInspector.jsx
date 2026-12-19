import { useEffect, useState } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';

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
  loading = false,
  isMobileSheet = false,
  onClose = null,
  onSelectTable,
  onEditGuest,
  onDeleteGuests,
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedForDelete, setSelectedForDelete] = useState(() => new Set());
  const [editingGuest, setEditingGuest] = useState(null);
  const [draft, setDraft] = useState({
    name: '',
    family_name: '',
    side: 'bride',
    age_group: 'adult',
    dietary: 'veg',
    requires_wheelchair: false,
    prefers_warm_table: false,
    avoid_draught: false,
  });

  // Reset modal/selection state if table changes
  useEffect(() => {
    setDeleteOpen(false);
    setSelectedForDelete(new Set());
    setEditingGuest(null);
  }, [table?.table_id]);

  // Escape key closes open dialogs
  useEffect(() => {
    if (!deleteOpen && !editingGuest) return;
    const onKey = (e) => {
      if (e.key === 'Escape' && !loading) {
        setDeleteOpen(false);
        setEditingGuest(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteOpen, editingGuest, loading]);

  if (!table) {
    return (
      <div className="rounded-t-[24px] rounded-b-[10px] border border-[#D8C6A8] bg-[#FFFDF9] p-5 text-sm text-[#6A5A46]">
        Select a table to view its guest list.
      </div>
    );
  }

  const guests = seatedGuestIds.map((id) => guestMap.get(id)).filter(Boolean);
  const wcUsed = guests.filter((g) => g.requires_wheelchair).length;
  const freeSeats = table.capacity - guests.length;

  function openDeleteModal() {
    setSelectedForDelete(new Set());
    setDeleteOpen(true);
  }

  function toggleDeleteId(guestId) {
    setSelectedForDelete((prev) => {
      const next = new Set(prev);
      if (next.has(guestId)) next.delete(guestId);
      else next.add(guestId);
      return next;
    });
  }

  function toggleSelectAllDelete() {
    if (selectedForDelete.size === guests.length) {
      setSelectedForDelete(new Set());
    } else {
      setSelectedForDelete(new Set(guests.map((g) => g.guest_id)));
    }
  }

  async function handleConfirmDelete() {
    if (selectedForDelete.size === 0 || typeof onDeleteGuests !== 'function') return;
    await onDeleteGuests([...selectedForDelete]);
    setSelectedForDelete(new Set());
    setDeleteOpen(false);
  }

  function openEditModal(guest) {
    setEditingGuest(guest);
    setDraft({
      name: guest.name || '',
      family_name: guest.family_name || '',
      side: guest.side === 'groom' ? 'groom' : 'bride',
      age_group: guest.age_group || 'adult',
      dietary: (guest.dietary || 'veg').toLowerCase().replace('-', '_'),
      requires_wheelchair: Boolean(guest.requires_wheelchair),
      prefers_warm_table: Boolean(guest.prefers_warm_table),
      avoid_draught: Boolean(guest.avoid_draught),
    });
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editingGuest || !draft.name.trim() || typeof onEditGuest !== 'function') return;
    await onEditGuest(editingGuest.guest_id, {
      name: draft.name.trim(),
      family_name: draft.family_name.trim() || editingGuest.family_name,
      side: draft.side,
      age_group: draft.age_group,
      dietary: draft.dietary,
      requires_wheelchair: draft.requires_wheelchair,
      prefers_warm_table: draft.prefers_warm_table,
      avoid_draught: draft.avoid_draught,
    });
    setEditingGuest(null);
  }

  const allSelected = guests.length > 0 && selectedForDelete.size === guests.length;

  return (
    <>
      <aside
        className={
          isMobileSheet
            ? 'flex h-full flex-col overflow-hidden rounded-t-[24px] border-t-2 border-x border-[#0E1A30] bg-[#FFFDF9] shadow-2xl'
            : 'sticky top-4 overflow-hidden rounded-t-[24px] rounded-b-[10px] border border-[#C8A355]/55 bg-white shadow-[0_14px_38px_-14px_rgba(14,26,48,0.18)]'
        }
      >
        <div
          className={`shrink-0 border-b border-[#E5D8C5] bg-[#FAF4E8]/85 ${
            isMobileSheet ? 'px-4 pt-2.5 pb-3.5' : 'p-4'
          }`}
        >
          {isMobileSheet && (
            <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#D8C6A8]" aria-hidden="true" />
          )}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-serif text-sm font-bold text-[#0E1A30] whitespace-nowrap">
                {table.table_id} — {table.label}
              </h3>
              <p className="mt-0.5 text-xs text-[#6A5A46]">
                {ZONE_LABELS[table.zone] || table.zone}
                {table.near_stage ? ' · Near stage' : ''}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  freeSeats > 0 ? 'bg-[#E8F6EE] text-[#15803D]' : 'bg-[#EFE4D4] text-[#6A5A46]'
                }`}
              >
                {freeSeats > 0 ? `${freeSeats} open` : 'Full'}
              </span>
              {isMobileSheet && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close table details"
                  className="rounded-full border border-[#D8C6A8] bg-white p-1 text-[#0E1A30] hover:bg-[#FAF3E8]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5D8C5] pt-3 text-xs text-[#6A5A46]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Seated:{' '}
                <strong className="text-[#0E1A30]">
                  {guests.length} of {table.capacity}
                </strong>
              </span>
              <span>
                Wheelchair:{' '}
                <strong className="text-[#0E1A30]">
                  {table.wheelchair_accessible ? `${wcUsed} of ${table.max_wheelchairs}` : 'None'}
                </strong>
              </span>
            </div>

            {onDeleteGuests && guests.length > 0 && (
              <button
                type="button"
                onClick={openDeleteModal}
                disabled={loading}
                className="inline-flex items-center gap-1 rounded-full border border-[#9F1239]/35 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#9F1239] transition-colors hover:bg-[#FFF1F2] disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
                Delete
              </button>
            )}
          </div>
        </div>

        <div
          className={
            isMobileSheet
              ? 'flex-1 divide-y divide-[#EFE4D4] overflow-y-auto'
              : 'max-h-[540px] divide-y divide-[#EFE4D4] overflow-y-auto'
          }
        >
          {guests.length === 0 ? (
            <p className="p-6 text-center text-xs text-[#6A5A46]">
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
              notes.push((guest.dietary || 'veg').replace('_', '-').toUpperCase());

              return (
                <div key={guest.guest_id} className="px-4 py-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#0E1A30]">
                        {idx + 1}. {guest.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#6A5A46]">
                        {guest.family_name}
                        {guest.side ? ` (${guest.side === 'groom' ? 'Groom' : 'Bride'})` : ''}
                      </p>
                      <p className="mt-1 text-[11px] text-[#6A5A46]">{notes.join(' · ')}</p>

                      {isLate && (
                        <p className="mt-1 text-[11px] font-semibold text-[#B45309]">
                          Late RSVP arrival
                        </p>
                      )}

                      {movedInfo && (
                        <p className="mt-1 text-[11px] font-semibold text-[#0F766E]">
                          Moved from {movedInfo.from_table} to {movedInfo.to_table}
                        </p>
                      )}

                      {rivalPairs.map((pair) => {
                        const otherId = pair.guest_a === guest.guest_id ? pair.guest_b : pair.guest_a;
                        const otherTable = guestToTable.get(otherId);
                        return (
                          <p key={pair.rule_id} className="mt-1 text-[11px] text-[#6A5A46]">
                            Kept apart from {guestMap.get(otherId)?.name} (at{' '}
                            <button
                              type="button"
                              onClick={() => otherTable && onSelectTable(otherTable)}
                              className="font-semibold text-[#0F766E] hover:underline"
                            >
                              {otherTable}
                            </button>
                            )
                          </p>
                        );
                      })}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="text-[11px] text-[#6A5A46]">{guest.guest_id}</span>
                      {onEditGuest && (
                        <button
                          type="button"
                          onClick={() => openEditModal(guest)}
                          disabled={loading}
                          aria-label={`Edit ${guest.name}`}
                          className="inline-flex items-center gap-1 rounded-full border border-[#D4C3A8] bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#0E1A30] transition-colors hover:border-[#0E1A30] hover:bg-[#FAF3E8] disabled:opacity-50"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Delete Members Selection Modal (select 1, multiple, or all members) */}
      {deleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1A30]/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="table-delete-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !loading) setDeleteOpen(false);
          }}
        >
          <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-t-[24px] rounded-b-[10px] border-2 border-[#0E1A30] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5D8C5] bg-[#0E1A30] px-5 py-3.5 text-[#FAF3E8]">
              <div>
                <h2 id="table-delete-title" className="font-serif text-base font-semibold">
                  Delete Members — {table.table_id}
                </h2>
                <p className="text-[11px] text-[#D7CEBF]">
                  Select one, multiple, or all guests to remove from {table.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !loading && setDeleteOpen(false)}
                aria-label="Close delete dialog"
                className="rounded-sm p-1 text-[#D7CEBF] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between border-b border-[#EFE4D4] bg-[#FAF4E8] px-5 py-2.5 text-xs">
              <span className="text-[#6A5A46]">
                Selected: <strong className="text-[#0E1A30]">{selectedForDelete.size}</strong> of{' '}
                <strong>{guests.length}</strong>
              </span>
              <button
                type="button"
                onClick={toggleSelectAllDelete}
                className="font-semibold text-[#0E1A30] hover:underline"
              >
                {allSelected ? 'Clear all' : `Select all (${guests.length})`}
              </button>
            </div>

            <div className="flex-1 divide-y divide-[#EFE4D4] overflow-y-auto px-5 py-1">
              {guests.map((g, idx) => {
                const checked = selectedForDelete.has(g.guest_id);
                return (
                  <label
                    key={g.guest_id}
                    className="flex cursor-pointer items-center justify-between gap-3 py-2.5 text-xs hover:bg-[#FAF6EE]/60"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDeleteId(g.guest_id)}
                        className="h-4 w-4 accent-[#9F1239]"
                      />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#0E1A30]">
                          {idx + 1}. {g.name}
                        </p>
                        <p className="truncate text-[11px] text-[#6A5A46]">{g.family_name}</p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-[#6A5A46]">
                      {g.guest_id}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#EFE4D4] bg-[#FAF4E8]/50 px-5 py-3">
              <button
                type="button"
                onClick={() => setDeleteOpen(false)}
                disabled={loading}
                className="rounded-full border border-[#D8C6A8] bg-white px-4 py-1.5 text-xs font-medium text-[#0E1A30] hover:bg-[#FAF3E8]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={loading || selectedForDelete.size === 0}
                className="rounded-full bg-[#9F1239] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#881337] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading
                  ? 'Deleting...'
                  : allSelected
                    ? `Delete All (${guests.length})`
                    : `Delete Selected (${selectedForDelete.size})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Guest Modal */}
      {editingGuest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1A30]/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="table-edit-guest-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !loading) setEditingGuest(null);
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-t-[24px] rounded-b-[10px] border-2 border-[#0E1A30] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#C8A355]/50 bg-[#0E1A30] px-5 py-3.5 text-[#FAF3E8]">
              <div>
                <h2 id="table-edit-guest-title" className="font-serif text-base font-semibold">
                  Edit Guest — {editingGuest.guest_id}
                </h2>
                <p className="text-[11px] text-[#D7CEBF]">
                  Update name, family, dietary note, or seating requirements
                </p>
              </div>
              <button
                type="button"
                onClick={() => !loading && setEditingGuest(null)}
                aria-label="Close edit dialog"
                className="rounded-sm p-1 text-[#D7CEBF] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 p-5 text-xs">
              <div>
                <label htmlFor="edit-guest-name" className="mb-1 block font-semibold text-[#0E1A30]">
                  Guest Name
                </label>
                <input
                  id="edit-guest-name"
                  type="text"
                  required
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full rounded-md border border-[#D4C3A8] px-3 py-1.5 text-xs text-[#0E1A30] focus:border-[#0E1A30] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-guest-family" className="mb-1 block font-semibold text-[#0E1A30]">
                  Family Name
                </label>
                <input
                  id="edit-guest-family"
                  type="text"
                  value={draft.family_name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, family_name: e.target.value }))}
                  className="w-full rounded-md border border-[#D4C3A8] px-3 py-1.5 text-xs text-[#0E1A30] focus:border-[#0E1A30] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="edit-guest-side" className="mb-1 block font-semibold text-[#0E1A30]">
                    Side
                  </label>
                  <select
                    id="edit-guest-side"
                    value={draft.side}
                    onChange={(e) => setDraft((prev) => ({ ...prev, side: e.target.value }))}
                    className="w-full rounded-md border border-[#D4C3A8] bg-white px-2.5 py-1.5 text-xs text-[#0E1A30] focus:border-[#0E1A30] focus:outline-none"
                  >
                    <option value="bride">Bride</option>
                    <option value="groom">Groom</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="edit-guest-age" className="mb-1 block font-semibold text-[#0E1A30]">
                    Age Group
                  </label>
                  <select
                    id="edit-guest-age"
                    value={draft.age_group}
                    onChange={(e) => setDraft((prev) => ({ ...prev, age_group: e.target.value }))}
                    className="w-full rounded-md border border-[#D4C3A8] bg-white px-2.5 py-1.5 text-xs text-[#0E1A30] focus:border-[#0E1A30] focus:outline-none"
                  >
                    <option value="adult">Adult</option>
                    <option value="elder">Elder</option>
                    <option value="child">Child</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="edit-guest-diet" className="mb-1 block font-semibold text-[#0E1A30]">
                    Dietary
                  </label>
                  <select
                    id="edit-guest-diet"
                    value={draft.dietary}
                    onChange={(e) => setDraft((prev) => ({ ...prev, dietary: e.target.value }))}
                    className="w-full rounded-md border border-[#D4C3A8] bg-white px-2.5 py-1.5 text-xs text-[#0E1A30] focus:border-[#0E1A30] focus:outline-none"
                  >
                    <option value="veg">Veg</option>
                    <option value="jain">Jain</option>
                    <option value="vegan">Vegan</option>
                    <option value="non_veg">Non-Veg</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5 rounded-md border border-[#EFE4D4] bg-[#FAF4E8]/60 p-3">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.requires_wheelchair}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, requires_wheelchair: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 accent-[#0F766E]"
                  />
                  <span>Requires wheelchair access</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.prefers_warm_table}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, prefers_warm_table: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 accent-[#C8A355]"
                  />
                  <span>Prefers warm table</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draft.avoid_draught}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, avoid_draught: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 accent-[#0E1A30]"
                  />
                  <span>Avoid cold draught</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#EFE4D4] pt-3">
                <button
                  type="button"
                  onClick={() => setEditingGuest(null)}
                  disabled={loading}
                  className="rounded-full border border-[#D8C6A8] bg-white px-4 py-1.5 text-xs font-medium text-[#0E1A30] hover:bg-[#FAF3E8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || !draft.name.trim()}
                  className="rounded-full bg-[#0E1A30] px-4 py-1.5 text-xs font-bold text-[#FAF3E8] hover:bg-[#192B4D] disabled:opacity-50"
                >
                  {loading ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
