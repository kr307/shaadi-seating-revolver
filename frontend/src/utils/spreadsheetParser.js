/**
 * Client-side CSV / TSV / XLSX guest-list parser & dataset normalizer.
 * Mirrors solver/shaadi_scan_lambda.py column aliases and normalization rules
 * so spreadsheet upload works both with AWS POST /scan and offline.
 */

const HEADER_ALIASES = {
  name: new Set([
    'name',
    'guest name',
    'guest',
    'full name',
    'member name',
    'member',
    'attendee',
    'person',
  ]),
  family: new Set([
    'family',
    'family name',
    'surname',
    'household',
    'group',
    'group name',
    'clan',
  ]),
  side: new Set(['side', 'party', 'bride groom', 'bride or groom', 'wedding side', 'host']),
  age_group: new Set(['age group', 'age', 'elder', 'is elder', 'senior', 'senior citizen']),
  wheelchair: new Set([
    'wheelchair',
    'requires wheelchair',
    'wheelchair access',
    'accessibility',
    'mobility',
    'wc',
  ]),
  warm: new Set([
    'warm',
    'prefers warm',
    'prefers warm table',
    'warm table',
    'heater',
    'avoid draught',
    'no ac',
  ]),
  stage: new Set(['stage', 'near stage', 'prefers near stage', 'front', 'vip']),
  dietary: new Set(['dietary', 'diet', 'food', 'meal', 'food preference', 'veg nonveg']),
  role: new Set(['role', 'relation', 'relationship', 'category', 'tag']),
  avoid: new Set([
    'avoid',
    'avoid family',
    'avoid families',
    'keep apart',
    'keep apart from',
    'conflict',
    'do not seat with',
  ]),
  preferred_table: new Set([
    'preferred table',
    'preferred table id',
    'table',
    'table preference',
    'table id',
  ]),
};

const TRUTHY_VALUES = new Set(['yes', 'y', 'true', '1', 'checked', 'selected', 'x', 'elder', 'senior']);

function normHeader(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseBool(val) {
  return TRUTHY_VALUES.has(String(val || '').trim().toLowerCase());
}

export function parseCsvRows(text) {
  const cleaned = String(text || '').replace(/^\uFEFF/, '');
  const firstLine = cleaned.split(/\r?\n/)[0] || '';
  const candidates = [',', ';', '\t', '|'];
  let delimiter = ',';
  let bestCount = 0;
  for (const d of candidates) {
    const count = firstLine.split(d).length - 1;
    if (count > bestCount) {
      bestCount = count;
      delimiter = d;
    }
  }

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function colLettersToIndex(ref) {
  const letters = String(ref || '').replace(/[^A-Za-z]/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

async function readZipEntries(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Locate End of Central Directory (EOCD: 0x06054b50)
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid .xlsx archive (missing ZIP directory).');
  }

  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const entries = new Map();
  let offset = cdOffset;
  const decoder = new TextDecoder('utf-8');

  for (let i = 0; i < totalEntries; i += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const compression = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;

    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compSize);

    entries.set(name, { compression, compressed });
  }

  async function readTextEntry(name) {
    const entry = entries.get(name);
    if (!entry) return null;
    if (entry.compression === 0) {
      return decoder.decode(entry.compressed);
    }
    if (entry.compression === 8) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('Browser does not support DecompressionStream for .xlsx files. Please upload .csv or connect AWS /scan.');
      }
      const stream = new Blob([entry.compressed])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'));
      const decompressedBuffer = await new Response(stream).arrayBuffer();
      return decoder.decode(decompressedBuffer);
    }
    throw new Error(`Unsupported .xlsx compression method (${entry.compression}).`);
  }

  return { names: [...entries.keys()], readTextEntry };
}

export async function parseXlsxRows(arrayBuffer) {
  const zip = await readZipEntries(arrayBuffer);
  const parser = new DOMParser();

  const sharedStrings = [];
  const ssXml = await zip.readTextEntry('xl/sharedStrings.xml');
  if (ssXml) {
    const ssDoc = parser.parseFromString(ssXml, 'application/xml');
    const siList = ssDoc.getElementsByTagName('si');
    for (let i = 0; i < siList.length; i += 1) {
      const tList = siList[i].getElementsByTagName('t');
      let text = '';
      for (let j = 0; j < tList.length; j += 1) {
        text += tList[j].textContent || '';
      }
      sharedStrings.push(text);
    }
  }

  const sheetName = zip.names
    .filter((n) => n.startsWith('xl/worksheets/sheet') && n.endsWith('.xml'))
    .sort()[0];
  if (!sheetName) {
    throw new Error('No worksheet found inside .xlsx file.');
  }

  const sheetXml = await zip.readTextEntry(sheetName);
  const sheetDoc = parser.parseFromString(sheetXml, 'application/xml');
  const rowEls = sheetDoc.getElementsByTagName('row');
  const rows = [];

  for (let r = 0; r < rowEls.length; r += 1) {
    const cells = rowEls[r].getElementsByTagName('c');
    const cellMap = new Map();
    let maxCol = -1;

    for (let c = 0; c < cells.length; c += 1) {
      const cEl = cells[c];
      const ref = cEl.getAttribute('r') || '';
      const colIdx = ref ? colLettersToIndex(ref) : maxCol + 1;
      const cType = cEl.getAttribute('t') || '';
      let val = '';

      if (cType === 'inlineStr') {
        const tEls = cEl.getElementsByTagName('t');
        for (let k = 0; k < tEls.length; k += 1) val += tEls[k].textContent || '';
      } else {
        const vEl = cEl.getElementsByTagName('v')[0];
        if (vEl && vEl.textContent != null) {
          const rawV = vEl.textContent.trim();
          if (cType === 's' && /^\d+$/.test(rawV)) {
            val = sharedStrings[Number.parseInt(rawV, 10)] || '';
          } else if (cType === 'b') {
            val = rawV === '1' ? 'true' : 'false';
          } else {
            val = rawV;
          }
        }
      }

      cellMap.set(colIdx, val.trim());
      if (colIdx > maxCol) maxCol = colIdx;
    }

    if (maxCol >= 0) {
      const rowArr = Array.from({ length: maxCol + 1 }, (_, i) => cellMap.get(i) || '');
      if (rowArr.some((cell) => cell.length > 0)) rows.push(rowArr);
    }
  }

  return rows;
}

function mapColumns(headers) {
  const colMap = {};
  headers.forEach((rawH, idx) => {
    const nh = normHeader(rawH);
    if (!nh) return;
    for (const [canonical, aliases] of Object.entries(HEADER_ALIASES)) {
      if (canonical in colMap) continue;
      if (
        aliases.has(nh) ||
        [...aliases].some((alias) => alias.length >= 4 && nh.includes(alias))
      ) {
        colMap[canonical] = idx;
        break;
      }
    }
  });
  return colMap;
}

export function normalizeRowsToScannedDataset(rows, sourceType = 'csv', filename = 'guests.csv') {
  if (!rows || rows.length === 0) {
    throw new Error('No rows could be extracted from the uploaded spreadsheet.');
  }

  let headerIdx = 0;
  let colMap = {};
  for (let i = 0; i < Math.min(5, rows.length); i += 1) {
    const candidate = mapColumns(rows[i]);
    if ('name' in candidate || Object.keys(candidate).length >= 2) {
      headerIdx = i;
      colMap = candidate;
      break;
    }
  }

  const warnings = [];
  let headers;
  let dataRows;
  if (Object.keys(colMap).length > 0) {
    headers = rows[headerIdx];
    dataRows = rows.slice(headerIdx + 1);
  } else {
    headers = ['Name', 'Family', 'Side', 'Age Group', 'Wheelchair', 'Warm', 'Dietary', 'Avoid'];
    colMap = {
      name: 0,
      family: 1,
      side: 2,
      age_group: 3,
      wheelchair: 4,
      warm: 5,
      dietary: 6,
      avoid: 7,
    };
    dataRows = rows;
    warnings.push(
      'No header row detected; assumed column order (Name, Family, Side, Age Group, Wheelchair, Warm, Dietary, Avoid).'
    );
  }

  const getCell = (row, key) => {
    const idx = colMap[key];
    if (idx === undefined || idx >= row.length) return '';
    return String(row[idx] || '').trim();
  };

  const guests = [];
  const familyNameToId = new Map();
  const familyIdToGuests = new Map();
  const rawAvoidLinks = [];

  let famCounter = 1;
  let guestCounter = 1;

  dataRows.forEach((row, idx) => {
    const rowNum = headerIdx + 2 + idx;
    const name = getCell(row, 'name');
    if (!name) {
      warnings.push(`Row ${rowNum}: skipped because guest name was blank.`);
      return;
    }

    let rawFamily = getCell(row, 'family');
    if (!rawFamily) {
      const parts = name.split(/\s+/);
      rawFamily = parts.length > 1 ? `${parts[parts.length - 1]} Family` : `${name} Group`;
    }

    const famKey = rawFamily.toLowerCase();
    if (!familyNameToId.has(famKey)) {
      familyNameToId.set(famKey, `FAM_IMP_${String(famCounter).padStart(3, '0')}`);
      famCounter += 1;
    }
    const familyId = familyNameToId.get(famKey);

    const rawSide = getCell(row, 'side').toLowerCase();
    const side = rawSide.includes('groom') || rawSide === 'g' ? 'groom' : 'bride';

    const rawAge = getCell(row, 'age_group').toLowerCase();
    let isElder = false;
    if (/^\d+$/.test(rawAge)) {
      isElder = Number.parseInt(rawAge, 10) >= 60;
    } else if (['elder', 'senior', 'grand', 'yes', 'y', 'true', '1'].some((t) => rawAge.includes(t))) {
      isElder = true;
    }
    const ageGroup = isElder
      ? 'elder'
      : rawAge.includes('child') || rawAge.includes('kid')
        ? 'child'
        : 'adult';

    const needsWc = parseBool(getCell(row, 'wheelchair'));
    const prefersWarm = parseBool(getCell(row, 'warm')) || isElder;
    const prefersStage = parseBool(getCell(row, 'stage'));
    const avoidDraught = isElder || ageGroup === 'child' || needsWc;

    const rawRole = getCell(row, 'role').toLowerCase();
    let role = 'relative';
    if (['grandparent', 'parent', 'vip', 'friend', 'relative'].includes(rawRole)) {
      role = rawRole;
    } else if (prefersStage) {
      role = 'vip';
    } else if (isElder) {
      role = 'grandparent';
    }

    const dietaryRaw = getCell(row, 'dietary').toLowerCase();
    const dietary = dietaryRaw.includes('non')
      ? 'non_veg'
      : dietaryRaw.includes('jain')
        ? 'jain'
        : dietaryRaw.includes('vegan')
          ? 'vegan'
          : 'veg';

    const prefTable = getCell(row, 'preferred_table').toUpperCase();

    const guestId = `G${String(guestCounter).padStart(3, '0')}`;
    guestCounter += 1;

    const guestObj = {
      guest_id: guestId,
      name,
      family_id: familyId,
      family_name: rawFamily,
      side,
      age_group: ageGroup,
      role,
      rsvp_status: 'confirmed',
      requires_wheelchair: needsWc,
      avoid_draught: avoidDraught,
      prefers_warm_table: prefersWarm,
      prefers_near_stage: prefersStage,
      dietary,
    };
    if (prefTable) guestObj.preferred_table_id = prefTable;

    guests.push(guestObj);
    if (!familyIdToGuests.has(familyId)) familyIdToGuests.set(familyId, []);
    familyIdToGuests.get(familyId).push(guestId);

    const avoidRaw = getCell(row, 'avoid');
    if (avoidRaw && !['none', 'no', 'n/a', 'na', '-'].includes(avoidRaw.toLowerCase())) {
      for (const target of avoidRaw.split(/[;,/|]+/)) {
        const cleanedT = target.trim();
        if (cleanedT) rawAvoidLinks.push([guestId, familyId, rawFamily, cleanedT]);
      }
    }
  });

  if (guests.length === 0) {
    throw new Error('File was parsed, but zero valid guest rows were found.');
  }

  const keepTogetherGroups = [];
  for (const [fid, gids] of familyIdToGuests.entries()) {
    if (gids.length > 1) {
      keepTogetherGroups.push({
        group_id: `KTG_${fid}`,
        label: guests.find((g) => g.family_id === fid)?.family_name || fid,
        guest_ids: gids,
        priority: 'hard',
      });
    }
  }

  const stripFamilySuffix = (txt) =>
    txt.toLowerCase().replace(/\b(family|group|clan)\b/g, ' ').replace(/\s+/g, ' ').trim();

  const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const keepApartPairs = [];
  const seenPairs = new Set();
  let ruleIdx = 1;

  for (const [srcGid, srcFamId, srcFamName, targetText] of rawAvoidLinks) {
    const tLow = targetText.toLowerCase().trim();
    const tCore = stripFamilySuffix(tLow);

    // 1. Exact match (full name or core without 'family'/'group'/'clan')
    let matchedFids = [];
    for (const [fnameLow, fid] of familyNameToId.entries()) {
      if (fid === srcFamId) continue;
      if (tLow === fnameLow || (tCore && tCore === stripFamilySuffix(fnameLow))) {
        matchedFids.push(fid);
      }
    }

    // 2. Fallback: whole-word token boundary match (prevents 'ram' matching 'vikram')
    if (matchedFids.length === 0 && tCore.length >= 2) {
      const re = new RegExp(`(^|\\b)${escapeRegex(tCore)}(\\b|$)`, 'i');
      for (const [fnameLow, fid] of familyNameToId.entries()) {
        if (fid === srcFamId) continue;
        if (re.test(stripFamilySuffix(fnameLow)) || re.test(fnameLow)) {
          matchedFids.push(fid);
        }
      }
    }
    if (matchedFids.length === 0) {
      warnings.push(
        `Keep-apart target '${targetText}' (for ${srcFamName}) did not match any imported family.`
      );
      continue;
    }
    for (const targetFid of matchedFids) {
      for (const otherGid of familyIdToGuests.get(targetFid) || []) {
        if (otherGid === srcGid) continue;
        const pairKey = [srcGid, otherGid].sort().join('::');
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        const [ga, gb] = [srcGid, otherGid].sort();
        keepApartPairs.push({
          rule_id: `KAP_IMP_${String(ruleIdx).padStart(3, '0')}`,
          guest_a: ga,
          guest_b: gb,
          reason: `Imported conflict: keep ${srcFamName} apart from ${targetText}.`,
          priority: 'hard',
        });
        ruleIdx += 1;
      }
    }
  }

  return {
    source_type: sourceType,
    filename,
    headers_detected: headers,
    mapped_columns: colMap,
    summary: {
      total_guests: guests.length,
      total_families: familyIdToGuests.size,
      elders: guests.filter((g) => g.age_group === 'elder').length,
      wheelchairs: guests.filter((g) => g.requires_wheelchair).length,
      warm_preferences: guests.filter((g) => g.prefers_warm_table).length,
      keep_together_groups: keepTogetherGroups.length,
      keep_apart_pairs: keepApartPairs.length,
    },
    warnings,
    guests,
    constraints: {
      keep_together_groups: keepTogetherGroups,
      keep_apart_pairs: keepApartPairs,
      solver_weights: {
        warm_preference_bonus: 10,
        draught_violation_penalty: 1000,
        wheelchair_violation_penalty: 1000,
        keep_apart_violation_penalty: 1000,
        split_family_penalty: 200,
        seat_churn_penalty: 25,
      },
    },
  };
}

export async function parseSpreadsheetFileLocally(file) {
  const filename = file.name || 'guests.csv';
  const ext = filename.includes('.') ? filename.split('.').pop().toLowerCase() : 'csv';

  if (ext === 'xlsx') {
    const buffer = await file.arrayBuffer();
    const rows = await parseXlsxRows(buffer);
    return normalizeRowsToScannedDataset(rows, 'xlsx', filename);
  }
  if (['csv', 'tsv', 'txt'].includes(ext)) {
    const text = await file.text();
    const rows = parseCsvRows(text);
    return normalizeRowsToScannedDataset(rows, 'csv', filename);
  }
  throw new Error(
    `Unsupported file type '.${ext}'. Upload a .csv or .xlsx spreadsheet.`
  );
}

export function buildDatasetFromManualRows(
  manualRows,
  baseTables,
  eventTitle = 'Custom Wedding Reception',
  venueName = ''
) {
  const normalizedRows = [
    ['Guest Name', 'Family', 'Side', 'Elder', 'Wheelchair', 'Warm Table', 'Dietary', 'Avoid Family'],
    ...manualRows.map((r, idx) => [
      (r.name || '').trim() || `Guest ${idx + 1}`,
      (r.family || '').trim() || `Family ${Math.floor(idx / 4) + 1}`,
      r.side === 'groom' ? 'Groom' : 'Bride',
      r.is_elder ? 'Yes' : 'No',
      r.requires_wheelchair ? 'Yes' : 'No',
      r.prefers_warm_table ? 'Yes' : 'No',
      r.dietary || 'Veg',
      r.avoid || '',
    ]),
  ];

  const scanned = normalizeRowsToScannedDataset(normalizedRows, 'manual', 'manual-entry');
  return buildFullDatasetFromScan(scanned, baseTables, eventTitle, venueName);
}

export function buildFullDatasetFromScan(
  scanned,
  baseTables,
  eventTitle = 'Wedding Reception',
  venueName = ''
) {
  const totalSeats = baseTables.reduce((sum, t) => sum + t.capacity, 0);
  const totalWcSlots = baseTables
    .filter((t) => t.wheelchair_accessible)
    .reduce((sum, t) => sum + (t.max_wheelchairs || 0), 0);

  if (scanned.guests.length > totalSeats) {
    throw new Error(
      `Hall capacity exceeded: ${scanned.guests.length} guests entered, but the venue only has ${totalSeats} total seats.`
    );
  }
  const wcCount = scanned.guests.filter((g) => g.requires_wheelchair).length;
  if (wcCount > totalWcSlots) {
    throw new Error(
      `Wheelchair capacity exceeded: ${wcCount} wheelchair guests entered, but the venue has ${totalWcSlots} wheelchair slots.`
    );
  }

  return {
    schema_version: '1.0.0',
    event: {
      event_id: `WED_${Date.now().toString(36).toUpperCase()}`,
      title: eventTitle.trim() || 'Wedding Reception',
      season: 'winter',
      venue_name: (venueName || '').trim() || 'Royal Courtyard & Shamiyana Grounds',
      total_guests: scanned.guests.length,
    },
    tables: baseTables,
    guests: scanned.guests,
    constraints: scanned.constraints,
  };
}

export function generateCsvFromDataset(dataset) {
  const guestById = new Map(dataset.guests.map((g) => [g.guest_id, g]));
  const apartByGuest = new Map();
  for (const pair of dataset.constraints?.keep_apart_pairs || []) {
    const ga = guestById.get(pair.guest_a);
    const gb = guestById.get(pair.guest_b);
    if (!ga || !gb) continue;
    if (!apartByGuest.has(ga.guest_id)) apartByGuest.set(ga.guest_id, new Set());
    apartByGuest.get(ga.guest_id).add(gb.family_name);
  }

  const escapeCsv = (val) => {
    const s = String(val ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };

  const lines = [
    'Guest Name,Family,Side,Elder,Wheelchair,Warm Table,Near Stage,Dietary,Avoid Family',
  ];
  for (const g of dataset.guests) {
    const avoidTargets = [...(apartByGuest.get(g.guest_id) || [])].join('; ');
    lines.push(
      [
        g.name,
        g.family_name,
        g.side === 'groom' ? 'Groom' : 'Bride',
        g.age_group === 'elder' ? 'Yes' : 'No',
        g.requires_wheelchair ? 'Yes' : 'No',
        g.prefers_warm_table ? 'Yes' : 'No',
        g.prefers_near_stage ? 'Yes' : 'No',
        g.dietary,
        avoidTargets,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  return lines.join('\n');
}
