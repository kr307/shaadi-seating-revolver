/**
 * Dynamic banquet hall generator for SwayamVaram.
 * Builds any table count (4..100) x seats per table (4..16) across
 * Warm, Moderate, and Breeze architectural zones while staying compatible
 * with both the Python AWS Lambdas and local JavaScript solver.
 */

export function generateHallTables({ tableCount = 45, seatsPerTable = 10, baseTables = null } = {}) {
  const rawCount = Number.parseInt(String(tableCount ?? 45), 10);
  const count = Number.isNaN(rawCount) ? 45 : Math.max(0, Math.min(100, rawCount));
  if (count === 0) return [];

  const cap = Math.max(4, Math.min(16, Number.parseInt(seatsPerTable || 10, 10) || 10));

  // Preserve the exact 45x10 default table catalog when at default dimensions
  if (count === 45 && cap === 10 && Array.isArray(baseTables) && baseTables.length === 45) {
    return baseTables;
  }

  let specs;
  if (count === 1) {
    specs = [{ zone: 'indoor_core', tier: 'warm', prefix: 'Grand Hall Core', nearStage: true, baseScore: 10, wcQuota: 1, count: 1 }];
  } else if (count === 2) {
    specs = [
      { zone: 'indoor_core', tier: 'warm', prefix: 'Grand Hall Core', nearStage: true, baseScore: 10, wcQuota: 1, count: 1 },
      { zone: 'tent_center', tier: 'moderate', prefix: 'Shamiyana Center', nearStage: false, baseScore: 5, wcQuota: 0, count: 1 },
    ];
  } else if (count === 3) {
    specs = [
      { zone: 'indoor_core', tier: 'warm', prefix: 'Grand Hall Core', nearStage: true, baseScore: 10, wcQuota: 1, count: 1 },
      { zone: 'tent_center', tier: 'moderate', prefix: 'Shamiyana Center', nearStage: false, baseScore: 5, wcQuota: 0, count: 1 },
      { zone: 'entrance_draught', tier: 'draughty', prefix: 'Main Gate Breeze', nearStage: false, baseScore: 2, wcQuota: 0, count: 1 },
    ];
  } else {
    // Distribute table counts proportionally across the 5 venue zones
    const nIndoor = Math.max(1, Math.round(count * 0.22));
    const nHeater = Math.max(1, Math.round(count * 0.18));
    const nEntrance = Math.max(1, Math.round(count * 0.11));
    const nWindow = Math.max(count >= 5 ? 1 : 0, Math.round(count * 0.11));
    let nCenter = count - (nIndoor + nHeater + nEntrance + nWindow);

    let adjIndoor = nIndoor;
    let adjHeater = nHeater;
    let adjEntrance = nEntrance;
    let adjWindow = nWindow;
    while (nCenter < 1) {
      if (adjIndoor > 1) {
        adjIndoor -= 1;
        nCenter += 1;
      } else if (adjHeater > 1) {
        adjHeater -= 1;
        nCenter += 1;
      } else if (adjEntrance > 1) {
        adjEntrance -= 1;
        nCenter += 1;
      } else if (adjWindow > 0) {
        adjWindow -= 1;
        nCenter += 1;
      } else {
        break;
      }
    }

    specs = [
      { zone: 'indoor_core', tier: 'warm', prefix: 'Grand Hall Core', nearStage: true, baseScore: 10, wcQuota: Math.max(1, Math.round(adjIndoor * 0.85)), count: adjIndoor },
      { zone: 'heater_patio', tier: 'warm', prefix: 'Heater Canopy', nearStage: false, baseScore: 7, wcQuota: Math.max(0, Math.round(adjHeater * 0.35)), count: adjHeater },
      { zone: 'tent_center', tier: 'moderate', prefix: 'Shamiyana Center', nearStage: false, baseScore: 5, wcQuota: Math.max(0, Math.round(nCenter * 0.3)), count: nCenter },
      { zone: 'entrance_draught', tier: 'draughty', prefix: 'Main Gate Breeze', nearStage: false, baseScore: 2, wcQuota: 0, count: adjEntrance },
      { zone: 'window_draught', tier: 'draughty', prefix: 'Lawn Window Edge', nearStage: false, baseScore: 2, wcQuota: 0, count: adjWindow },
    ];
  }

  const padLen = count >= 100 ? 3 : 2;
  const maxWcPerTable = cap >= 12 ? 3 : cap >= 6 ? 2 : 1;
  const tables = [];
  let globalIdx = 1;

  for (const spec of specs) {
    for (let i = 0; i < spec.count; i += 1) {
      const tid = `T${String(globalIdx).padStart(padLen, '0')}`;
      const isWc = i < spec.wcQuota;
      const warmthOffset = spec.count > 1 ? Math.round((1 - i / (spec.count - 1)) * 1) : 0;
      tables.push({
        table_id: tid,
        label: `${spec.prefix} ${i + 1}`,
        zone: spec.zone,
        warmth_tier: spec.tier,
        warmth_score: Math.max(1, Math.min(10, spec.baseScore - (i % 2) + warmthOffset)),
        capacity: cap,
        wheelchair_accessible: isWc,
        max_wheelchairs: isWc ? maxWcPerTable : 0,
        near_stage: spec.nearStage,
        x: 150 + (i % 5) * 145,
        y: 150 + Math.floor((globalIdx - 1) / 5) * 100,
      });
      globalIdx += 1;
    }
  }

  return tables;
}

export function recommendTableCount(guestCount, seatsPerTable = 10, extraBufferTables = 1) {
  const cap = Math.max(4, seatsPerTable || 10);
  const needed = Math.ceil(Math.max(1, guestCount) / cap) + extraBufferTables;
  return Math.max(1, Math.min(100, needed));
}
