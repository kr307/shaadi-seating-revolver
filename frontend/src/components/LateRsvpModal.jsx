import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import CustomRsvpManager from './CustomRsvpManager';

const DIETARY_OPTIONS = [
  { value: 'veg', label: 'Veg' },
  { value: 'non_veg', label: 'Non-Veg' },
  { value: 'jain', label: 'Jain' },
  { value: 'vegan', label: 'Vegan' },
];

function buildDefaultMembers(count, elderCount, wcCount, prevMembers = [], defaultDietary = 'veg') {
  return Array.from({ length: count }, (_, idx) => {
    const prev = prevMembers[idx];
    if (prev) return prev;
    return {
      name: '',
      is_elder: idx < elderCount,
      requires_wheelchair: idx < wcCount,
      dietary: defaultDietary,
    };
  });
}

export default function LateRsvpModal({
  isOpen,
  onClose,
  onSubmit,
  loading,
  families,
  customLateFamilies = [],
  onEditFamilyName,
  onEditMemberName,
  onDeleteFamilyMembers,
  onDeleteSingleMember,
  onSelectTable,
  remainingSeats,
  totalCapacity,
  remainingWheelchairSlots,
  totalWheelchairSlots,
}) {
  const [modalTab, setModalTab] = useState('add'); // 'add' | 'manage'
  const [familyName, setFamilyName] = useState('');
  const [side, setSide] = useState('bride');
  const [guestCount, setGuestCount] = useState(4);
  const [guestCountInput, setGuestCountInput] = useState('4');
  const [elderCount, setElderCount] = useState(1);
  const [elderCountInput, setElderCountInput] = useState('1');
  const [wheelchairCount, setWheelchairCount] = useState(0);
  const [wheelchairCountInput, setWheelchairCountInput] = useState('0');
  const [defaultDietary, setDefaultDietary] = useState('veg');
  const [members, setMembers] = useState(() => buildDefaultMembers(4, 1, 0, [], 'veg'));
  const [prefersWarm, setPrefersWarm] = useState(true);
  const [avoidFamilyIds, setAvoidFamilyIds] = useState([]);
  const [familyFilter, setFamilyFilter] = useState('');
  const [formError, setFormError] = useState('');

  // Prune stale avoidFamilyIds whenever the active families catalog resets (e.g., Empty Hall / New Wedding)
  useEffect(() => {
    const validIds = new Set(families.map((f) => f.family_id));
    setAvoidFamilyIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [families]);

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
    const str = String(nextVal ?? '');
    if (str === '') {
      setGuestCountInput('');
      return;
    }
    const digits = str.replace(/[^\d]/g, '');
    if (digits === '') {
      setGuestCountInput('');
      return;
    }
    const parsed = Math.max(0, Math.min(20, Number.parseInt(digits, 10) || 0));
    setGuestCountInput(String(parsed));
    if (parsed === 0) return;

    setGuestCount(parsed);
    const nextMembers = buildDefaultMembers(parsed, elderCount, wheelchairCount, members, defaultDietary);
    setMembers(nextMembers);
    const nextElders = nextMembers.filter((m) => m.is_elder).length;
    const nextWcs = nextMembers.filter((m) => m.requires_wheelchair).length;
    setElderCount(nextElders);
    setElderCountInput(String(nextElders));
    setWheelchairCount(nextWcs);
    setWheelchairCountInput(String(nextWcs));
  }

  function handleDefaultDietaryChange(nextDiet) {
    setDefaultDietary(nextDiet);
    setMembers((prev) => prev.map((m) => ({ ...m, dietary: nextDiet })));
  }

  function handleElderCountChange(nextVal) {
    const str = String(nextVal ?? '');
    if (str === '') {
      setElderCountInput('');
      return;
    }
    const digits = str.replace(/[^\d]/g, '');
    if (digits === '') {
      setElderCountInput('');
      return;
    }
    const clamped = Math.max(0, Math.min(guestCount, Number.parseInt(digits, 10) || 0));
    setElderCount(clamped);
    setElderCountInput(String(clamped));
    setMembers((prev) =>
      prev.map((m, idx) => ({ ...m, is_elder: idx < clamped }))
    );
  }

  function handleWheelchairCountChange(nextVal) {
    const str = String(nextVal ?? '');
    if (str === '') {
      setWheelchairCountInput('');
      return;
    }
    const digits = str.replace(/[^\d]/g, '');
    if (digits === '') {
      setWheelchairCountInput('');
      return;
    }
    const clamped = Math.max(0, Math.min(guestCount, Number.parseInt(digits, 10) || 0));
    setWheelchairCount(clamped);
    setWheelchairCountInput(String(clamped));
    setMembers((prev) =>
      prev.map((m, idx) => ({ ...m, requires_wheelchair: idx < clamped }))
    );
  }

  function updateMember(index, patch) {
    setMembers((prev) => {
      const next = prev.map((m, idx) => (idx === index ? { ...m, ...patch } : m));
      const nextElders = next.filter((m) => m.is_elder).length;
      const nextWcs = next.filter((m) => m.requires_wheelchair).length;
      setElderCount(nextElders);
      setElderCountInput(String(nextElders));
      setWheelchairCount(nextWcs);
      setWheelchairCountInput(String(nextWcs));
      return next;
    });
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
    if (guestCountInput === '' || Number.parseInt(guestCountInput, 10) <= 0) {
      setFormError('Guests must be at least 1.');
      return;
    }

    const formattedMembers = members.map((m, idx) => ({
      name: m.name.trim() || `${trimmed} (${m.is_elder ? `Elder ${idx + 1}` : `Member ${idx + 1}`})`,
      is_elder: Boolean(m.is_elder),
      requires_wheelchair: Boolean(m.requires_wheelchair),
      dietary: m.dietary || defaultDietary || 'veg',
    }));

    setFormError('');
    try {
      await onSubmit({
        family_name: trimmed,
        side,
        dietary: defaultDietary,
        guest_count: formattedMembers.length,
        elder_count: formattedMembers.filter((m) => m.is_elder).length,
        wheelchair_count: formattedMembers.filter((m) => m.requires_wheelchair).length,
        prefers_warm_table: prefersWarm,
        avoid_family_ids: avoidFamilyIds,
        members: formattedMembers,
      });
      setFamilyName('');
      setAvoidFamilyIds([]);
      setMembers(buildDefaultMembers(guestCount, elderCount, wheelchairCount, [], defaultDietary));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to add custom late family');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1A30]/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="late-rsvp-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-lg border border-[#E5D8C5] bg-white shadow-xl">
        <div className="flex items-center justify-between rounded-t-lg border-b-2 border-[#C8A355] bg-[#0E1A30] px-5 py-3.5 text-[#FAF3E8]">
          <div>
            <h2 id="late-rsvp-modal-title" className="text-sm font-bold">
              Custom Late-RSVP Families
            </h2>
            <p className="text-[11px] text-amber-100/80">
              Add named family members, or edit and delete added families and individuals
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded p-1 text-amber-100/80 hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex border-b border-[#EFE4D4] bg-[#FDF8F0] px-5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setModalTab('add')}
            className={`border-b-2 px-3 py-2.5 transition-colors ${
              modalTab === 'add'
                ? 'border-[#C8A355] text-[#0E1A30]'
                : 'border-transparent text-[#6B5344] hover:text-[#2A1810]'
            }`}
          >
            Add New Family
          </button>
          <button
            type="button"
            onClick={() => setModalTab('manage')}
            className={`border-b-2 px-3 py-2.5 transition-colors ${
              modalTab === 'manage'
                ? 'border-[#C8A355] text-[#0E1A30]'
                : 'border-transparent text-[#6B5344] hover:text-[#2A1810]'
            }`}
          >
            Edit / Delete Added ({customLateFamilies.length})
          </button>
        </div>

        {modalTab === 'manage' ? (
          <div className="overflow-y-auto p-5">
            <CustomRsvpManager
              families={customLateFamilies}
              loading={loading}
              onEditFamilyName={onEditFamilyName}
              onEditMemberName={onEditMemberName}
              onDeleteFamilyMembers={onDeleteFamilyMembers}
              onDeleteSingleMember={onDeleteSingleMember}
              onSelectTable={(tid) => {
                onSelectTable?.(tid);
                onClose();
              }}
              compact
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#EFE4D4] bg-[#FDF8F0] px-3 py-2 text-[11px] text-[#6B5344]">
              <span>
                Available seats:{' '}
                <strong className="text-[#2A1810]">
                  {remainingSeats} / {totalCapacity}
                </strong>
              </span>
              <span>
                Available wheelchair slots:{' '}
                <strong className="text-[#2A1810]">
                  {remainingWheelchairSlots} / {totalWheelchairSlots}
                </strong>
              </span>
            </div>

            {formError && (
              <div className="rounded-md border border-[#9F1239]/40 bg-[#FFF1F2] px-3 py-2 text-[#9F1239]">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-[#2A1810]" htmlFor="new-family-name">
                  Family Name *
                </label>
                <input
                  id="new-family-name"
                  type="text"
                  maxLength={80}
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  placeholder="e.g. Malhotra Cousins"
                  className="w-full rounded-md border border-[#B8A690] px-3 py-1.5 text-xs text-[#2A1810] focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#2A1810]" htmlFor="new-family-side">
                  Wedding Side
                </label>
                <select
                  id="new-family-side"
                  value={side}
                  onChange={(e) => setSide(e.target.value)}
                  className="w-full rounded-md border border-[#B8A690] bg-white px-2.5 py-1.5 text-xs text-[#2A1810] focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E] focus:outline-none"
                >
                  <option value="bride">Bride</option>
                  <option value="groom">Groom</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block font-semibold text-[#2A1810]" htmlFor="new-guest-count">
                  Guests
                </label>
                <input
                  id="new-guest-count"
                  type="number"
                  min={0}
                  max={20}
                  value={guestCountInput}
                  onChange={(e) => handleGuestCountChange(e.target.value)}
                  onBlur={() => {
                    if (guestCountInput.trim() === '' || Number.parseInt(guestCountInput, 10) <= 0) {
                      setGuestCountInput(String(guestCount));
                    }
                  }}
                  className="w-full rounded-md border border-[#B8A690] px-2.5 py-1.5 text-xs text-[#2A1810] focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#2A1810]" htmlFor="new-elder-count">
                  Elders
                </label>
                <input
                  id="new-elder-count"
                  type="number"
                  min={0}
                  max={guestCount}
                  value={elderCountInput}
                  onChange={(e) => handleElderCountChange(e.target.value)}
                  onBlur={() => {
                    if (elderCountInput.trim() === '') {
                      setElderCountInput('0');
                      handleElderCountChange('0');
                    }
                  }}
                  className="w-full rounded-md border border-[#B8A690] px-2.5 py-1.5 text-xs text-[#2A1810] focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#2A1810]" htmlFor="new-wc-count">
                  Wheelchairs
                </label>
                <input
                  id="new-wc-count"
                  type="number"
                  min={0}
                  max={guestCount}
                  value={wheelchairCountInput}
                  onChange={(e) => handleWheelchairCountChange(e.target.value)}
                  onBlur={() => {
                    if (wheelchairCountInput.trim() === '') {
                      setWheelchairCountInput('0');
                      handleWheelchairCountChange('0');
                    }
                  }}
                  className="w-full rounded-md border border-[#B8A690] px-2.5 py-1.5 text-xs text-[#2A1810] focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#2A1810]" htmlFor="new-default-dietary">
                  Dietary
                </label>
                <select
                  id="new-default-dietary"
                  value={defaultDietary}
                  onChange={(e) => handleDefaultDietaryChange(e.target.value)}
                  className="w-full rounded-md border border-[#B8A690] bg-white px-2.5 py-1.5 text-xs text-[#2A1810] focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E] focus:outline-none"
                >
                  {DIETARY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Individual Family Member Names */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-semibold text-[#2A1810]">
                  Individual Member Names ({members.length})
                </span>
                <span className="text-[11px] text-[#6B5344]">
                  Leave blank to auto-name from family
                </span>
              </div>

              <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-md border border-[#E5D8C5] bg-[#FCF9F3] p-2.5">
                {members.map((member, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center gap-2 rounded border border-[#EFE4D4] bg-white px-2.5 py-1.5"
                  >
                    <span className="w-5 shrink-0 text-[11px] font-semibold text-[#6B5344]">
                      {idx + 1}.
                    </span>
                    <input
                      type="text"
                      maxLength={80}
                      value={member.name}
                      onChange={(e) => updateMember(idx, { name: e.target.value })}
                      placeholder={`Member ${idx + 1} name (e.g. Dada Rajendra)`}
                      className="min-w-[140px] flex-1 rounded border border-[#E5D8C5] px-2 py-1 text-xs text-[#2A1810] focus:border-[#0F766E] focus:outline-none"
                    />
                    <select
                      aria-label={`Dietary preference for member ${idx + 1}`}
                      value={member.dietary || defaultDietary}
                      onChange={(e) => updateMember(idx, { dietary: e.target.value })}
                      className="rounded border border-[#E5D8C5] bg-white px-2 py-1 text-[11px] text-[#2A1810] focus:border-[#0F766E] focus:outline-none"
                    >
                      {DIETARY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#2A1810]">
                      <input
                        type="checkbox"
                        checked={member.is_elder}
                        onChange={(e) => updateMember(idx, { is_elder: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#0F766E]"
                      />
                      <span>Elder</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#2A1810]">
                      <input
                        type="checkbox"
                        checked={member.requires_wheelchair}
                        onChange={(e) =>
                          updateMember(idx, { requires_wheelchair: e.target.checked })
                        }
                        className="h-3.5 w-3.5 accent-[#0F766E]"
                      />
                      <span>Wheelchair</span>
                    </label>
                  </div>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#2A1810]">
              <input
                type="checkbox"
                checked={prefersWarm}
                onChange={(e) => setPrefersWarm(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#0F766E]"
              />
              <span>Prefers warm table (also avoids cold draught zones)</span>
            </label>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="font-semibold text-[#2A1810]" htmlFor="avoid-family-filter">
                  Keep Apart From Existing Families (optional)
                </label>
                {avoidFamilyIds.length > 0 && (
                  <span className="text-[11px] font-semibold text-[#0F766E]">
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
                className="mb-2 w-full rounded-md border border-[#E5D8C5] px-2.5 py-1.5 text-xs text-[#2A1810] focus:border-[#0F766E] focus:outline-none"
              />
              <div className="max-h-32 divide-y divide-[#EFE4D4] overflow-y-auto rounded-md border border-[#E5D8C5]">
                {filteredFamilies.length === 0 ? (
                  <p className="p-2.5 text-center text-[11px] text-[#6B5344]">No matching families.</p>
                ) : (
                  filteredFamilies.map((fam) => {
                    const checked = avoidFamilyIds.includes(fam.family_id);
                    return (
                      <label
                        key={fam.family_id}
                        className="flex cursor-pointer items-center justify-between px-3 py-1.5 hover:bg-[#FDF8F0]"
                      >
                        <span className="flex items-center gap-2 text-[11px] text-[#2A1810]">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAvoidFamily(fam.family_id)}
                            className="h-3.5 w-3.5 accent-[#0F766E]"
                          />
                          <span>{fam.family_name}</span>
                        </span>
                        <span className="text-[10px] text-[#6B5344]">{fam.family_id}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#EFE4D4] pt-3">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="rounded-md border border-[#E5D8C5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#2A1810] hover:bg-[#FDF8F0]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="rounded-sm bg-[#C8A355] px-4 py-1.5 text-xs font-bold text-[#0E1A30] hover:bg-[#D5B46C] disabled:opacity-60"
              >
                {loading ? 'Re-solving...' : 'Seat Late Family'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
