import { useEffect, useMemo, useRef, useState } from 'react';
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
import { generateHallTables, recommendTableCount } from '../utils/hallGenerator';
import {
  ArchitecturalDivider,
  HeaderArchCurve,
  MandapSideGarland,
  OmDivider,
  PageSideGarlands,
} from './WeddingDecor';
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
  const [eventTitle, setEventTitle] = useState('');
  const [venueName, setVenueName] = useState('');
  const [tableCountInput, setTableCountInput] = useState(() => String(tables?.length || 45));
  const [seatsPerTable, setSeatsPerTable] = useState(() => tables?.[0]?.capacity || 10);

  const tableCount =
    tableCountInput.trim() === ''
      ? 0
      : Math.max(0, Math.min(100, Number.parseInt(tableCountInput, 10) || 0));

  const activeTables = useMemo(
    () => generateHallTables({ tableCount, seatsPerTable, baseTables: tables }),
    [tableCount, seatsPerTable, tables]
  );

  // Spreadsheet upload state
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scannedResult, setScannedResult] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const scannedSummaryRef = useRef(null);

  useEffect(() => {
    if (scannedResult && scannedSummaryRef.current) {
      scannedSummaryRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [scannedResult]);

  // Manual entry state
  const [guestCount, setGuestCount] = useState(10);
  const [guestCountInput, setGuestCountInput] = useState('10');
  const [manualRows, setManualRows] = useState(() =>
    Array.from({ length: 10 }, (_, idx) => createManualRow(idx))
  );
  const [manualPage, setManualPage] = useState(1);
  const [manualError, setManualError] = useState('');

  const totalSeats = useMemo(
    () => activeTables.reduce((sum, t) => sum + t.capacity, 0),
    [activeTables]
  );
  const totalWcSlots = useMemo(
    () =>
      activeTables
        .filter((t) => t.wheelchair_accessible)
        .reduce((sum, t) => sum + (t.max_wheelchairs || 0), 0),
    [activeTables]
  );
  const maxManualGuests = Math.min(800, totalSeats);

  function handleTableCountChange(rawValue) {
    if (rawValue === '') {
      setTableCountInput('');
      return;
    }
    const digits = rawValue.replace(/[^\d]/g, '');
    if (digits === '') {
      setTableCountInput('');
      return;
    }
    const num = Math.min(100, Number.parseInt(digits, 10));
    setTableCountInput(String(num));
    setScanError('');
    setManualError('');
  }

  function handleSeatsPerTableChange(rawValue) {
    const parsed = Math.max(4, Math.min(16, Number.parseInt(rawValue || '4', 10) || 4));
    setSeatsPerTable(parsed);
  }

  function updateGuestCount(rawValue) {
    const str = String(rawValue ?? '');
    if (str === '') {
      setGuestCountInput('');
      return;
    }
    const digits = str.replace(/[^\d]/g, '');
    if (digits === '') {
      setGuestCountInput('');
      return;
    }
    const capLimit = Math.max(1, maxManualGuests);
    const parsed = Math.max(0, Math.min(capLimit, Number.parseInt(digits, 10) || 0));
    setGuestCountInput(String(parsed));
    if (parsed === 0) return;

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
    let wcBudget = Math.min(14, totalWcSlots);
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

  function handleOpenEmptyHall() {
    if (tableCount <= 0 || activeTables.length === 0) {
      setScanError(
        'Cannot open an empty hall with 0 tables. Set Tables to at least 1 before continuing.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setScanError('');
    setManualError('');
    onViewEmptyHall(activeTables, venueName);
  }

  async function handleAllocateFromSpreadsheet() {
    if (!scannedResult) return;
    if (tableCount <= 0 || activeTables.length === 0) {
      setScanError(
        'Cannot create a seating plan with 0 tables. Please enter at least 1 table (up to 100).'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setScanError('');
    try {
      const dataset = buildFullDatasetFromScan(scannedResult, activeTables, eventTitle, venueName);
      if (scannedResult.simulated_late_rsvp && activeTables.length >= 45) {
        dataset.simulated_late_rsvp = scannedResult.simulated_late_rsvp;
      }
      await onAllocateDataset(dataset);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to allocate tables');
    }
  }

  async function handleAllocateFromManual() {
    if (tableCount <= 0 || activeTables.length === 0) {
      setManualError(
        'Cannot create a guest list with 0 tables. Please enter at least 1 table (up to 100).'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (guestCountInput === '' || Number.parseInt(guestCountInput, 10) <= 0) {
      setManualError('Guest count must be at least 1.');
      return;
    }
    const namedCount = manualRows.filter((r) => r.name.trim().length > 0).length;
    if (namedCount === 0) {
      setManualError('Enter at least 1 guest name (or click "Fill Empty Rows" to auto-populate).');
      return;
    }
    setManualError('');
    try {
      const dataset = buildDatasetFromManualRows(manualRows, activeTables, eventTitle, venueName);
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
    <div className="relative min-h-screen overflow-x-clip bg-palace-wall text-[#1B2230]">
      {/* Bespoke Midnight Navy Header with Curved Gold Architectural Silhouette */}
      <header className="relative z-20 bg-[#0E1A30] text-[#FAF3E8]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 pt-2 pb-1.5 sm:px-6">
          <div className="flex items-center gap-3.5">
            <img
              src="/swayamvaram-logo-header.png?v=2"
              alt="SwayamVaram"
              className="h-10 w-auto shrink-0 object-contain sm:h-12"
            />
            <div className="hidden border-l border-[#C8A355]/35 pl-3.5 sm:block">
              <p className="font-serif text-xs font-medium tracking-[0.14em] text-[#FAF3E8] uppercase">
                Shaadi aapki
              </p>
              <p className="font-serif text-xs italic tracking-wide text-[#DFC078]">
                Zimmedari hamari
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenEmptyHall}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#C8A355]/50 bg-transparent px-4 py-1.5 text-xs font-medium text-[#FAF3E8] transition-colors hover:border-[#C8A355] hover:bg-white/5 disabled:opacity-50"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-[#C8A355]" />
            View Empty Hall ({activeTables.length} tables)
          </button>
        </div>
      </header>
      <HeaderArchCurve />

      <div className="relative">
        {/* Floral side garlands anchored at top so they scroll naturally up out of view */}
        <PageSideGarlands />

        <main className="relative z-10 mx-auto max-w-[1200px] space-y-2 px-4 py-2 sm:px-6 xl:px-14">
        {hallEmptiedNotice && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#15803D]/35 bg-[#F2FBF8] px-4 py-2 text-xs leading-tight text-[#15803D]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                <strong>Hall emptied (0 of {totalSeats} seats occupied).</strong> Ready for your next
                wedding guest list.
              </span>
            </div>
            <button
              type="button"
              onClick={handleOpenEmptyHall}
              className="font-semibold text-[#0F766E] hover:underline"
            >
              Inspect empty tables
            </button>
          </div>
        )}

        {(error || scanError || manualError) && (
          <div
            role="alert"
            className="rounded-2xl border border-[#9F1239]/40 bg-[#FFF1F2] px-5 py-3 text-xs text-[#9F1239]"
          >
            {error || scanError || manualError}
          </div>
        )}

        {/* Unified Pavilion-Curved Editorial Reception Folio */}
        <article className="overflow-hidden rounded-[12px] border border-[#C8A355]/35 bg-[#FFFDF9] shadow-[0_12px_36px_-22px_rgba(14,26,48,0.14)]">
          {/* Showcased Shubh Vivah Pavilion Header */}
          <div className="border-b border-[#C8A355]/25 bg-[#FAF4E8]/80 px-5 py-5 sm:px-8 sm:py-6">
            <div className="flex items-center justify-between gap-4 sm:gap-6">
              <MandapSideGarland
                side="left"
                className="hidden h-20 w-16 shrink-0 -rotate-[2deg] translate-y-0.5 opacity-90 sm:block"
              />
              <div className="flex-1 text-center">
                <OmDivider className="mb-1.5 opacity-85" />
                <p className="font-ethnic text-sm font-bold tracking-[0.18em] text-[#9A6E1C] sm:text-base">
                  Shubh Vivah
                </p>
                <h2 className="mt-1 font-serif text-xl font-bold tracking-tight text-[#0E1A30] sm:text-2xl lg:text-[1.9rem]">
                  Guest Seating Arrangement
                </h2>
                <p className="mx-auto mt-1.5 max-w-xl text-xs leading-snug tracking-wide text-[#6A5A46] sm:text-sm">
                  Configure your hall tables, seats, and guest rules with warm zones, wheelchair access, and family seating
                </p>
                <ArchitecturalDivider className="mt-3 opacity-75" />
              </div>
              <MandapSideGarland
                side="right"
                className="hidden h-20 w-16 shrink-0 rotate-[1.5deg] -translate-y-0.5 opacity-85 sm:block"
              />
            </div>
          </div>

          {/* Integrated Mode Switcher & Event Name Strip */}
          <div className="flex flex-col gap-3 border-b border-[#EDE1CE] bg-[#FFFDF9] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <div
              role="tablist"
              aria-label="Guest list entry mode"
              className="inline-flex rounded-lg border border-[#DFD0B8] bg-[#F4ECDC] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'spreadsheet'}
                onClick={() => setMode('spreadsheet')}
                className={`inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-all ${
                  mode === 'spreadsheet'
                    ? 'bg-[#0E1A30] text-[#FAF3E8] shadow-xs'
                    : 'text-[#6A5A46] hover:text-[#0E1A30]'
                }`}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Upload Spreadsheet
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'manual'}
                onClick={() => setMode('manual')}
                className={`inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold transition-all ${
                  mode === 'manual'
                    ? 'bg-[#0E1A30] text-[#FAF3E8] shadow-xs'
                    : 'text-[#6A5A46] hover:text-[#0E1A30]'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                {maxManualGuests > 0 ? `Manual Entry (1–${maxManualGuests})` : 'Manual Entry (0 seats)'}
              </button>
            </div>

            <div className="flex flex-1 flex-wrap items-center justify-end gap-3">
              <div className="flex min-w-[210px] flex-1 items-center gap-2 sm:max-w-[260px]">
                <label
                  htmlFor="wedding-event-title"
                  className="shrink-0 text-[11px] font-semibold text-[#6A5A46]"
                >
                  Event:
                </label>
                <input
                  id="wedding-event-title"
                  type="text"
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="Enter wedding / event name"
                  className="w-full rounded-lg border border-[#D4C3A8] bg-[#FAF6EE] px-3.5 py-1.5 text-xs text-[#0E1A30] placeholder:text-[#9A8A76] focus:border-[#0E1A30] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex min-w-[180px] flex-1 items-center gap-2 sm:max-w-[230px]">
                <label
                  htmlFor="wedding-venue-name"
                  className="shrink-0 text-[11px] font-semibold text-[#6A5A46]"
                >
                  Venue:
                </label>
                <input
                  id="wedding-venue-name"
                  type="text"
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                  placeholder="City / Courtyard (optional)"
                  className="w-full rounded-lg border border-[#D4C3A8] bg-[#FAF6EE] px-3.5 py-1.5 text-xs text-[#0E1A30] placeholder:text-[#9A8A76] focus:border-[#0E1A30] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Dynamic Hall Size Controls (Tables x Chairs per Table) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDE1CE] bg-[#FAF4E8]/55 px-5 py-2.5 text-xs sm:px-7">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <label htmlFor="hall-table-count" className="text-[11px] font-semibold text-[#6A5A46]">
                  Tables (0–100):
                </label>
                <input
                  id="hall-table-count"
                  type="number"
                  min={0}
                  max={100}
                  value={tableCountInput}
                  onChange={(e) => handleTableCountChange(e.target.value)}
                  onBlur={() => {
                    if (tableCountInput.trim() === '') setTableCountInput('0');
                  }}
                  className="w-16 rounded-lg border border-[#D4C3A8] bg-white px-2.5 py-1 text-center text-xs font-semibold text-[#0E1A30] focus:border-[#0E1A30] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="hall-seats-per-table" className="text-[11px] font-semibold text-[#6A5A46]">
                  Chairs / Table:
                </label>
                <select
                  id="hall-seats-per-table"
                  value={seatsPerTable}
                  onChange={(e) => handleSeatsPerTableChange(e.target.value)}
                  className="rounded-lg border border-[#D4C3A8] bg-white px-3 py-1 text-xs font-semibold text-[#0E1A30] focus:border-[#0E1A30] focus:outline-none"
                >
                  {[4, 6, 8, 10, 12, 14, 16].map((n) => (
                    <option key={n} value={n}>
                      {n} chairs
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6A5A46]">
              <span>
                Hall capacity:{' '}
                <strong className="text-[#0E1A30]">
                  {activeTables.length} tables · {totalSeats} seats · {totalWcSlots} wheelchair slots
                </strong>
              </span>
              {mode === 'spreadsheet' &&
                scannedResult &&
                (scannedResult.summary.total_guests > totalSeats ||
                  scannedResult.summary.wheelchairs > totalWcSlots) && (
                <button
                  type="button"
                  onClick={() => {
                    let nextCount = recommendTableCount(scannedResult.summary.total_guests, seatsPerTable, 2);
                    while (
                      nextCount < 100 &&
                      generateHallTables({ tableCount: nextCount, seatsPerTable, baseTables: tables })
                        .filter((t) => t.wheelchair_accessible)
                        .reduce((s, t) => s + (t.max_wheelchairs || 0), 0) < scannedResult.summary.wheelchairs
                    ) {
                      nextCount = Math.min(100, nextCount + 2);
                    }
                    setTableCountInput(String(nextCount));
                  }}
                  className="rounded-full border border-[#0F766E]/40 bg-[#F2FBF8] px-2.5 py-0.5 font-semibold text-[#0F766E] hover:bg-[#E1F7F1]"
                >
                  Auto-fit Hall
                </button>
              )}
            </div>
          </div>

          {/* MODE A: SPREADSHEET UPLOAD */}
          {mode === 'spreadsheet' && (
            <div className="space-y-3 p-6 sm:p-7">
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
                className={`rounded-tl-[28px] rounded-tr-[8px] rounded-br-[28px] rounded-bl-[8px] border border-dashed p-6 text-center transition-colors sm:p-7 ${
                  dragOver
                    ? 'border-[#0F766E] bg-[#F2FBF8]'
                    : 'border-[#C8A355]/75 bg-[#FAF4E8]/65'
                }`}
              >
                <Upload className="mx-auto h-6 w-6 text-[#8A6612]" />
                <p className="mt-1.5 text-sm font-semibold text-[#0E1A30]">
                  {scanning ? 'Scanning & tracing spreadsheet...' : 'Drop your guest spreadsheet here'}
                </p>
                <p className="mt-1 text-xs text-[#6A5A46]">
                  Supports <strong>.csv</strong>, <strong>.xlsx</strong>, <strong>.tsv</strong> (columns: Guest Name,
                  Family, Side, Elder, Wheelchair, Warm Table, Dietary, Avoid Family)
                </p>

                <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
                  <label className="cursor-pointer rounded-full bg-[#C8A355] px-5 py-1.5 text-xs font-bold text-[#0E1A30] transition-colors hover:bg-[#D5B46C]">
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
                    className="rounded-full border border-[#D8C6A8] bg-white px-4 py-1.5 text-xs font-semibold text-[#0E1A30] hover:bg-[#FAF4E8]"
                  >
                    Load 18-Guest Sample CSV
                  </button>

                  <button
                    type="button"
                    onClick={handleLoad400Demo}
                    disabled={scanning || loading}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#0F766E]/45 bg-[#F2FBF8] px-4 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#E1F7F1]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Load 400-Guest Wedding Sheet
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-4 text-[11px] text-[#0F766E]">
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
                <div ref={scannedSummaryRef} className="space-y-4 scroll-mt-4 border-t border-[#EDE1CE] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-tl-[18px] rounded-tr-[6px] rounded-br-[18px] rounded-bl-[6px] border border-[#15803D]/30 bg-[#F2FBF8] px-4 py-3 text-xs">
                    <div className="space-y-1">
                      <p className="font-bold text-[#0E1A30]">
                        Traced: {scannedResult.filename} ({scannedResult.summary.total_guests} guests,{' '}
                        {scannedResult.summary.total_families} families)
                      </p>
                      <p className="text-[#6A5A46]">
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
                      className="rounded-full bg-[#C8A355] px-5 py-2 text-xs font-bold text-[#0E1A30] hover:bg-[#D5B46C] disabled:opacity-60"
                    >
                      {loading ? 'Allocating Tables...' : 'Allocate Tables & Open Seating Plan'}
                    </button>
                  </div>

                  {scannedResult.warnings?.length > 0 && (
                    <div className="rounded-xl border border-[#B45309]/30 bg-[#FFF9EB] px-3.5 py-2.5 text-[11px] text-[#0E1A30]">
                      <strong>Notes:</strong> {scannedResult.warnings.slice(0, 3).join(' · ')}
                    </div>
                  )}

                  <div className="overflow-x-auto rounded-xl border border-[#E5D8C5]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#EFE4D4] bg-[#FBF5EA] text-[#6A5A46]">
                        <tr>
                          <th className="px-3 py-2 font-semibold">ID</th>
                          <th className="px-3 py-2 font-semibold">Guest Name</th>
                          <th className="px-3 py-2 font-semibold">Family</th>
                          <th className="px-3 py-2 font-semibold">Side</th>
                          <th className="px-3 py-2 font-semibold">Needs</th>
                          <th className="px-3 py-2 font-semibold">Dietary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE4D4]">
                        {scannedResult.guests.slice(0, 12).map((g) => {
                          const tags = [];
                          if (g.age_group === 'elder') tags.push('Elder');
                          if (g.requires_wheelchair) tags.push('Wheelchair');
                          if (g.prefers_warm_table) tags.push('Warm');
                          return (
                            <tr key={g.guest_id}>
                              <td className="px-3 py-2 font-mono text-[11px] text-[#6A5A46]">
                                {g.guest_id}
                              </td>
                              <td className="px-3 py-2 font-semibold text-[#0E1A30]">{g.name}</td>
                              <td className="px-3 py-2 text-[#6A5A46]">{g.family_name}</td>
                              <td className="px-3 py-2 capitalize text-[#6A5A46]">{g.side}</td>
                              <td className="px-3 py-2 text-[#6A5A46]">
                                {tags.length > 0 ? tags.join(', ') : 'Standard'}
                              </td>
                              <td className="px-3 py-2 uppercase text-[#6A5A46]">{g.dietary}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {scannedResult.guests.length > 12 && (
                      <div className="border-t border-[#EFE4D4] bg-[#FCF9F3] px-3 py-2 text-[11px] text-[#6A5A46]">
                        Showing first 12 of {scannedResult.guests.length} traced guests.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MODE B: MANUAL ENTRY (1 TO 400 GUESTS) */}
          {mode === 'manual' && (
            <div className="space-y-4 p-5 sm:p-7">
            {/* Step 1: Select Number of Guests (1..400) */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#EFE4D4] bg-[#FDF8F0] p-4">
              <div className="space-y-1">
                <label
                  htmlFor="manual-guest-count"
                  className="block text-xs font-bold text-[#2A1810]"
                >
                  Number of Guests {maxManualGuests > 0 ? `(1 – ${maxManualGuests})` : '(0 tables configured)'}
                </label>
                <p className="text-[11px] text-[#6B5344]">
                  Select how many guests to enter manually, fill their details below, then allocate tables.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="range"
                  min={1}
                  max={Math.max(1, maxManualGuests)}
                  value={Math.min(guestCount, Math.max(1, maxManualGuests))}
                  onChange={(e) => updateGuestCount(e.target.value)}
                  disabled={maxManualGuests === 0}
                  className="w-36 accent-[#0F766E]"
                />
                <input
                  id="manual-guest-count"
                  type="number"
                  min={0}
                  max={Math.max(1, maxManualGuests)}
                  value={guestCountInput}
                  onChange={(e) => updateGuestCount(e.target.value)}
                  onBlur={() => {
                    if (guestCountInput.trim() === '' || Number.parseInt(guestCountInput, 10) <= 0) {
                      setGuestCountInput(String(guestCount));
                    }
                  }}
                  className="w-20 rounded-md border border-[#B8A690] bg-white px-2.5 py-1.5 text-center text-xs font-bold text-[#2A1810]"
                />
                <div className="flex items-center gap-1 text-[11px]">
                  {[5, 15, 50, 100, 400]
                    .filter((p) => p <= maxManualGuests)
                    .map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateGuestCount(preset)}
                      className={`rounded border px-2 py-1 font-medium ${
                        guestCount === preset
                          ? 'border-[#0F766E] bg-[#F0FDF9] text-[#0F766E]'
                          : 'border-[#E5D8C5] bg-white text-[#6B5344] hover:text-[#2A1810]'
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
                <span className="text-[#6B5344]">
                  Named: <strong className="text-[#2A1810]">{namedManualCount}</strong> /{' '}
                  <strong>{manualRows.length}</strong> guests
                </span>

                <button
                  type="button"
                  onClick={handleAutoFillEmptyManualRows}
                  disabled={loading}
                  className="inline-flex items-center gap-1 rounded-md border border-[#E5D8C5] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#FDF8F0]"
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
                  className="rounded border border-[#E5D8C5] bg-white px-2.5 py-1 text-xs font-medium disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="text-xs text-[#6B5344]">
                  Page <strong className="text-[#2A1810]">{manualPage}</strong> of {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setManualPage((p) => Math.min(totalPages, p + 1))}
                  disabled={manualPage >= totalPages}
                  className="rounded border border-[#E5D8C5] bg-white px-2.5 py-1 text-xs font-medium disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>

            {/* Manual Guest Rows Table */}
            <div className="overflow-x-auto rounded-md border border-[#E5D8C5]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EFE4D4] bg-[#FBF5EA] text-[#6B5344]">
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
                <tbody className="divide-y divide-[#EFE4D4]">
                  {visibleManualRows.map((row, localIdx) => {
                    const globalIdx = pageStart + localIdx;
                    return (
                      <tr key={globalIdx} className="hover:bg-[#FCF9F3]">
                        <td className="px-2.5 py-1.5 font-mono text-[11px] text-[#6B5344]">
                          G{String(globalIdx + 1).padStart(3, '0')}
                        </td>
                        <td className="px-2.5 py-1.5">
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => updateManualRow(globalIdx, { name: e.target.value })}
                            placeholder={`Guest ${globalIdx + 1}`}
                            className="w-40 rounded border border-[#E5D8C5] px-2 py-1 text-xs focus:border-[#0F766E] focus:outline-none"
                          />
                        </td>
                        <td className="px-2.5 py-1.5">
                          <input
                            type="text"
                            value={row.family}
                            onChange={(e) => updateManualRow(globalIdx, { family: e.target.value })}
                            placeholder="e.g. Sharma Family"
                            className="w-36 rounded border border-[#E5D8C5] px-2 py-1 text-xs focus:border-[#0F766E] focus:outline-none"
                          />
                        </td>
                        <td className="px-2.5 py-1.5">
                          <select
                            value={row.side}
                            onChange={(e) => updateManualRow(globalIdx, { side: e.target.value })}
                            className="rounded border border-[#E5D8C5] bg-white px-2 py-1 text-xs"
                          >
                            <option value="bride">Bride</option>
                            <option value="groom">Groom</option>
                          </select>
                        </td>
                        <td className="px-2.5 py-1.5">
                          <select
                            value={row.dietary}
                            onChange={(e) => updateManualRow(globalIdx, { dietary: e.target.value })}
                            className="rounded border border-[#E5D8C5] bg-white px-2 py-1 text-xs"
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
                            className="h-3.5 w-3.5 accent-[#0F766E]"
                          />
                        </td>
                        <td className="px-2.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={row.requires_wheelchair}
                            onChange={(e) =>
                              updateManualRow(globalIdx, { requires_wheelchair: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#0F766E]"
                          />
                        </td>
                        <td className="px-2.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={row.prefers_warm_table}
                            onChange={(e) =>
                              updateManualRow(globalIdx, { prefers_warm_table: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#0F766E]"
                          />
                        </td>
                        <td className="px-2.5 py-1.5">
                          <input
                            type="text"
                            value={row.avoid}
                            onChange={(e) => updateManualRow(globalIdx, { avoid: e.target.value })}
                            placeholder="Optional"
                            className="w-28 rounded border border-[#E5D8C5] px-2 py-1 text-xs focus:border-[#0F766E] focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE4D4] pt-3">
              <p className="text-[11px] text-[#6B5344]">
                Guests sharing the same <strong>Family Name</strong> are automatically seated together.
              </p>

              <button
                type="button"
                onClick={handleAllocateFromManual}
                disabled={loading}
                className="rounded-full bg-[#C8A355] px-5 py-2 text-xs font-bold text-[#0E1A30] hover:bg-[#D5B46C] disabled:opacity-60"
              >
                {loading
                  ? 'Allocating Tables...'
                  : `Allocate Tables for ${manualRows.length} ${manualRows.length === 1 ? 'Guest' : 'Guests'}`}
              </button>
            </div>
          </div>
          )}
        </article>
      </main>
      </div>
    </div>
  );
}
