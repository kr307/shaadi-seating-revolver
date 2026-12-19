import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  LayoutGrid,
  Sparkles,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import demoDataset from '../../../demo_400.json';
import { scanGuestSheet } from '../api';
import {
  buildDatasetFromManualRows,
  buildFullDatasetFromScan,
  generateCsvFromDataset,
  normalizeRowsToScannedDataset,
  parseCsvRows,
} from '../utils/spreadsheetParser';

const PAGE_SIZE = 25;

function createManualRow(index) {
  return {
    name: '',
    family: '',
    side: index % 2 === 0 ? 'bride' : 'groom',
    dietary: 'veg',
    is_elder: false,
    requires_wheelchair: false,
    prefers_warm_table: false,
    avoid: '',
  };
}

export default function IntakePage({
  tables,
  hallEmptiedNotice,
  loading,
  error,
  onClearError,
  onAllocateDataset,
  onViewEmptyHall,
}) {
  const [mode, setMode] = useState('spreadsheet'); // 'spreadsheet' | 'manual'
  const [eventTitle, setEventTitle] = useState('Sharma-Kapoor Winter Wedding Reception');

  // Spreadsheet upload state
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scannedResult, setScannedResult] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  // Manual entry state (1..400 guests)
  const [guestCount, setGuestCount] = useState(10);
  const [manualRows, setManualRows] = useState(() =>
    Array.from({ length: 10 }, (_, idx) => createManualRow(idx))
  );
  const [manualPage, setManualPage] = useState(1);
  const [manualError, setManualError] = useState('');

  const totalSeats = useMemo(
    () => tables.reduce((sum, t) => sum + t.capacity, 0),
    [tables]
  );
  const maxManualGuests = Math.min(400, totalSeats);

  function updateGuestCount(rawValue) {
    const parsed = Math.max(1, Math.min(maxManualGuests, Number.parseInt(rawValue || '1', 10) || 1));
    setGuestCount(parsed);
    setManualRows((prev) => {
      if (parsed === prev.length) return prev;
      if (parsed < prev.length) return prev.slice(0, parsed);
      const extra = Array.from({ length: parsed - prev.length }, (_, i) =>
        createManualRow(prev.length + i)
      );
      return [...prev, ...extra];
    });
    const maxPage = Math.max(1, Math.ceil(parsed / PAGE_SIZE));
    if (manualPage > maxPage) setManualPage(maxPage);
  }

  function updateManualRow(globalIdx, patch) {
    setManualRows((prev) =>
      prev.map((row, idx) => (idx === globalIdx ? { ...row, ...patch } : row))
    );
  }

  function handleAutoFillEmptyManualRows() {
    const sampleFamilies = [
      'Sharma Family',
      'Kapoor Family',
      'Malhotra Family',
      'Verma Family',
      'Gupta Family',
      'Chawla Family',
      'Mehta Family',
      'Bansal Family',
    ];
    let wcBudget = 14;
    for (const r of manualRows) {
      if (r.requires_wheelchair) wcBudget -= 1;
    }

    setManualRows((prev) =>
      prev.map((row, idx) => {
        if (row.name.trim()) return row;
        const fam = row.family.trim() || sampleFamilies[Math.floor(idx / 4) % sampleFamilies.length];
        const isElder = idx % 8 === 0;
        const needsWc = isElder && idx % 24 === 0 && wcBudget > 0;
        if (needsWc) wcBudget -= 1;
        return {
          ...row,
          name: `Guest ${idx + 1} (${fam.split(' ')[0]})`,
          family: fam,
          is_elder: isElder,
          requires_wheelchair: needsWc,
          prefers_warm_table: isElder || idx % 3 === 0,
        };
      })
    );
    setManualError('');
  }

  async function processUploadedFile(file) {
    if (!file) return;
    setScanning(true);
    setScanError('');
    onClearError?.();
    try {
      const result = await scanGuestSheet(file);
      setScannedResult(result);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to parse spreadsheet');
      setScannedResult(null);
    } finally {
      setScanning(false);
    }
  }

  async function handleLoadSampleCsv() {
    setScanning(true);
    setScanError('');
    onClearError?.();
    try {
      const resp = await fetch('/sample_wedding_guests.csv');
      if (!resp.ok) throw new Error('Could not load sample_wedding_guests.csv');
      const text = await resp.text();
      const rows = parseCsvRows(text);
      const result = normalizeRowsToScannedDataset(rows, 'csv', 'sample_wedding_guests.csv');
      setScannedResult(result);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to load sample CSV');
    } finally {
      setScanning(false);
    }
  }

  function handleLoad400Demo() {
    setScanError('');
    onClearError?.();
    const csvText = generateCsvFromDataset(demoDataset);
    const rows = parseCsvRows(csvText);
    const result = normalizeRowsToScannedDataset(rows, 'csv', 'demo_400_guests.csv');
    // Preserve exact demo_400 guests & constraints so all demo scenarios match seamlessly
    setScannedResult({
      ...result,
      guests: demoDataset.guests,
      constraints: demoDataset.constraints,
      simulated_late_rsvp: demoDataset.simulated_late_rsvp,
      summary: {
        total_guests: demoDataset.guests.length,
        total_families: new Set(demoDataset.guests.map((g) => g.family_id)).size,
        elders: demoDataset.guests.filter((g) => g.age_group === 'elder').length,
        wheelchairs: demoDataset.guests.filter((g) => g.requires_wheelchair).length,
        warm_preferences: demoDataset.guests.filter((g) => g.prefers_warm_table).length,
        keep_together_groups: demoDataset.constraints.keep_together_groups.length,
        keep_apart_pairs: demoDataset.constraints.keep_apart_pairs.length,
      },
      warnings: [],
    });
  }

  function handleDownloadCsv(content, filename) {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function handleAllocateFromSpreadsheet() {
    if (!scannedResult) return;
    setScanError('');
    try {
      const dataset = buildFullDatasetFromScan(scannedResult, tables, eventTitle);
      if (scannedResult.simulated_late_rsvp) {
        dataset.simulated_late_rsvp = scannedResult.simulated_late_rsvp;
      }
      await onAllocateDataset(dataset);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to allocate tables');
    }
  }

  async function handleAllocateFromManual() {
    const namedCount = manualRows.filter((r) => r.name.trim().length > 0).length;
    if (namedCount === 0) {
      setManualError('Enter at least 1 guest name (or click "Fill Empty Rows" to auto-populate).');
      return;
    }
    setManualError('');
    try {
      const dataset = buildDatasetFromManualRows(manualRows, tables, eventTitle);
      await onAllocateDataset(dataset);
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Failed to allocate tables');
    }
  }

  const totalPages = Math.max(1, Math.ceil(manualRows.length / PAGE_SIZE));
  const pageStart = (manualPage - 1) * PAGE_SIZE;
  const visibleManualRows = manualRows.slice(pageStart, pageStart + PAGE_SIZE);
  const namedManualCount = manualRows.filter((r) => r.name.trim().length > 0).length;

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#0F1111]">
      {/* Minimal Amazon Header */}
      <header className="bg-[#232F3E] text-white">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div>
            <h1 className="text-base font-bold tracking-tight sm:text-lg">
              Shaadi Seating Planner
            </h1>
            <p className="text-xs text-slate-300">
              Import a wedding guest spreadsheet or enter guests manually to allocate the 45-table hall
            </p>
          </div>

          <button
            type="button"
            onClick={onViewEmptyHall}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-500 bg-transparent px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-50"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            View Empty Hall ({tables.length} tables)
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] space-y-5 px-4 py-6 sm:px-6">
        {hallEmptiedNotice && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#067D62]/40 bg-[#F2FBF8] px-4 py-3 text-xs text-[#067D62]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                <strong>Hall emptied (0 of {totalSeats} seats occupied).</strong> Ready for your next
                wedding guest list.
              </span>
            </div>
            <button
              type="button"
              onClick={onViewEmptyHall}
              className="font-semibold text-[#007185] hover:underline"
            >
              Inspect empty tables
            </button>
          </div>
        )}

        {(error || scanError || manualError) && (
          <div
            role="alert"
            className="rounded-lg border border-[#B12704]/40 bg-[#FDF3F2] px-4 py-3 text-xs text-[#B12704]"
          >
            {error || scanError || manualError}
          </div>
        )}

        {/* Mode Selector Cards */}
        <section className="grid gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setMode('spreadsheet')}
            className={`rounded-lg border p-4 text-left transition-colors ${
              mode === 'spreadsheet'
                ? 'border-[#007185] bg-[#F2F9FA] ring-1 ring-[#007185]'
                : 'border-[#D5D9D9] bg-white hover:bg-[#F7FAFA]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="h-5 w-5 text-[#007185]" />
              <div>
                <h2 className="text-sm font-bold text-[#0F1111]">
                  1. Upload Guest Spreadsheet
                </h2>
                <p className="text-xs text-[#565959]">
                  Upload CSV or Excel (.xlsx) up to {totalSeats} guests — auto-traces families &amp; rules
                </p>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`rounded-lg border p-4 text-left transition-colors ${
              mode === 'manual'
                ? 'border-[#007185] bg-[#F2F9FA] ring-1 ring-[#007185]'
                : 'border-[#D5D9D9] bg-white hover:bg-[#F7FAFA]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Users className="h-5 w-5 text-[#C45500]" />
              <div>
                <h2 className="text-sm font-bold text-[#0F1111]">
                  2. Enter Guest List Manually (1 – {maxManualGuests})
                </h2>
                <p className="text-xs text-[#565959]">
                  Choose the exact guest count (1 to {maxManualGuests}) and fill details row by row
                </p>
              </div>
            </div>
          </button>
        </section>

        {/* Wedding Title Bar */}
        <section className="rounded-lg border border-[#D5D9D9] bg-white p-4">
          <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-7">
              <label
                htmlFor="wedding-event-title"
                className="mb-1 block text-xs font-semibold text-[#0F1111]"
              >
                Wedding / Event Name
              </label>
              <input
                id="wedding-event-title"
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="e.g. Sharma-Kapoor Winter Wedding Reception"
                className="w-full rounded-md border border-[#888C8C] px-3 py-1.5 text-xs text-[#0F1111] focus:border-[#007185] focus:ring-1 focus:ring-[#007185] focus:outline-none"
              />
            </div>
            <div className="text-xs text-[#565959] sm:col-span-5 sm:text-right">
              Venue capacity: <strong className="text-[#0F1111]">{tables.length} tables</strong> ·{' '}
              <strong className="text-[#0F1111]">{totalSeats} seats</strong> ·{' '}
              <strong className="text-[#0F1111]">28 wheelchair slots</strong>
            </div>
          </div>
        </section>

        {/* MODE A: SPREADSHEET UPLOAD */}
        {mode === 'spreadsheet' && (
          <section className="space-y-4 rounded-lg border border-[#D5D9D9] bg-white p-5">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const droppedFile = e.dataTransfer.files?.[0];
                if (droppedFile) processUploadedFile(droppedFile);
              }}
              className={`rounded-lg border-2 border-dashed p-7 text-center transition-colors ${
                dragOver
                  ? 'border-[#007185] bg-[#F2F9FA]'
                  : 'border-[#D5D9D9] bg-[#FAFAFA]'
              }`}
            >
              <Upload className="mx-auto h-7 w-7 text-[#565959]" />
              <p className="mt-2 text-sm font-semibold text-[#0F1111]">
                {scanning ? 'Scanning & tracing spreadsheet...' : 'Drop your guest spreadsheet here'}
              </p>
              <p className="mt-1 text-xs text-[#565959]">
                Supports <strong>.csv</strong>, <strong>.xlsx</strong>, <strong>.tsv</strong> (columns: Guest Name,
                Family, Side, Elder, Wheelchair, Warm Table, Dietary, Avoid Family)
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <label className="cursor-pointer rounded-md bg-[#FF9900] px-4 py-2 text-xs font-bold text-[#0F1111] hover:bg-[#F3A847]">
                  Browse Spreadsheet File
                  <input
                    type="file"
                    accept=".csv,.xlsx,.tsv,.txt,.png,.jpg,.jpeg,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) processUploadedFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={handleLoadSampleCsv}
                  disabled={scanning || loading}
                  className="rounded-md border border-[#D5D9D9] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1111] hover:bg-[#F7FAFA]"
                >
                  Load 18-Guest Sample CSV
                </button>

                <button
                  type="button"
                  onClick={handleLoad400Demo}
                  disabled={scanning || loading}
                  className="inline-flex items-center gap-1 rounded-md border border-[#007185] bg-[#EDFDFF] px-3.5 py-2 text-xs font-semibold text-[#007185] hover:bg-[#DFF8FC]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Load 400-Guest Wedding Sheet
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-[11px] text-[#007185]">
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadCsv(
                      'Guest Name,Family,Side,Elder,Wheelchair,Warm Table,Dietary,Avoid Family\nDada Harbans Sharma,Sharma Family,Bride,Yes,Yes,Yes,Veg,\nRajesh Sharma,Sharma Family,Bride,No,No,No,Veg,Verma Family\n',
                      'wedding_guests_template.csv'
                    )
                  }
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <Download className="h-3 w-3" />
                  Download Blank CSV Template
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadCsv(generateCsvFromDataset(demoDataset), 'demo_400_guests.csv')
                  }
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <Download className="h-3 w-3" />
                  Download 400-Guest CSV to Test Upload
                </button>
              </div>
            </div>

            {/* Traced Spreadsheet Summary & Preview */}
            {scannedResult && (
              <div className="space-y-4 border-t border-[#EAEDED] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#067D62]/30 bg-[#F2FBF8] px-4 py-3 text-xs">
                  <div className="space-y-1">
                    <p className="font-bold text-[#0F1111]">
                      Traced: {scannedResult.filename} ({scannedResult.summary.total_guests} guests,{' '}
                      {scannedResult.summary.total_families} families)
                    </p>
                    <p className="text-[#565959]">
                      Elders: <strong>{scannedResult.summary.elders}</strong> · Wheelchairs:{' '}
                      <strong>{scannedResult.summary.wheelchairs}</strong> · Warm requests:{' '}
                      <strong>{scannedResult.summary.warm_preferences}</strong> · Keep-together groups:{' '}
                      <strong>{scannedResult.summary.keep_together_groups}</strong> · Keep-apart rules:{' '}
                      <strong>{scannedResult.summary.keep_apart_pairs}</strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleAllocateFromSpreadsheet}
                    disabled={loading}
                    className="rounded-md bg-[#FF9900] px-5 py-2 text-xs font-bold text-[#0F1111] hover:bg-[#F3A847] disabled:opacity-60"
                  >
                    {loading ? 'Allocating Tables...' : 'Allocate Tables & Open Seating Plan'}
                  </button>
                </div>

                {scannedResult.warnings?.length > 0 && (
                  <div className="rounded-md border border-[#C45500]/30 bg-[#FFF8F3] px-3.5 py-2.5 text-[11px] text-[#0F1111]">
                    <strong>Notes:</strong> {scannedResult.warnings.slice(0, 3).join(' · ')}
                  </div>
                )}

                <div className="overflow-x-auto rounded-md border border-[#D5D9D9]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#EAEDED] bg-[#F7F8F8] text-[#565959]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">ID</th>
                        <th className="px-3 py-2 font-semibold">Guest Name</th>
                        <th className="px-3 py-2 font-semibold">Family</th>
                        <th className="px-3 py-2 font-semibold">Side</th>
                        <th className="px-3 py-2 font-semibold">Needs</th>
                        <th className="px-3 py-2 font-semibold">Dietary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAEDED]">
                      {scannedResult.guests.slice(0, 12).map((g) => {
                        const tags = [];
                        if (g.age_group === 'elder') tags.push('Elder');
                        if (g.requires_wheelchair) tags.push('Wheelchair');
                        if (g.prefers_warm_table) tags.push('Warm');
                        return (
                          <tr key={g.guest_id}>
                            <td className="px-3 py-2 font-mono text-[11px] text-[#565959]">
                              {g.guest_id}
                            </td>
                            <td className="px-3 py-2 font-semibold text-[#0F1111]">{g.name}</td>
                            <td className="px-3 py-2 text-[#565959]">{g.family_name}</td>
                            <td className="px-3 py-2 capitalize text-[#565959]">{g.side}</td>
                            <td className="px-3 py-2 text-[#565959]">
                              {tags.length > 0 ? tags.join(', ') : 'Standard'}
                            </td>
                            <td className="px-3 py-2 uppercase text-[#565959]">{g.dietary}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {scannedResult.guests.length > 12 && (
                    <div className="border-t border-[#EAEDED] bg-[#FAFAFA] px-3 py-2 text-[11px] text-[#565959]">
                      Showing first 12 of {scannedResult.guests.length} traced guests.
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* MODE B: MANUAL ENTRY (1 TO 400 GUESTS) */}
        {mode === 'manual' && (
          <section className="space-y-4 rounded-lg border border-[#D5D9D9] bg-white p-5">
            {/* Step 1: Select Number of Guests (1..400) */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#EAEDED] bg-[#F7FAFA] p-4">
              <div className="space-y-1">
                <label
                  htmlFor="manual-guest-count"
                  className="block text-xs font-bold text-[#0F1111]"
                >
                  Number of Guests (1 – {maxManualGuests})
                </label>
                <p className="text-[11px] text-[#565959]">
                  Select how many guests to enter manually, fill their details below, then allocate tables.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="range"
                  min={1}
                  max={maxManualGuests}
                  value={guestCount}
                  onChange={(e) => updateGuestCount(e.target.value)}
                  className="w-36 accent-[#007185]"
                />
                <input
                  id="manual-guest-count"
                  type="number"
                  min={1}
                  max={maxManualGuests}
                  value={guestCount}
                  onChange={(e) => updateGuestCount(e.target.value)}
                  className="w-20 rounded-md border border-[#888C8C] bg-white px-2.5 py-1.5 text-center text-xs font-bold text-[#0F1111]"
                />
                <div className="flex items-center gap-1 text-[11px]">
                  {[5, 15, 50, 100, 400].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateGuestCount(preset)}
                      className={`rounded border px-2 py-1 font-medium ${
                        guestCount === preset
                          ? 'border-[#007185] bg-[#EDFDFF] text-[#007185]'
                          : 'border-[#D5D9D9] bg-white text-[#565959] hover:text-[#0F1111]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Action & Pagination Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[#565959]">
                  Named: <strong className="text-[#0F1111]">{namedManualCount}</strong> /{' '}
                  <strong>{manualRows.length}</strong> guests
                </span>

                <button
                  type="button"
                  onClick={handleAutoFillEmptyManualRows}
                  disabled={loading}
                  className="inline-flex items-center gap-1 rounded-md border border-[#D5D9D9] bg-white px-3 py-1.5 text-xs font-semibold text-[#007185] hover:bg-[#F7FAFA]"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Fill Empty Rows with Sample Data
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setManualPage((p) => Math.max(1, p - 1))}
                  disabled={manualPage <= 1}
                  className="rounded border border-[#D5D9D9] bg-white px-2.5 py-1 text-xs font-medium disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="text-xs text-[#565959]">
                  Page <strong className="text-[#0F1111]">{manualPage}</strong> of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setManualPage((p) => Math.min(totalPages, p + 1))}
                  disabled={manualPage >= totalPages}
                  className="rounded border border-[#D5D9D9] bg-white px-2.5 py-1 text-xs font-medium disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>

            {/* Manual Guest Rows Table */}
            <div className="overflow-x-auto rounded-md border border-[#D5D9D9]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EAEDED] bg-[#F7F8F8] text-[#565959]">
                  <tr>
                    <th className="px-2.5 py-2 font-semibold">#</th>
                    <th className="px-2.5 py-2 font-semibold">Guest Name *</th>
                    <th className="px-2.5 py-2 font-semibold">Family Name</th>
                    <th className="px-2.5 py-2 font-semibold">Side</th>
                    <th className="px-2.5 py-2 font-semibold">Dietary</th>
                    <th className="px-2.5 py-2 text-center font-semibold">Elder</th>
                    <th className="px-2.5 py-2 text-center font-semibold">Wheelchair</th>
                    <th className="px-2.5 py-2 text-center font-semibold">Warm</th>
                    <th className="px-2.5 py-2 font-semibold">Avoid Family</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAEDED]">
                  {visibleManualRows.map((row, localIdx) => {
                    const globalIdx = pageStart + localIdx;
                    return (
                      <tr key={globalIdx} className="hover:bg-[#FAFAFA]">
                        <td className="px-2.5 py-1.5 font-mono text-[11px] text-[#565959]">
                          G{String(globalIdx + 1).padStart(3, '0')}
                        </td>
                        <td className="px-2.5 py-1.5">
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => updateManualRow(globalIdx, { name: e.target.value })}
                            placeholder={`Guest ${globalIdx + 1}`}
                            className="w-40 rounded border border-[#D5D9D9] px-2 py-1 text-xs focus:border-[#007185] focus:outline-none"
                          />
                        </td>
                        <td className="px-2.5 py-1.5">
                          <input
                            type="text"
                            value={row.family}
                            onChange={(e) => updateManualRow(globalIdx, { family: e.target.value })}
                            placeholder="e.g. Sharma Family"
                            className="w-36 rounded border border-[#D5D9D9] px-2 py-1 text-xs focus:border-[#007185] focus:outline-none"
                          />
                        </td>
                        <td className="px-2.5 py-1.5">
                          <select
                            value={row.side}
                            onChange={(e) => updateManualRow(globalIdx, { side: e.target.value })}
                            className="rounded border border-[#D5D9D9] bg-white px-2 py-1 text-xs"
                          >
                            <option value="bride">Bride</option>
                            <option value="groom">Groom</option>
                          </select>
                        </td>
                        <td className="px-2.5 py-1.5">
                          <select
                            value={row.dietary}
                            onChange={(e) => updateManualRow(globalIdx, { dietary: e.target.value })}
                            className="rounded border border-[#D5D9D9] bg-white px-2 py-1 text-xs"
                          >
                            <option value="veg">Veg</option>
                            <option value="jain">Jain</option>
                            <option value="vegan">Vegan</option>
                            <option value="non_veg">Non-Veg</option>
                          </select>
                        </td>
                        <td className="px-2.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={row.is_elder}
                            onChange={(e) =>
                              updateManualRow(globalIdx, {
                                is_elder: e.target.checked,
                                prefers_warm_table: e.target.checked || row.prefers_warm_table,
                              })
                            }
                            className="h-3.5 w-3.5 accent-[#007185]"
                          />
                        </td>
                        <td className="px-2.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={row.requires_wheelchair}
                            onChange={(e) =>
                              updateManualRow(globalIdx, { requires_wheelchair: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#007185]"
                          />
                        </td>
                        <td className="px-2.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={row.prefers_warm_table}
                            onChange={(e) =>
                              updateManualRow(globalIdx, { prefers_warm_table: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#007185]"
                          />
                        </td>
                        <td className="px-2.5 py-1.5">
                          <input
                            type="text"
                            value={row.avoid}
                            onChange={(e) => updateManualRow(globalIdx, { avoid: e.target.value })}
                            placeholder="Optional"
                            className="w-28 rounded border border-[#D5D9D9] px-2 py-1 text-xs focus:border-[#007185] focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EAEDED] pt-3">
              <p className="text-[11px] text-[#565959]">
                Guests sharing the same <strong>Family Name</strong> are automatically seated together.
              </p>

              <button
                type="button"
                onClick={handleAllocateFromManual}
                disabled={loading}
                className="rounded-md bg-[#FF9900] px-5 py-2 text-xs font-bold text-[#0F1111] hover:bg-[#F3A847] disabled:opacity-60"
              >
                {loading
                  ? 'Allocating Tables...'
                  : `Allocate Tables for ${manualRows.length} ${manualRows.length === 1 ? 'Guest' : 'Guests'}`}
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
