import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Minus, Pencil, Plus, Trash2, X } from 'lucide-react';

export default function CustomRsvpManager({
  families,
  guestToTable,
  loading,
  onEditFamilyName,
  onEditMemberName,
  onDeleteFamilyMembers,
  onDeleteSingleMember,
  onSelectTable,
  compact = false,
}) {
  const [editingFamilyId, setEditingFamilyId] = useState(null);
  const [draftFamilyName, setDraftFamilyName] = useState('');

  const [editingMemberId, setEditingMemberId] = useState(null);
  const [draftMemberName, setDraftMemberName] = useState('');

  const [deletingFamilyId, setDeletingFamilyId] = useState(null);
  const [partialDeleteEnabled, setPartialDeleteEnabled] = useState(true);
  const [deleteCount, setDeleteCount] = useState(1);

  const [collapsedFamilies, setCollapsedFamilies] = useState({});

  if (!families || families.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-[#E5D8C5] bg-[#FCF9F3] px-4 py-5 text-center text-xs text-[#6B5344]">
        No custom RSVP families added yet. Add a family first to edit or delete families and members.
      </p>
    );
  }

  function startEditFamily(fam) {
    setDeletingFamilyId(null);
    setEditingMemberId(null);
    setEditingFamilyId(fam.familyId);
    setDraftFamilyName(fam.familyName);
  }

  function startEditMember(member) {
    setDeletingFamilyId(null);
    setEditingFamilyId(null);
    setEditingMemberId(member.guest_id);
    setDraftMemberName(member.name);
  }

  function startDeleteFamily(fam) {
    setEditingFamilyId(null);
    setEditingMemberId(null);
    setDeletingFamilyId(fam.familyId);
    setPartialDeleteEnabled(fam.members.length > 1);
    setDeleteCount(1);
  }

  async function handleSaveFamilyEdit(fam) {
    const trimmed = draftFamilyName.trim();
    if (!trimmed || trimmed === fam.familyName) {
      setEditingFamilyId(null);
      return;
    }
    await onEditFamilyName(fam.familyId, trimmed);
    setEditingFamilyId(null);
  }

  async function handleSaveMemberEdit(member) {
    const trimmed = draftMemberName.trim();
    if (!trimmed || trimmed === member.name) {
      setEditingMemberId(null);
      return;
    }
    await onEditMemberName?.(member.guest_id, trimmed);
    setEditingMemberId(null);
  }

  async function handleConfirmDeleteFamily(fam) {
    const countToRemove = partialDeleteEnabled
      ? Math.max(1, Math.min(fam.members.length, deleteCount))
      : fam.members.length;
    await onDeleteFamilyMembers(fam.familyId, countToRemove);
    setDeletingFamilyId(null);
  }

  function toggleMembersExpanded(familyId) {
    setCollapsedFamilies((prev) => ({ ...prev, [familyId]: !prev[familyId] }));
  }

  return (
    <div className={compact ? 'space-y-2.5' : 'rounded-lg border border-[#E5D8C5] bg-white p-4'}>
      {!compact && (
        <div className="mb-3 flex items-center justify-between border-b border-[#EFE4D4] pb-2.5">
          <div>
            <h2 className="text-sm font-bold text-[#2A1810]">
              Custom RSVP Families &amp; Members ({families.length})
            </h2>
            <p className="text-xs text-[#6B5344]">
              Edit or delete any added family or individual family member
            </p>
          </div>
        </div>
      )}

      <div className="divide-y divide-[#EFE4D4] rounded-md border border-[#E5D8C5] bg-white">
        {families.map((fam) => {
          const isEditingFam = editingFamilyId === fam.familyId;
          const isDeletingFam = deletingFamilyId === fam.familyId;
          const membersExpanded = !collapsedFamilies[fam.familyId];
          const total = fam.members.length;
          const clampedCount = partialDeleteEnabled
            ? Math.max(1, Math.min(total, deleteCount))
            : total;
          const guestsToRemove = fam.members.slice(total - clampedCount);

          return (
            <div key={fam.familyId} className="p-3 text-xs">
              {/* Family Header Row: Left = Family Name, Right = Edit Family + Delete Family */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleMembersExpanded(fam.familyId)}
                      className="inline-flex items-center gap-1 font-bold text-[#2A1810] hover:text-[#0F766E]"
                    >
                      {membersExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5 text-[#6B5344]" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-[#6B5344]" />
                      )}
                      <span>{fam.familyName}</span>
                    </button>
                    <span className="rounded bg-[#FAF6EE] px-1.5 py-0.5 text-[10px] font-medium text-[#6B5344] capitalize">
                      {fam.side}
                    </span>
                    <span className="text-[11px] text-[#6B5344]">
                      {total} {total === 1 ? 'member' : 'members'}
                    </span>
                  </div>
                  {fam.tableIds.length > 0 && (
                    <p className="mt-0.5 pl-4 text-[11px] text-[#6B5344]">
                      Seated at{' '}
                      {fam.tableIds.map((tid, idx) => (
                        <span key={tid}>
                          {idx > 0 && ', '}
                          <button
                            type="button"
                            onClick={() => onSelectTable?.(tid)}
                            className="font-semibold text-[#0F766E] hover:underline"
                          >
                            {tid}
                          </button>
                        </span>
                      ))}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => (isEditingFam ? setEditingFamilyId(null) : startEditFamily(fam))}
                    disabled={loading}
                    className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                      isEditingFam
                        ? 'border-[#0F766E] bg-[#F0FDF9] text-[#0F766E]'
                        : 'border-[#E5D8C5] bg-white text-[#2A1810] hover:bg-[#FDF8F0]'
                    }`}
                  >
                    <Pencil className="h-3 w-3" />
                    Edit Family
                  </button>

                  <button
                    type="button"
                    onClick={() => (isDeletingFam ? setDeletingFamilyId(null) : startDeleteFamily(fam))}
                    disabled={loading}
                    className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                      isDeletingFam
                        ? 'border-[#9F1239] bg-[#FFF1F2] text-[#9F1239]'
                        : 'border-[#E5D8C5] bg-white text-[#9F1239] hover:bg-[#FFF1F2]'
                    }`}
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete Family
                  </button>
                </div>
              </div>

              {/* Inline Edit Family Name: Left = Current Name, Right = Input to Edit */}
              {isEditingFam && (
                <div className="mt-2.5 grid grid-cols-1 items-center gap-2.5 rounded-md border border-[#E5D8C5] bg-[#FDF8F0] p-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B5344]">
                      Current Family Name
                    </p>
                    <p className="truncate font-semibold text-[#2A1810]">{fam.familyName}</p>
                  </div>

                  <div className="flex items-center gap-2 sm:col-span-7">
                    <input
                      type="text"
                      maxLength={80}
                      value={draftFamilyName}
                      onChange={(e) => setDraftFamilyName(e.target.value)}
                      aria-label={`Edit family name for ${fam.familyName}`}
                      placeholder="Enter new family name"
                      className="min-w-0 flex-1 rounded-md border border-[#B8A690] bg-white px-2.5 py-1.5 text-xs text-[#2A1810] focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveFamilyEdit(fam)}
                      disabled={loading || !draftFamilyName.trim()}
                      className="inline-flex items-center gap-1 rounded-sm bg-[#C8A355] px-3 py-1.5 text-[11px] font-bold text-[#0E1A30] hover:bg-[#D5B46C] disabled:opacity-50"
                    >
                      <Check className="h-3 w-3" />
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingFamilyId(null)}
                      disabled={loading}
                      className="inline-flex items-center rounded-md border border-[#E5D8C5] bg-white p-1.5 text-[#6B5344] hover:bg-[#FAF6EE]"
                      aria-label="Cancel edit family"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}

              {/* Inline Delete Family Panel with Toggle for Number of People */}
              {isDeletingFam && (
                <div className="mt-2.5 space-y-2.5 rounded-md border border-[#9F1239]/30 bg-[#FFF1F2] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#2A1810]">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={partialDeleteEnabled}
                        onClick={() => setPartialDeleteEnabled((prev) => !prev)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                          partialDeleteEnabled ? 'bg-[#0F766E]' : 'bg-[#B8A690]'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                            partialDeleteEnabled ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                      <span>Select number of people to delete</span>
                    </label>

                    <span className="text-[11px] text-[#6B5344]">
                      {partialDeleteEnabled
                        ? `Removing ${clampedCount} of ${total}`
                        : `Deleting entire family (${total})`}
                    </span>
                  </div>

                  {partialDeleteEnabled && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#E5D8C5] bg-white px-3 py-2">
                      <span className="text-[11px] font-medium text-[#2A1810]">
                        Number of people to delete:
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDeleteCount((c) => Math.max(1, c - 1))}
                          disabled={loading || clampedCount <= 1}
                          className="rounded border border-[#E5D8C5] bg-[#FDF8F0] p-1 text-[#2A1810] hover:bg-[#EFE4D4] disabled:opacity-40"
                          aria-label="Decrease count"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={total}
                          value={clampedCount}
                          onChange={(e) => {
                            const parsed = Number.parseInt(e.target.value || '1', 10) || 1;
                            setDeleteCount(Math.max(1, Math.min(total, parsed)));
                          }}
                          className="w-12 rounded border border-[#B8A690] py-0.5 text-center text-xs font-bold text-[#2A1810]"
                        />
                        <button
                          type="button"
                          onClick={() => setDeleteCount((c) => Math.min(total, c + 1))}
                          disabled={loading || clampedCount >= total}
                          className="rounded border border-[#E5D8C5] bg-[#FDF8F0] p-1 text-[#2A1810] hover:bg-[#EFE4D4] disabled:opacity-40"
                          aria-label="Increase count"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-[#6B5344]">
                    Removing:{' '}
                    <span className="font-medium text-[#2A1810]">
                      {guestsToRemove.map((g) => g.name).join(', ')}
                    </span>
                  </p>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDeletingFamilyId(null)}
                      disabled={loading}
                      className="rounded-md border border-[#E5D8C5] bg-white px-3 py-1 text-[11px] font-medium text-[#2A1810] hover:bg-[#FDF8F0]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmDeleteFamily(fam)}
                      disabled={loading}
                      className="inline-flex items-center gap-1 rounded-md bg-[#9F1239] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#881337] disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      {loading
                        ? 'Updating...'
                        : clampedCount === total
                          ? `Delete Entire Family (${total})`
                          : `Delete ${clampedCount} ${clampedCount === 1 ? 'Person' : 'People'}`}
                    </button>
                  </div>
                </div>
              )}

              {/* Individual Members List with Edit & Delete per Member */}
              {membersExpanded && (
                <div className="mt-2.5 divide-y divide-[#EFE4D4] rounded-md border border-[#EFE4D4] bg-[#FCF9F3]">
                  {fam.members.map((member, idx) => {
                    const isEditingMember = editingMemberId === member.guest_id;
                    const memberTable = guestToTable?.get(member.guest_id);
                    const badges = [];
                    if (member.age_group === 'elder') badges.push('Elder');
                    if (member.requires_wheelchair) badges.push('Wheelchair');
                    if (member.dietary) badges.push(member.dietary.replace('_', '-').toUpperCase());

                    return (
                      <div key={member.guest_id} className="px-3 py-2 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-semibold text-[#2A1810]">
                              {idx + 1}. {member.name}
                            </span>
                            {memberTable && (
                              <button
                                type="button"
                                onClick={() => onSelectTable?.(memberTable)}
                                className="ml-2 font-semibold text-[#0F766E] hover:underline"
                              >
                                {memberTable}
                              </button>
                            )}
                            {badges.length > 0 && (
                              <span className="ml-2 text-[#6B5344]">({badges.join(', ')})</span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                isEditingMember ? setEditingMemberId(null) : startEditMember(member)
                              }
                              disabled={loading}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50 ${
                                isEditingMember
                                  ? 'border-[#0F766E] bg-[#F0FDF9] text-[#0F766E]'
                                  : 'border-[#E5D8C5] bg-white text-[#2A1810] hover:bg-[#FDF8F0]'
                              }`}
                            >
                              <Pencil className="h-2.5 w-2.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteSingleMember?.(fam.familyId, member.guest_id)}
                              disabled={loading}
                              className="inline-flex items-center gap-1 rounded border border-[#E5D8C5] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#9F1239] hover:bg-[#FFF1F2] disabled:opacity-50"
                            >
                              <Trash2 className="h-2.5 w-2.5" />
                              Delete
                            </button>
                          </div>
                        </div>

                        {isEditingMember && (
                          <div className="mt-2 grid grid-cols-1 items-center gap-2 rounded border border-[#E5D8C5] bg-white p-2 sm:grid-cols-12">
                            <div className="sm:col-span-5">
                              <span className="block text-[10px] font-semibold uppercase text-[#6B5344]">
                                Current Member Name
                              </span>
                              <span className="truncate font-semibold text-[#2A1810]">
                                {member.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 sm:col-span-7">
                              <input
                                type="text"
                                maxLength={80}
                                value={draftMemberName}
                                onChange={(e) => setDraftMemberName(e.target.value)}
                                aria-label={`Edit member name for ${member.name}`}
                                placeholder="Enter member name"
                                className="min-w-0 flex-1 rounded border border-[#B8A690] px-2 py-1 text-xs text-[#2A1810] focus:border-[#0F766E] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveMemberEdit(member)}
                                disabled={loading || !draftMemberName.trim()}
                                className="inline-flex items-center gap-1 rounded-sm bg-[#C8A355] px-2.5 py-1 text-[10px] font-bold text-[#0E1A30] hover:bg-[#D5B46C] disabled:opacity-50"
                              >
                                <Check className="h-3 w-3" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingMemberId(null)}
                                disabled={loading}
                                className="rounded border border-[#E5D8C5] bg-white p-1 text-[#6B5344] hover:bg-[#FAF6EE]"
                                aria-label="Cancel edit member"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
