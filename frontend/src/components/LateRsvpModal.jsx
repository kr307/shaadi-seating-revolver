import { useMemo, useState } from 'react';
import { X } from 'lucide-react';

export default function LateRsvpModal({
  isOpen,
  onClose,
  onSubmit,
  loading,
  families,
  remainingSeats,
  totalCapacity,
  remainingWheelchairSlots,
  totalWheelchairSlots,
}) {
  const [familyName, setFamilyName] = useState('');
  const [side, setSide] = useState('bride');
  const [guestCount, setGuestCount] = useState(4);
  const [elderCount, setElderCount] = useState(1);
  const [wheelchairCount, setWheelchairCount] = useState(0);
  const [prefersWarm, setPrefersWarm] = useState(true);
  const [avoidFamilyIds, setAvoidFamilyIds] = useState([]);
  const [familyFilter, setFamilyFilter] = useState('');
  const [formError, setFormError] = useState('');

  const filteredFamilies = useMemo(() => {
    const q = familyFilter.trim().toLowerCase();
    if (!q) return families;
    return families.filter(
      (f) =>
        f.family_id.toLowerCase().includes(q) ||
        f.family_name.toLowerCase().includes(q)
    );
  }, [families, familyFilter]);

  if (!isOpen) return null;

  function handleGuestCountChange(nextVal) {
    const parsed = Math.max(1, Math.min(20, Number.parseInt(nextVal || '1', 10) || 1));
    setGuestCount(parsed);
    if (elderCount > parsed) setElderCount(parsed);
    if (wheelchairCount > parsed) setWheelchairCount(parsed);
  }

  function toggleAvoidFamily(fid) {
    setAvoidFamilyIds((prev) =>
      prev.includes(fid) ? prev.filter((id) => id !== fid) : [...prev, fid]
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = familyName.trim();
    if (!trimmed) {
      setFormError('Please enter a family name.');
      return;
    }
    if (trimmed.length > 80) {
      setFormError('Family name must be 80 characters or fewer.');
      return;
    }
    setFormError('');
    await onSubmit({
      family_name: trimmed,
      side,
      guest_count: guestCount,
      elder_count: elderCount,
      wheelchair_count: wheelchairCount,
      prefers_warm_table: prefersWarm,
      avoid_family_ids: avoidFamilyIds,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="late-rsvp-modal-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-[#D5D9D9] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#EAEDED] bg-[#232F3E] px-5 py-3.5 text-white rounded-t-lg">
          <div>
            <h2 id="late-rsvp-modal-title" className="text-sm font-bold">
              Add Custom Late-RSVP Family
            </h2>
            <p className="text-[11px] text-slate-300">
              Seats the new family together while minimizing moves for already-seated guests
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#EAEDED] bg-[#F7FAFA] px-3 py-2 text-[11px] text-[#565959]">
            <span>
              Available seats:{' '}
              <strong className="text-[#0F1111]">
                {remainingSeats} / {totalCapacity}
              </strong>
            </span>
            <span>
              Available wheelchair slots:{' '}
              <strong className="text-[#0F1111]">
                {remainingWheelchairSlots} / {totalWheelchairSlots}
              </strong>
            </span>
          </div>

          {formError && (
            <div className="rounded-md border border-[#B12704]/40 bg-[#FDF3F2] px-3 py-2 text-[#B12704]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-[#0F1111]" htmlFor="new-family-name">
                Family Name *
              </label>
              <input
                id="new-family-name"
                type="text"
                maxLength={80}
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                placeholder="e.g. Malhotra Cousins"
                className="w-full rounded-md border border-[#888C8C] px-3 py-1.5 text-xs text-[#0F1111] focus:border-[#007185] focus:ring-1 focus:ring-[#007185] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#0F1111]" htmlFor="new-family-side">
                Wedding Side
              </label>
              <select
                id="new-family-side"
                value={side}
                onChange={(e) => setSide(e.target.value)}
                className="w-full rounded-md border border-[#888C8C] bg-white px-2.5 py-1.5 text-xs text-[#0F1111] focus:border-[#007185] focus:ring-1 focus:ring-[#007185] focus:outline-none"
              >
                <option value="bride">Bride</option>
                <option value="groom">Groom</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#0F1111]" htmlFor="new-guest-count">
                Guests
              </label>
              <input
                id="new-guest-count"
                type="number"
                min={1}
                max={20}
                value={guestCount}
                onChange={(e) => handleGuestCountChange(e.target.value)}
                className="w-full rounded-md border border-[#888C8C] px-2.5 py-1.5 text-xs text-[#0F1111] focus:border-[#007185] focus:ring-1 focus:ring-[#007185] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#0F1111]" htmlFor="new-elder-count">
                Elders
              </label>
              <input
                id="new-elder-count"
                type="number"
                min={0}
                max={guestCount}
                value={elderCount}
                onChange={(e) =>
                  setElderCount(
                    Math.max(0, Math.min(guestCount, Number.parseInt(e.target.value || '0', 10) || 0))
                  )
                }
                className="w-full rounded-md border border-[#888C8C] px-2.5 py-1.5 text-xs text-[#0F1111] focus:border-[#007185] focus:ring-1 focus:ring-[#007185] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#0F1111]" htmlFor="new-wc-count">
                Wheelchairs
              </label>
              <input
                id="new-wc-count"
                type="number"
                min={0}
                max={guestCount}
                value={wheelchairCount}
                onChange={(e) =>
                  setWheelchairCount(
                    Math.max(0, Math.min(guestCount, Number.parseInt(e.target.value || '0', 10) || 0))
                  )
                }
                className="w-full rounded-md border border-[#888C8C] px-2.5 py-1.5 text-xs text-[#0F1111] focus:border-[#007185] focus:ring-1 focus:ring-[#007185] focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#0F1111]">
            <input
              type="checkbox"
              checked={prefersWarm}
              onChange={(e) => setPrefersWarm(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#007185]"
            />
            <span>Prefers warm table (also avoids cold draught zones)</span>
          </label>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-semibold text-[#0F1111]" htmlFor="avoid-family-filter">
                Keep Apart From Existing Families (optional)
              </label>
              {avoidFamilyIds.length > 0 && (
                <span className="text-[11px] font-semibold text-[#007185]">
                  {avoidFamilyIds.length} selected
                </span>
              )}
            </div>
            <input
              id="avoid-family-filter"
              type="text"
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value)}
              placeholder="Filter families by name or ID (e.g. Sharma, FAM_003)"
              className="mb-2 w-full rounded-md border border-[#D5D9D9] px-2.5 py-1.5 text-xs text-[#0F1111] focus:border-[#007185] focus:outline-none"
            />
            <div className="max-h-36 divide-y divide-[#EAEDED] overflow-y-auto rounded-md border border-[#D5D9D9]">
              {filteredFamilies.length === 0 ? (
                <p className="p-2.5 text-center text-[11px] text-[#565959]">No matching families.</p>
              ) : (
                filteredFamilies.map((fam) => {
                  const checked = avoidFamilyIds.includes(fam.family_id);
                  return (
                    <label
                      key={fam.family_id}
                      className="flex cursor-pointer items-center justify-between px-3 py-1.5 hover:bg-[#F7FAFA]"
                    >
                      <span className="flex items-center gap-2 text-[11px] text-[#0F1111]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAvoidFamily(fam.family_id)}
                          className="h-3.5 w-3.5 accent-[#007185]"
                        />
                        <span>{fam.family_name}</span>
                      </span>
                      <span className="text-[10px] text-[#565959]">{fam.family_id}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#EAEDED] pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-md border border-[#D5D9D9] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F1111] hover:bg-[#F7FAFA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-md bg-[#FF9900] px-4 py-1.5 text-xs font-bold text-[#0F1111] hover:bg-[#F3A847] disabled:opacity-60"
            >
              {loading ? 'Re-solving...' : 'Seat Late Family'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
