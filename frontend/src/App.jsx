import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import demoDataset from '../../demo_400.json';
import { isLiveBackendConfigured, simulateLateRsvp, solveSeating } from './api';
import Floorplan2D from './components/Floorplan2D';
import LateRsvpModal from './components/LateRsvpModal';
import RulesView from './components/RulesView';
import TableDirectory from './components/TableDirectory';
import TableInspector from './components/TableInspector';

export default function App() {
  const [solution, setSolution] = useState(null);
  const [addedGuests, setAddedGuests] = useState([]);
  const [extraApartPairs, setExtraApartPairs] = useState([]);
  const [presetApplied, setPresetApplied] = useState(false);
  const [lastRsvpInfo, setLastRsvpInfo] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState('tables'); // 'tables' | 'map' | 'rules'
  const [selectedTableId, setSelectedTableId] = useState('T01');
  const [filterTier, setFilterTier] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    handleInitialSolve();
  }, []);

  const guestMap = useMemo(() => {
    const map = new Map();
    for (const g of demoDataset.guests) map.set(g.guest_id, g);
    for (const g of demoDataset.simulated_late_rsvp?.guests || []) map.set(g.guest_id, g);
    for (const g of addedGuests) map.set(g.guest_id, g);
    return map;
  }, [addedGuests]);

  const tableMap = useMemo(
    () => new Map(demoDataset.tables.map((t) => [t.table_id, t])),
    []
  );

  // Keep dataset synced with previously added custom families so chained late RSVPs stay consistent
  const activeDataset = useMemo(() => {
    const presetIds = new Set((demoDataset.simulated_late_rsvp?.guests || []).map((g) => g.guest_id));
    const customOnly = addedGuests.filter((g) => !presetIds.has(g.guest_id));
    if (customOnly.length === 0 && extraApartPairs.length === 0) {
      return demoDataset;
    }

    const customGroupsMap = new Map();
    for (const g of customOnly) {
      if (!customGroupsMap.has(g.family_id)) {
        customGroupsMap.set(g.family_id, {
          group_id: `KTG_${g.family_id}`,
          label: `${g.family_name} (Late RSVP)`,
          guest_ids: [],
          priority: 'hard',
        });
      }
      customGroupsMap.get(g.family_id).guest_ids.push(g.guest_id);
    }

    return {
      ...demoDataset,
      guests: [...demoDataset.guests, ...customOnly],
      constraints: {
        ...demoDataset.constraints,
        keep_together_groups: [
          ...demoDataset.constraints.keep_together_groups,
          ...customGroupsMap.values(),
        ],
        keep_apart_pairs: [
          ...demoDataset.constraints.keep_apart_pairs,
          ...extraApartPairs,
        ],
      },
    };
  }, [addedGuests, extraApartPairs]);

  const existingFamilies = useMemo(() => {
    const famMap = new Map();
    for (const g of activeDataset.guests) {
      if (!famMap.has(g.family_id)) {
        famMap.set(g.family_id, { family_id: g.family_id, family_name: g.family_name });
      }
    }
    return [...famMap.values()];
  }, [activeDataset]);

  const allKeepApartPairs = useMemo(
    () => [...demoDataset.constraints.keep_apart_pairs, ...extraApartPairs],
    [extraApartPairs]
  );

  const guestToTable = useMemo(() => {
    const map = new Map();
    if (!solution?.assignments) return map;
    for (const [tid, gids] of Object.entries(solution.assignments)) {
      for (const gid of gids) map.set(gid, tid);
    }
    return map;
  }, [solution]);

  const movedGuestLookup = useMemo(() => {
    const map = new Map();
    for (const item of solution?.metrics?.moved_guests || []) {
      map.set(item.guest_id, item);
    }
    return map;
  }, [solution]);

  const changedTableIds = useMemo(() => {
    const set = new Set();
    for (const item of solution?.metrics?.moved_guests || []) {
      set.add(item.from_table);
      set.add(item.to_table);
    }
    return set;
  }, [solution]);

  const lateRsvpTableIds = useMemo(() => {
    const set = new Set();
    if (!solution?.assignments) return set;
    for (const [tid, gids] of Object.entries(solution.assignments)) {
      for (const gid of gids) {
        if (guestMap.get(gid)?.rsvp_status === 'late_rsvp') {
          set.add(tid);
        }
      }
    }
    return set;
  }, [solution, guestMap]);

  const highlightedTableIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !solution?.assignments) return null;

    const matchingTables = new Set();
    for (const table of demoDataset.tables) {
      if (
        table.table_id.toLowerCase().includes(q) ||
        table.label.toLowerCase().includes(q) ||
        table.zone.toLowerCase().includes(q)
      ) {
        matchingTables.add(table.table_id);
      }
      const gids = solution.assignments[table.table_id] || [];
      for (const gid of gids) {
        const g = guestMap.get(gid);
        if (!g) continue;
        if (
          g.name.toLowerCase().includes(q) ||
          g.guest_id.toLowerCase().includes(q) ||
          g.family_name.toLowerCase().includes(q) ||
          (q === 'wheelchair' && g.requires_wheelchair)
        ) {
          matchingTables.add(table.table_id);
        }
      }
    }
    return matchingTables;
  }, [searchQuery, solution, guestMap]);

  async function handleInitialSolve() {
    setLoading(true);
    setError('');
    try {
      const res = await solveSeating(demoDataset);
      setSolution(res);
      setAddedGuests([]);
      setExtraApartPairs([]);
      setPresetApplied(false);
      setLastRsvpInfo(null);
      if (filterTier === 'changed') setFilterTier('all');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to solve seating');
    } finally {
      setLoading(false);
    }
  }

  function applyLateRsvpResult(res, customFamily = null) {
    const newGuests = res.added_guests?.length
      ? res.added_guests
      : customFamily
        ? []
        : demoDataset.simulated_late_rsvp?.guests || [];

    if (newGuests.length > 0) {
      setAddedGuests((prev) => {
        const merged = new Map(prev.map((g) => [g.guest_id, g]));
        for (const g of newGuests) merged.set(g.guest_id, g);
        return [...merged.values()];
      });
    }

    if (customFamily?.avoid_family_ids?.length && newGuests.length > 0) {
      const avoidSet = new Set(customFamily.avoid_family_ids);
      const avoidedGuests = activeDataset.guests.filter((g) => avoidSet.has(g.family_id));
      let idx = allKeepApartPairs.length + 1;
      const newPairs = [];
      for (const ng of newGuests) {
        for (const ag of avoidedGuests) {
          newPairs.push({
            rule_id: `KAP_LATE_${String(idx).padStart(3, '0')}`,
            guest_a: ng.guest_id,
            guest_b: ag.guest_id,
            reason: `Late RSVP conflict: keep ${customFamily.family_name} apart from ${ag.family_name}.`,
            priority: 'hard',
          });
          idx += 1;
        }
      }
      if (newPairs.length > 0) {
        setExtraApartPairs((prev) => [...prev, ...newPairs]);
      }
    }

    setSolution(res);

    const targetIds = new Set(newGuests.map((g) => g.guest_id));
    const hostedTables = Object.entries(res.assignments || {})
      .filter(([, gids]) => gids.some((id) => targetIds.has(id)))
      .map(([tid]) => tid);

    if (hostedTables.length > 0) {
      setSelectedTableId(hostedTables[0]);
    }

    const familyLabel =
      customFamily?.family_name ||
      newGuests[0]?.family_name ||
      'Chawla Family (Last-Minute RSVP)';

    setLastRsvpInfo({
      familyName: familyLabel,
      count: newGuests.length,
      tables: hostedTables,
      churnSummary: res.churn_summary || null,
    });
  }

  async function handleSimulatePresetLateRsvp() {
    if (!solution?.assignments || presetApplied) return;
    setLoading(true);
    setError('');
    try {
      const res = await simulateLateRsvp(activeDataset, solution.assignments, null);
      applyLateRsvpResult(res, null);
      setPresetApplied(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to simulate late RSVP');
    } finally {
      setLoading(false);
    }
  }

  async function handleCustomLateRsvpSubmit(newFamily) {
    if (!solution?.assignments) return;
    setLoading(true);
    setError('');
    try {
      const res = await simulateLateRsvp(activeDataset, solution.assignments, newFamily);
      applyLateRsvpResult(res, newFamily);
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add custom late family');
      setModalOpen(false);
    } finally {
      setLoading(false);
    }
  }

  const totalSeats = useMemo(
    () => demoDataset.tables.reduce((sum, t) => sum + t.capacity, 0),
    []
  );
  const totalWheelchairSlots = useMemo(
    () =>
      demoDataset.tables
        .filter((t) => t.wheelchair_accessible)
        .reduce((sum, t) => sum + (t.max_wheelchairs || 0), 0),
    []
  );

  const seatedCount = useMemo(
    () => Object.values(solution?.assignments || {}).reduce((sum, gids) => sum + gids.length, 0),
    [solution]
  );
  const usedWheelchairSlots = useMemo(() => {
    let count = 0;
    for (const gids of Object.values(solution?.assignments || {})) {
      for (const gid of gids) {
        if (guestMap.get(gid)?.requires_wheelchair) count += 1;
      }
    }
    return count;
  }, [solution, guestMap]);

  const hasLateChanges = addedGuests.length > 0 || presetApplied;
  const selectedTable = tableMap.get(selectedTableId) || demoDataset.tables[0];
  const seatedAtSelected = solution?.assignments?.[selectedTable.table_id] || [];
  const metrics = solution?.metrics;

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#0F1111]">
      {/* Amazon-style Top Bar */}
      <header className="bg-[#232F3E] text-white">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div>
            <h1 className="text-base font-bold tracking-tight sm:text-lg">
              Shaadi Seating Planner
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {hasLateChanges && (
              <button
                type="button"
                onClick={handleInitialSolve}
                disabled={loading}
                className="rounded-md border border-slate-500 bg-transparent px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-50"
              >
                Reset to 400 guests
              </button>
            )}

            <button
              type="button"
              onClick={() => setModalOpen(true)}
              disabled={loading || !solution?.assignments}
              className="inline-flex items-center gap-1 rounded-md border border-slate-400 bg-[#37475A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#485769] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Custom Family
            </button>

            <button
              type="button"
              onClick={handleSimulatePresetLateRsvp}
              disabled={loading || presetApplied}
              className="rounded-md bg-[#FF9900] px-4 py-1.5 text-xs font-bold text-[#0F1111] hover:bg-[#F3A847] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {presetApplied ? 'Chawla family seated' : 'Simulate Late RSVP (+6 Chawla)'}
            </button>
          </div>
        </div>

        {/* Clean Secondary Navigation Strip */}
        <div className="border-t border-white/10 bg-[#37475A]">
          <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
            <nav className="flex items-center gap-1 text-xs font-medium">
              {[
                { id: 'tables', label: 'Seating Plan' },
                { id: 'map', label: 'Floorplan Map' },
                { id: 'rules', label: 'Rules & Conflicts' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`border-b-2 px-3 py-2.5 transition-colors ${activeTab === tab.id
                    ? 'border-[#FF9900] text-white'
                    : 'border-transparent text-slate-300 hover:text-white'
                    }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            <span className="py-2 text-[11px] text-slate-300">
              {isLiveBackendConfigured() ? 'Connected to AWS API' : 'Local solver mode'}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] space-y-4 px-4 py-5 sm:px-6">
        {/* Single-Line Clean Summary Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D5D9D9] bg-white px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span>
              Seated:{' '}
              <strong className="text-[#0F1111]">
                {metrics?.total_guests_seated ?? 0} of {totalSeats}
              </strong>{' '}
              ({demoDataset.tables.length} tables)
            </span>
            <span>
              Warm preferences met:{' '}
              <strong className="text-[#0F1111]">{metrics?.warm_preferences_satisfied ?? 0}</strong>
            </span>
            <span>
              Rule conflicts:{' '}
              <strong className={(metrics?.hard_violations ?? 0) === 0 ? 'text-[#067D62]' : 'text-[#B12704]'}>
                {metrics?.hard_violations ?? 0}
              </strong>
            </span>
            {hasLateChanges && (
              <span>
                Guests moved:{' '}
                <strong className="text-[#007185]">{metrics?.guests_moved_from_previous ?? 0}</strong>
              </span>
            )}
          </div>

          {activeTab !== 'rules' && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#565959]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search guest, family, or T01"
                className="w-full rounded-md border border-[#888C8C] bg-white py-1.5 pr-3 pl-8 text-xs text-[#0F1111] placeholder:text-[#565959] focus:border-[#007185] focus:ring-1 focus:ring-[#007185] focus:outline-none"
              />
            </div>
          )}
        </section>

        {error && (
          <div className="rounded-lg border border-[#B12704]/40 bg-[#FDF3F2] px-4 py-3 text-xs text-[#B12704]">
            {error}
          </div>
        )}

        {/* Late RSVP Plain-English Change Notice */}
        {lastRsvpInfo && (
          <section className="rounded-lg border border-[#C45500]/40 bg-[#FFF8F3] px-4 py-3 text-xs text-[#0F1111]">
            <p>
              <strong>Late RSVP updated:</strong> Seated {lastRsvpInfo.count} guest
              {lastRsvpInfo.count === 1 ? '' : 's'} from{' '}
              <strong>{lastRsvpInfo.familyName}</strong> at{' '}
              {lastRsvpInfo.tables.map((tid, i) => (
                <span key={tid}>
                  {i > 0 && ', '}
                  <button
                    type="button"
                    onClick={() => setSelectedTableId(tid)}
                    className="font-semibold text-[#007185] hover:underline"
                  >
                    {tid}
                  </button>
                </span>
              ))}
              .{' '}
              {lastRsvpInfo.churnSummary && (
                <>
                  Kept <strong>{lastRsvpInfo.churnSummary.existing_guests_unchanged}</strong> existing
                  guests unchanged; moved{' '}
                </>
              )}
              {!lastRsvpInfo.churnSummary && 'Moved '}
              <strong>{metrics?.guests_moved_from_previous ?? 0}</strong> existing guest
              {(metrics?.guests_moved_from_previous ?? 0) === 1 ? '' : 's'}
              {(metrics?.moved_guests || []).length > 0 && (
                <>
                  {' '}
                  (
                  {(metrics?.moved_guests || [])
                    .map((m) => `${m.name}: ${m.from_table} → ${m.to_table}`)
                    .join(', ')}
                  )
                </>
              )}
              .
            </p>
          </section>
        )}

        {/* Zone Filter Bar (only on Seating Plan & Map) */}
        {activeTab !== 'rules' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {[
              { id: 'all', label: 'All tables (45)' },
              { id: 'warm', label: 'Warm (18)' },
              { id: 'moderate', label: 'Moderate (17)' },
              { id: 'draughty', label: 'Breeze (10)' },
              { id: 'wheelchair', label: 'Wheelchair accessible (14)' },
              ...(hasLateChanges ? [{ id: 'changed', label: 'Changed by late RSVP' }] : []),
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilterTier(chip.id)}
                className={`rounded-md border px-3 py-1.5 font-medium transition-colors ${filterTier === chip.id
                  ? 'border-[#007185] bg-[#EDFDFF] text-[#007185]'
                  : 'border-[#D5D9D9] bg-white text-[#0F1111] hover:bg-[#F7FAFA]'
                  }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        {/* Active View */}
        {activeTab === 'rules' ? (
          <RulesView
            metrics={metrics}
            keepApartPairs={allKeepApartPairs}
            guestMap={guestMap}
            guestToTable={guestToTable}
            onJumpToTable={(tid) => {
              setSelectedTableId(tid);
              setActiveTab('tables');
            }}
          />
        ) : (
          <section className="grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8">
              {activeTab === 'tables' ? (
                <TableDirectory
                  tables={demoDataset.tables}
                  assignments={solution?.assignments || {}}
                  guestMap={guestMap}
                  selectedTableId={selectedTable.table_id}
                  onSelectTable={setSelectedTableId}
                  highlightedTableIds={highlightedTableIds}
                  changedTableIds={changedTableIds}
                  lateRsvpTableIds={lateRsvpTableIds}
                  movedGuestLookup={movedGuestLookup}
                  filterTier={filterTier}
                />
              ) : (
                <Floorplan2D
                  tables={demoDataset.tables}
                  assignments={solution?.assignments || {}}
                  selectedTableId={selectedTable.table_id}
                  onSelectTable={setSelectedTableId}
                  highlightedTableIds={highlightedTableIds}
                  changedTableIds={changedTableIds}
                  lateRsvpTableIds={lateRsvpTableIds}
                  filterTier={filterTier}
                />
              )}
            </div>

            <div className="lg:col-span-4">
              <TableInspector
                table={selectedTable}
                seatedGuestIds={seatedAtSelected}
                guestMap={guestMap}
                guestToTable={guestToTable}
                keepApartPairs={allKeepApartPairs}
                movedGuestLookup={movedGuestLookup}
                onSelectTable={setSelectedTableId}
              />
            </div>
          </section>
        )}
      </main>

      <LateRsvpModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={handleCustomLateRsvpSubmit}
        loading={loading}
        families={existingFamilies}
        remainingSeats={Math.max(0, totalSeats - seatedCount)}
        totalCapacity={totalSeats}
        remainingWheelchairSlots={Math.max(0, totalWheelchairSlots - usedWheelchairSlots)}
        totalWheelchairSlots={totalWheelchairSlots}
      />
    </div>
  );
}
