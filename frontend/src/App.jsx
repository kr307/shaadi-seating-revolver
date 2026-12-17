import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Flame,
  LayoutGrid,
  Map as MapIcon,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import demoDataset from '../../demo_400.json';
import { isLiveBackendConfigured, simulateLateRsvp, solveSeating } from './api';
import BookMyShowFloor from './components/BookMyShowFloor';
import Floorplan2D from './components/Floorplan2D';
import TableInspector from './components/TableInspector';

export default function App() {
  const [solution, setSolution] = useState(null);
  const [lateApplied, setLateApplied] = useState(false);
  const [viewMode, setViewMode] = useState('grid');
  const [selectedTableId, setSelectedTableId] = useState('T01');
  const [selectedKeepApartId, setSelectedKeepApartId] = useState('KAP_001');
  const [filterTier, setFilterTier] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    handleInitialSolve();
  }, []);

  const allGuests = useMemo(() => {
    const base = demoDataset.guests;
    if (lateApplied && demoDataset.simulated_late_rsvp?.guests) {
      return [...base, ...demoDataset.simulated_late_rsvp.guests];
    }
    return base;
  }, [lateApplied]);

  const guestMap = useMemo(() => {
    const map = new Map();
    for (const g of demoDataset.guests) map.set(g.guest_id, g);
    for (const g of demoDataset.simulated_late_rsvp?.guests || []) map.set(g.guest_id, g);
    return map;
  }, []);

  const tableMap = useMemo(
    () => new Map(demoDataset.tables.map((t) => [t.table_id, t])),
    []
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
    if (!lateApplied) return set;
    for (const g of demoDataset.simulated_late_rsvp?.guests || []) {
      const tid = guestToTable.get(g.guest_id);
      if (tid) set.add(tid);
    }
    return set;
  }, [lateApplied, guestToTable]);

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

  const activeKeepApartLine = useMemo(() => {
    if (!selectedKeepApartId) return null;
    const pair = demoDataset.constraints.keep_apart_pairs.find((p) => p.rule_id === selectedKeepApartId);
    if (!pair) return null;
    const ta = tableMap.get(guestToTable.get(pair.guest_a));
    const tb = tableMap.get(guestToTable.get(pair.guest_b));
    if (!ta || !tb || ta.table_id === tb.table_id) return null;
    return { from: ta, to: tb, pair };
  }, [selectedKeepApartId, guestToTable, tableMap]);

  async function handleInitialSolve() {
    setLoading(true);
    setError('');
    try {
      const res = await solveSeating(demoDataset);
      setSolution(res);
      setLateApplied(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to solve seating');
    } finally {
      setLoading(false);
    }
  }

  async function handleSimulateLateRsvp() {
    if (!solution?.assignments) return;
    setLoading(true);
    setError('');
    try {
      const res = await simulateLateRsvp(demoDataset, solution.assignments);
      setSolution(res);
      setLateApplied(true);
      const lateTid = Object.entries(res.assignments).find(([, gids]) => gids.includes('G401'))?.[0];
      if (lateTid) setSelectedTableId(lateTid);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to simulate late RSVP');
    } finally {
      setLoading(false);
    }
  }

  const totalSeats = useMemo(
    () => demoDataset.tables.reduce((sum, t) => sum + t.capacity, 0),
    []
  );
  const warmSeats = useMemo(
    () => demoDataset.tables.filter((t) => t.warmth_tier === 'warm').reduce((sum, t) => sum + t.capacity, 0),
    []
  );
  const warmPreferringCount = useMemo(
    () => allGuests.filter((g) => g.prefers_warm_table).length,
    [allGuests]
  );

  const selectedTable = tableMap.get(selectedTableId) || demoDataset.tables[0];
  const seatedAtSelected = solution?.assignments?.[selectedTable.table_id] || [];
  const hardViolations = solution?.metrics?.hard_violations ?? 0;

  return (
    <div className="min-h-screen bg-[#F5F6FA] text-slate-900">
      {/* Crisp White Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F84464] text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                Shaadi Seating Revolver
              </h1>
              <p className="text-xs text-slate-500">
                {demoDataset.event.title} · {demoDataset.event.venue_name}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 sm:inline-flex">
              <span className="h-2 w-2 rounded-full bg-[#1EA83C]" />
              {isLiveBackendConfigured() ? 'AWS Live' : 'Local Solver'}
            </span>

            <button
              type="button"
              onClick={handleInitialSolve}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {lateApplied ? 'Reset (400)' : 'Re-Solve'}
            </button>

            <button
              type="button"
              onClick={handleSimulateLateRsvp}
              disabled={loading || lateApplied}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F84464] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#e13756] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {lateApplied ? 'Chawla Family Seated ✓' : '+ Add Late RSVP (Chawla)'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] space-y-5 px-6 py-6">
        {/* Clean 4 Stat Cards */}
        <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={<Users className="h-5 w-5 text-slate-600" />}
            label="Guests Seated"
            value={`${solution?.metrics?.total_guests_seated ?? 0} / ${totalSeats}`}
            sub={`${demoDataset.tables.length} tables · ${totalSeats - (solution?.metrics?.total_guests_seated ?? 0)} open seats`}
          />
          <StatCard
            icon={<ShieldCheck className="h-5 w-5 text-[#1EA83C]" />}
            label="Safety & Family Rules"
            value={hardViolations === 0 ? 'All Clear ✓' : `${hardViolations} Issues`}
            sub="Elders safe from cold · Wheelchairs & rivals sorted"
            accent={hardViolations === 0 ? 'emerald' : 'rose'}
          />
          <StatCard
            icon={<Flame className="h-5 w-5 text-amber-500" />}
            label="Warm Requests Filled"
            value={`${solution?.metrics?.warm_preferences_satisfied ?? 0} / ${warmPreferringCount}`}
            sub={`${warmSeats} warm seats total (high demand)`}
          />
          <StatCard
            icon={<ArrowRightLeft className="h-5 w-5 text-violet-600" />}
            label="Guests Moved (Churn)"
            value={`${solution?.metrics?.guests_moved_from_previous ?? 0}`}
            sub={
              lateApplied
                ? 'Only 1 family shifted to fit Chawla family'
                : 'Minimal shift when someone RSVPs late'
            }
            accent={lateApplied ? 'violet' : undefined}
          />
        </section>

        {error && (
          <div className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* Late RSVP Banner */}
        {lateApplied && (
          <section className="rounded-2xl border border-rose-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#F84464]">
                  Late Arrival Handled Smoothly
                </p>
                <p className="mt-0.5 text-sm text-slate-700">
                  Seated all 6 members of <strong className="text-slate-900">Chawla Family</strong> together
                  (including 1 wheelchair grandparent) by moving only{' '}
                  <strong className="text-violet-700">
                    {solution?.metrics?.guests_moved_from_previous ?? 0} guests
                  </strong>
                  .
                </p>
              </div>
              {solution?.metrics?.moved_guests?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {solution.metrics.moved_guests.map((m) => (
                    <button
                      key={m.guest_id}
                      type="button"
                      onClick={() => setSelectedTableId(m.to_table)}
                      className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-medium text-violet-800 hover:bg-violet-100"
                    >
                      {m.name}: {m.from_table} → {m.to_table}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Clean Filter & Search Toolbar */}
        <section className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: `All (${demoDataset.tables.length})` },
              { id: 'warm', label: 'Warm (18)' },
              { id: 'moderate', label: 'Moderate (17)' },
              { id: 'draughty', label: 'Breeze (10)' },
              { id: 'wheelchair', label: 'Wheelchair (14)' },
              ...(lateApplied ? [{ id: 'changed', label: 'Chawla / Moved' }] : []),
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilterTier(chip.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  filterTier === chip.id
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[210px] sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search guest, family, T01..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#F84464] focus:outline-none"
              />
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-2xs">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                  viewMode === 'grid' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Seat Grid
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                  viewMode === 'map' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                Hall Map
              </button>
            </div>
          </div>
        </section>

        {/* Main Workspace */}
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            {viewMode === 'grid' ? (
              <BookMyShowFloor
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
                guestMap={guestMap}
                selectedTableId={selectedTable.table_id}
                onSelectTable={setSelectedTableId}
                highlightedTableIds={highlightedTableIds}
                changedTableIds={changedTableIds}
                lateRsvpTableIds={lateRsvpTableIds}
                activeKeepApartLine={activeKeepApartLine}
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
              keepApartPairs={demoDataset.constraints.keep_apart_pairs}
              movedGuestLookup={movedGuestLookup}
              selectedKeepApartId={selectedKeepApartId}
              onSelectKeepApart={setSelectedKeepApartId}
              onSelectTable={setSelectedTableId}
            />
          </div>
        </section>
      </main>
    </div>
  );
}

function StatCard({ icon, label, value, sub, accent }) {
  const valueClass =
    accent === 'emerald'
      ? 'text-[#1EA83C]'
      : accent === 'rose'
        ? 'text-[#F84464]'
        : accent === 'violet'
          ? 'text-violet-700'
          : 'text-slate-900';

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        {icon}
      </div>
      <p className={`text-2xl font-bold tracking-tight ${valueClass}`}>{value}</p>
      <p className="mt-1 text-[11px] text-slate-500">{sub}</p>
    </div>
  );
}
