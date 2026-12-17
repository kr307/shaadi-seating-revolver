import { useMemo, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  CheckCircle2,
  Flame,
  Layers,
  MapPin,
  Sparkles,
  Users,
  Wind,
} from 'lucide-react';
import demoDataset from '../../demo_400.json';
import { isLiveBackendConfigured, solveSeating } from './api';

export default function App() {
  const [solution, setSolution] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const summary = useMemo(() => {
    const tables = demoDataset.tables;
    const guests = demoDataset.guests;
    const warmTables = tables.filter((t) => t.warmth_tier === 'warm');
    const moderateTables = tables.filter((t) => t.warmth_tier === 'moderate');
    const draughtTables = tables.filter((t) => t.warmth_tier === 'draughty');

    return {
      totalTables: tables.length,
      totalSeats: tables.reduce((acc, t) => acc + t.capacity, 0),
      warmTables: warmTables.length,
      warmSeats: warmTables.reduce((acc, t) => acc + t.capacity, 0),
      moderateTables: moderateTables.length,
      draughtTables: draughtTables.length,
      wheelchairSlots: tables.reduce((acc, t) => acc + (t.wheelchair_accessible ? t.max_wheelchairs : 0), 0),
      confirmedGuests: guests.length,
      lateRsvpCount: demoDataset.simulated_late_rsvp?.guests?.length ?? 0,
      avoidDraughtGuests: guests.filter((g) => g.avoid_draught).length,
      wheelchairGuests: guests.filter((g) => g.requires_wheelchair).length,
      warmPrefGuests: guests.filter((g) => g.prefers_warm_table).length,
      keepTogetherCount: demoDataset.constraints.keep_together_groups.length,
      keepApartCount: demoDataset.constraints.keep_apart_pairs.length,
    };
  }, []);

  async function handleTestSolve() {
    setLoading(true);
    setError('');
    try {
      const result = await solveSeating(demoDataset);
      setSolution(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run solver');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-stone-950 via-stone-900 to-stone-950 text-stone-100">
      <header className="border-b border-amber-500/20 bg-stone-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-rose-600 text-stone-950 shadow-lg shadow-amber-500/20">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-amber-50">
                Shaadi Seating Revolver
              </h1>
              <p className="text-xs text-stone-400">
                {demoDataset.event.title} · {demoDataset.event.venue_name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                isLiveBackendConfigured()
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-current" />
              {isLiveBackendConfigured() ? 'AWS API Connected' : 'Mock Mode (Ready for API Gateway)'}
            </span>
            <button
              type="button"
              onClick={handleTestSolve}
              disabled={loading}
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-stone-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Solving...' : 'Run Test Solve'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        <section className="rounded-2xl border border-amber-500/20 bg-stone-900/70 p-6 shadow-xl">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
                AWS Amplify Hosting · Live Deployment Verified
              </p>
              <h2 className="text-2xl font-bold text-white">
                400-Guest Winter Wedding Constraint Engine
              </h2>
              <p className="text-sm text-stone-300">
                Connected to <code className="rounded bg-stone-800 px-1.5 py-0.5 text-amber-300">demo_400.json</code>{' '}
                and aligned with <code className="rounded bg-stone-800 px-1.5 py-0.5 text-amber-300">contract.json</code>{' '}
                v{demoDataset.schema_version}. Ready for the 45-table interactive floorplan and AWS Step Functions integration.
              </p>
            </div>
            <div className="rounded-xl border border-stone-800 bg-stone-950/70 px-4 py-3 text-right">
              <p className="text-xs text-stone-400">Event ID</p>
              <p className="font-mono text-sm font-semibold text-amber-300">{demoDataset.event.event_id}</p>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={<Users className="h-5 w-5 text-amber-400" />}
            label="Guests & Late RSVP"
            value={`${summary.confirmedGuests} + ${summary.lateRsvpCount}`}
            sub={`${summary.totalTables} tables · ${summary.totalSeats} total seats`}
          />
          <StatCard
            icon={<Flame className="h-5 w-5 text-orange-400" />}
            label="Warm Seat Contention"
            value={`${summary.warmPrefGuests} / ${summary.warmSeats}`}
            sub={`${summary.warmTables} warm · ${summary.moderateTables} moderate · ${summary.draughtTables} draught`}
          />
          <StatCard
            icon={<Wind className="h-5 w-5 text-sky-400" />}
            label="Draught Protection"
            value={`${summary.avoidDraughtGuests} elders`}
            sub="Hard-blocked from entrance & window zones"
          />
          <StatCard
            icon={<Accessibility className="h-5 w-5 text-emerald-400" />}
            label="Wheelchair & Family Rules"
            value={`${summary.wheelchairGuests} / ${summary.wheelchairSlots} slots`}
            sub={`${summary.keepTogetherCount} families · ${summary.keepApartCount} keep-apart pairs`}
          />
        </section>

        {error && (
          <div className="flex items-center gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
            <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {solution && (
          <section className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                <div>
                  <h3 className="font-semibold text-emerald-100">
                    Solver Response ({solution.status}) · Source: {solution.source}
                  </h3>
                  <p className="text-xs text-emerald-300/80">
                    Seated {solution.metrics.total_guests_seated} guests · Hard violations:{' '}
                    {solution.metrics.hard_violations} · Warm preferences satisfied:{' '}
                    {solution.metrics.warm_preferences_satisfied}
                  </p>
                </div>
              </div>
              <span className="rounded-lg bg-emerald-500/20 px-3 py-1 font-mono text-xs text-emerald-200">
                {Object.keys(solution.assignments).length} tables assigned
              </span>
            </div>
          </section>
        )}

        <section className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-6">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-stone-300">
              <Layers className="h-4 w-4 text-amber-400" />
              AWS Pipeline Architecture
            </h3>
            <ol className="space-y-2.5 text-sm text-stone-300">
              <li className="rounded-lg border border-stone-800 bg-stone-950/60 px-3.5 py-2.5">
                <span className="font-semibold text-amber-300">1. AWS Amplify</span> — Hosts this React + Vite + Tailwind app
              </li>
              <li className="rounded-lg border border-stone-800 bg-stone-950/60 px-3.5 py-2.5">
                <span className="font-semibold text-amber-300">2. Amazon API Gateway</span> — Receives <code className="text-xs">POST /solve</code> &amp; <code className="text-xs">POST /rsvp</code> from <code className="text-xs">src/api.js</code>
              </li>
              <li className="rounded-lg border border-stone-800 bg-stone-950/60 px-3.5 py-2.5">
                <span className="font-semibold text-amber-300">3. TriggerLambda + Step Functions</span> — Orchestrates Python Solver Lambdas &amp; persists snapshots in DynamoDB
              </li>
            </ol>
          </div>

          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-6">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-stone-300">
              <MapPin className="h-4 w-4 text-rose-400" />
              Simulated Late RSVP Payload
            </h3>
            <div className="space-y-3 text-sm text-stone-300">
              <p className="font-medium text-white">
                {demoDataset.simulated_late_rsvp.family_name}{' '}
                <span className="ml-2 rounded bg-rose-500/20 px-2 py-0.5 font-mono text-xs text-rose-300">
                  {demoDataset.simulated_late_rsvp.family_id}
                </span>
              </p>
              <p className="text-xs text-stone-400">{demoDataset.simulated_late_rsvp.arrived_note}</p>
              <div className="flex flex-wrap gap-2">
                {demoDataset.simulated_late_rsvp.guests.map((guest) => (
                  <span
                    key={guest.guest_id}
                    className="rounded-md border border-stone-700 bg-stone-950 px-2.5 py-1 text-xs text-stone-200"
                  >
                    {guest.name}
                    {guest.requires_wheelchair ? ' · ♿' : ''}
                    {guest.avoid_draught ? ' · Warm/No-Draught' : ''}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function StatCard({ icon, label, value, sub }) {
  return (
    <div className="rounded-2xl border border-stone-800 bg-stone-900/70 p-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-medium text-stone-400">{label}</span>
        {icon}
      </div>
      <p className="text-2xl font-bold text-white">{value}</p>
      <p className="mt-1 text-xs text-stone-400">{sub}</p>
    </div>
  );
}
