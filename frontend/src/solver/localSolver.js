/**
 * Client-side constraint-aware seating solver & minimal-churn late-RSVP re-solver.
 * Mirrors the AWS Lambda / Step Functions solver contract (including custom new_family,
 * churn_summary, added_guests, and capacity validation) so the UI works end-to-end
 * locally and in live AWS mode.
 */

function buildGuestMap(guests) {
  const map = new Map();
  for (const g of guests) {
    map.set(g.guest_id, g);
  }
  return map;
}

function buildKeepApartLookup(pairs) {
  const map = new Map();
  for (const pair of pairs) {
    if (!map.has(pair.guest_a)) map.set(pair.guest_a, []);
    if (!map.has(pair.guest_b)) map.set(pair.guest_b, []);
    map.get(pair.guest_a).push({ otherId: pair.guest_b, priority: pair.priority, reason: pair.reason, ruleId: pair.rule_id });
    map.get(pair.guest_b).push({ otherId: pair.guest_a, priority: pair.priority, reason: pair.reason, ruleId: pair.rule_id });
  }
  return map;
}

function getTableStats(table, guestIds, guestMap) {
  let wcCount = 0;
  for (const gid of guestIds) {
    if (guestMap.get(gid)?.requires_wheelchair) wcCount += 1;
  }
  return {
    occupied: guestIds.length,
    freeSeats: table.capacity - guestIds.length,
    wcCount,
    freeWcSlots: table.wheelchair_accessible ? table.max_wheelchairs - wcCount : 0,
  };
}

function canPlaceUnitAtTable(unitGuests, table, currentGuestIds, guestMap, apartLookup) {
  const stats = getTableStats(table, currentGuestIds, guestMap);
  if (unitGuests.length > stats.freeSeats) return false;

  let unitWc = 0;
  let unitAvoidDraught = false;
  for (const g of unitGuests) {
    if (g.requires_wheelchair) unitWc += 1;
    if (g.avoid_draught) unitAvoidDraught = true;
  }

  if (unitAvoidDraught && table.warmth_tier === 'draughty') return false;
  if (unitWc > 0 && (!table.wheelchair_accessible || unitWc > stats.freeWcSlots)) return false;

  const existingSet = new Set(currentGuestIds);
  for (const g of unitGuests) {
    const conflicts = apartLookup.get(g.guest_id) || [];
    for (const c of conflicts) {
      if (existingSet.has(c.otherId)) return false;
    }
  }
  return true;
}

function scoreUnitPlacement(unitGuests, table, weights, currentOccupied = 0) {
  let score = 0;
  let warmPrefs = 0;
  let hasElderOrVip = false;

  for (const g of unitGuests) {
    if (g.prefers_warm_table) warmPrefs += 1;
    if (g.role === 'grandparent' || g.role === 'vip' || g.role === 'parent') {
      hasElderOrVip = true;
    }
  }

  if (table.warmth_tier === 'warm') {
    score += warmPrefs * (weights.warm_preference_bonus || 10) * 3;
    if (warmPrefs === 0) score -= 25;
  } else if (table.warmth_tier === 'moderate') {
    score += warmPrefs * 2;
    if (warmPrefs === 0) score += 12;
  } else {
    score -= warmPrefs * 30;
    if (warmPrefs === 0) score += 20;
  }

  // Preserve wheelchair tables gently for wheelchair units & break ties toward tight fills
  const unitWc = unitGuests.filter((g) => g.requires_wheelchair).length;
  if (unitWc === 0 && table.wheelchair_accessible) score -= 4;

  if (table.preferred_table_id && unitGuests.some((g) => g.preferred_table_id === table.table_id)) {
    score += 500;
  } else if (unitGuests.some((g) => g.preferred_table_id === table.table_id)) {
    score += 500;
  }

  const cap = Math.max(1, table.capacity || 10);
  const after = currentOccupied + unitGuests.length;
  if (after === cap) score += 2;

  const wantsStage = unitGuests.some((g) => g.prefers_near_stage);
  if (table.near_stage && (hasElderOrVip || wantsStage)) {
    score += wantsStage ? 35 : 18;
  }
  score += table.warmth_score * (warmPrefs > 0 ? 1.5 : 0.3);

  return score;
}

function buildAtomicUnits(guests, keepTogetherGroups) {
  const guestMap = buildGuestMap(guests);
  const assignedToGroup = new Set();
  const units = [];

  for (const grp of keepTogetherGroups) {
    const members = grp.guest_ids.map((id) => guestMap.get(id)).filter(Boolean);
    if (members.length === 0) continue;
    for (const m of members) assignedToGroup.add(m.guest_id);
    units.push({
      unitId: grp.group_id,
      label: grp.label,
      priority: grp.priority,
      guests: members,
    });
  }

  for (const g of guests) {
    if (!assignedToGroup.has(g.guest_id)) {
      units.push({
        unitId: `SOLO_${g.guest_id}`,
        label: g.name,
        priority: 'soft',
        guests: [g],
      });
    }
  }

  units.sort((a, b) => {
    const rank = (u) => {
      const wc = u.guests.filter((g) => g.requires_wheelchair).length;
      const draught = u.guests.filter((g) => g.avoid_draught).length;
      const warm = u.guests.filter((g) => g.prefers_warm_table).length;
      const hasPrefTable = u.guests.some((g) => Boolean(g.preferred_table_id)) ? 1 : 0;
      const warmRatio = warm / u.guests.length;
      return (
        hasPrefTable * 200000 +
        (wc > 0 ? 100000 : 0) +
        wc * 1000 +
        draught * 150 +
        warmRatio * 120 +
        warm * 15 +
        u.guests.length * 10
      );
    };
    return rank(b) - rank(a);
  });

  return units;
}

function nextGuestNumber(dataset, previousAssignments = null) {
  let maxNum = 0;
  const allIds = dataset.guests.map((g) => g.guest_id);
  for (const pg of dataset.simulated_late_rsvp?.guests || []) {
    allIds.push(pg.guest_id);
  }
  if (previousAssignments) {
    for (const gids of Object.values(previousAssignments)) {
      allIds.push(...gids);
    }
  }
  for (const gid of allIds) {
    if (typeof gid === 'string' && /^G\d+$/.test(gid)) {
      maxNum = Math.max(maxNum, Number.parseInt(gid.slice(1), 10));
    }
  }
  return maxNum + 1;
}

function buildCustomLateRsvp(dataset, newFamily, previousAssignments = null) {
  const familyName = String(newFamily.family_name || 'Late RSVP Family').trim();
  const sideRaw = String(newFamily.side || 'bride').trim().toLowerCase();
  const side = sideRaw === 'groom' ? 'groom' : 'bride';

  const rawMembers = Array.isArray(newFamily.members) && newFamily.members.length > 0 ? newFamily.members : null;
  const guestCount = rawMembers
    ? rawMembers.length
    : Math.max(1, Number.parseInt(newFamily.guest_count ?? 1, 10));
  const fallbackElders = Math.max(0, Math.min(Number.parseInt(newFamily.elder_count ?? 0, 10), guestCount));
  const fallbackWc = Math.max(0, Math.min(Number.parseInt(newFamily.wheelchair_count ?? 0, 10), guestCount));
  const prefersWarm = Boolean(newFamily.prefers_warm_table);
  const avoidFamilyIds = new Set(
    (newFamily.avoid_family_ids || []).map((fid) => String(fid).trim()).filter(Boolean)
  );

  const hasMemberElder = Boolean(
    rawMembers && rawMembers.some((m) => m && typeof m === 'object' && ('is_elder' in m || 'age_group' in m))
  );
  const hasMemberWc = Boolean(
    rawMembers && rawMembers.some((m) => m && typeof m === 'object' && 'requires_wheelchair' in m)
  );

  const startNum = nextGuestNumber(dataset, previousAssignments);
  const familyId = `FAM_LATE_${startNum}`;

  const lateGuests = [];
  for (let i = 0; i < guestCount; i += 1) {
    const num = startNum + i;
    const gid = `G${String(num).padStart(3, '0')}`;
    const m = rawMembers ? rawMembers[i] : null;

    let customName = '';
    let isElder = i < fallbackElders;
    let needsWc = i < fallbackWc;
    let dietary = String(newFamily.dietary || 'veg').trim() || 'veg';
    let mWarm = prefersWarm;
    let mDraught = isElder || needsWc || prefersWarm;

    if (m && typeof m === 'object') {
      customName = String(m.name || '').trim();
      isElder = hasMemberElder
        ? Boolean(m.is_elder) || String(m.age_group || '').toLowerCase() === 'elder'
        : i < fallbackElders;
      needsWc = hasMemberWc ? Boolean(m.requires_wheelchair) : i < fallbackWc;
      dietary = String(m.dietary || newFamily.dietary || 'veg').trim() || 'veg';
      mWarm = m.prefers_warm_table !== undefined ? Boolean(m.prefers_warm_table) : prefersWarm;
      mDraught = m.avoid_draught !== undefined ? Boolean(m.avoid_draught) : isElder || needsWc || mWarm;
    } else if (typeof m === 'string') {
      customName = m.trim();
    }

    const ageGroup = isElder ? 'elder' : 'adult';
    const role = isElder ? 'grandparent' : 'relative';
    const memberTag = isElder ? `Elder ${i + 1}` : `Member ${i + 1}`;

    lateGuests.push({
      guest_id: gid,
      name: customName || `${familyName} (${memberTag})`,
      family_id: familyId,
      family_name: familyName,
      side,
      age_group: ageGroup,
      role,
      rsvp_status: 'late_rsvp',
      requires_wheelchair: needsWc,
      avoid_draught: mDraught,
      prefers_warm_table: mWarm || isElder,
      dietary,
    });
  }

  const keepTogetherGroup = {
    group_id: `KTG_${familyId}`,
    label: `${familyName} (Late RSVP)`,
    guest_ids: lateGuests.map((g) => g.guest_id),
    priority: 'hard',
  };

  const extraApartPairs = [];
  if (avoidFamilyIds.size > 0) {
    let ruleIdx = (dataset.constraints?.keep_apart_pairs?.length || 0) + 1;
    const avoidedGuests = dataset.guests.filter((g) => avoidFamilyIds.has(g.family_id));
    for (const ng of lateGuests) {
      for (const ag of avoidedGuests) {
        extraApartPairs.push({
          rule_id: `KAP_LATE_${String(ruleIdx).padStart(3, '0')}`,
          guest_a: ng.guest_id,
          guest_b: ag.guest_id,
          reason: `Late RSVP conflict: keep ${familyName} apart from ${ag.family_name || ag.family_id}.`,
          priority: 'hard',
        });
        ruleIdx += 1;
      }
    }
  }

  return { lateGuests, keepTogetherGroup, extraApartPairs };
}

function buildChurnSummary(baseAssignments, finalAssignments, lateIds, movedGuests) {
  const prevMap = new Map();
  for (const [tid, gids] of Object.entries(baseAssignments)) {
    for (const gid of gids) prevMap.set(gid, tid);
  }
  const newMap = new Map();
  for (const [tid, gids] of Object.entries(finalAssignments)) {
    for (const gid of gids) newMap.set(gid, tid);
  }

  const newGuestsSeated = lateIds.filter((gid) => newMap.has(gid)).length;
  let existingGuestsUnchanged = 0;
  for (const [gid, oldTid] of prevMap.entries()) {
    if (newMap.get(gid) === oldTid) existingGuestsUnchanged += 1;
  }

  return {
    new_guests_seated: newGuestsSeated,
    existing_guests_unchanged: existingGuestsUnchanged,
    existing_guests_moved: movedGuests.length,
    moved_details: movedGuests,
  };
}

function validateCapacityLocal(dataset, previousAssignments, lateGuests) {
  const totalCapacity = dataset.tables.reduce((sum, t) => sum + t.capacity, 0);
  const totalWcSlots = dataset.tables
    .filter((t) => t.wheelchair_accessible)
    .reduce((sum, t) => sum + (t.max_wheelchairs || 0), 0);

  const guestLookup = buildGuestMap([
    ...dataset.guests,
    ...(dataset.simulated_late_rsvp?.guests || []),
  ]);

  const seatedIds = previousAssignments
    ? new Set(Object.values(previousAssignments).flat())
    : new Set(dataset.guests.map((g) => g.guest_id));

  const currentCount = seatedIds.size;
  const incomingCount = lateGuests.length;
  const remainingSeats = Math.max(0, totalCapacity - currentCount);

  if (currentCount + incomingCount > totalCapacity) {
    throw new Error(
      `Not enough venue capacity: requested ${incomingCount} additional seat(s), but only ${remainingSeats} of ${totalCapacity} total seats remain.`
    );
  }

  let currentWc = 0;
  for (const gid of seatedIds) {
    if (guestLookup.get(gid)?.requires_wheelchair) currentWc += 1;
  }
  const incomingWc = lateGuests.filter((g) => g.requires_wheelchair).length;
  const remainingWc = Math.max(0, totalWcSlots - currentWc);

  if (incomingWc > 0 && currentWc + incomingWc > totalWcSlots) {
    throw new Error(
      `Not enough wheelchair-accessible slots: requested ${incomingWc} additional wheelchair seat(s), but only ${remainingWc} of ${totalWcSlots} total slots remain.`
    );
  }
}

export function auditSolution(dataset, assignments, previousAssignments = null, extraGuests = []) {
  const seatedSet = new Set(Object.values(assignments || {}).flat());
  const combinedGuests = new Map();
  for (const g of dataset.guests) combinedGuests.set(g.guest_id, g);
  for (const pg of dataset.simulated_late_rsvp?.guests || []) {
    if (seatedSet.has(pg.guest_id)) combinedGuests.set(pg.guest_id, pg);
  }
  for (const eg of extraGuests) combinedGuests.set(eg.guest_id, eg);

  const guestMap = combinedGuests;
  const tableMap = new Map(dataset.tables.map((t) => [t.table_id, t]));
  const guestToTable = new Map();

  let totalSeated = 0;
  let hardViolations = 0;
  let warmSatisfied = 0;
  let draughtViolations = 0;
  let wheelchairViolations = 0;
  let keepApartViolations = 0;
  let splitFamilies = 0;

  for (const [tableId, gids] of Object.entries(assignments)) {
    const table = tableMap.get(tableId);
    if (!table) continue;
    totalSeated += gids.length;
    if (gids.length > table.capacity) hardViolations += gids.length - table.capacity;

    let wcCount = 0;
    for (const gid of gids) {
      guestToTable.set(gid, tableId);
      const g = guestMap.get(gid);
      if (!g) continue;
      if (g.avoid_draught && table.warmth_tier === 'draughty') {
        draughtViolations += 1;
        hardViolations += 1;
      }
      if (g.requires_wheelchair) wcCount += 1;
      if (g.prefers_warm_table && table.warmth_tier === 'warm') {
        warmSatisfied += 1;
      }
    }

    const allowedWc = table.wheelchair_accessible ? table.max_wheelchairs : 0;
    if (wcCount > allowedWc) {
      wheelchairViolations += wcCount - allowedWc;
      hardViolations += wcCount - allowedWc;
    }
  }

  for (const pair of dataset.constraints.keep_apart_pairs) {
    const ta = guestToTable.get(pair.guest_a);
    const tb = guestToTable.get(pair.guest_b);
    if (ta && tb && ta === tb) {
      keepApartViolations += 1;
      if (pair.priority === 'hard') hardViolations += 1;
    }
  }

  const seenGroupIds = new Set();
  const allGroups = [];
  for (const grp of dataset.constraints.keep_together_groups) {
    if (!seenGroupIds.has(grp.group_id)) {
      seenGroupIds.add(grp.group_id);
      allGroups.push(grp);
    }
  }
  const lateGrp = dataset.simulated_late_rsvp?.keep_together_group;
  if (lateGrp && !seenGroupIds.has(lateGrp.group_id) && lateGrp.guest_ids.some((id) => guestToTable.has(id))) {
    allGroups.push(lateGrp);
  }
  for (const grp of allGroups) {
    const tablesUsed = new Set(grp.guest_ids.map((id) => guestToTable.get(id)).filter(Boolean));
    if (tablesUsed.size > 1) splitFamilies += 1;
  }

  const movedGuests = [];
  if (previousAssignments) {
    const prevMap = new Map();
    for (const [tid, gids] of Object.entries(previousAssignments)) {
      for (const gid of gids) prevMap.set(gid, tid);
    }
    for (const [gid, newTid] of guestToTable.entries()) {
      const oldTid = prevMap.get(gid);
      if (oldTid && oldTid !== newTid) {
        movedGuests.push({
          guest_id: gid,
          name: guestMap.get(gid)?.name || gid,
          from_table: oldTid,
          to_table: newTid,
        });
      }
    }
  }

  return {
    total_guests_seated: totalSeated,
    hard_violations: hardViolations,
    draught_violations: draughtViolations,
    wheelchair_violations: wheelchairViolations,
    keep_apart_violations: keepApartViolations,
    split_families: splitFamilies,
    warm_preferences_satisfied: warmSatisfied,
    guests_moved_from_previous: movedGuests.length,
    moved_guests: movedGuests,
  };
}

function relocateGuestToSeat(guest, tables, assignments, guestMap, apartLookup, groupedIds = new Set()) {
  // First try direct open seat
  const direct = tables
    .filter((t) => canPlaceUnitAtTable([guest], t, assignments[t.table_id], guestMap, apartLookup))
    .sort((a, b) => b.warmth_score - a.warmth_score)[0];
  if (direct) {
    assignments[direct.table_id].push(guest.guest_id);
    return true;
  }

  // BFS augmenting path (up to 3 hops) moving non-grouped residents first, then any valid resident
  const tableById = new Map(tables.map((t) => [t.table_id, t]));
  for (const allowGrouped of [false, true]) {
    const queue = [];
    const visitedTables = new Set();

    for (const table of tables) {
      if (guest.avoid_draught && table.warmth_tier === 'draughty') continue;
      if (guest.requires_wheelchair && !table.wheelchair_accessible) continue;
      const gids = assignments[table.table_id];
      if (gids.length < table.capacity) continue;

      for (const residentId of gids) {
        if (!allowGrouped && groupedIds.has(residentId)) continue;
        const resident = guestMap.get(residentId);
        if (!resident) continue;
        const withoutResident = gids.filter((id) => id !== residentId);
        if (!canPlaceUnitAtTable([guest], table, withoutResident, guestMap, apartLookup)) continue;

        queue.push({
          displaced: resident,
          fromTableId: table.table_id,
          steps: [{ guestId: guest.guest_id, fromTableId: null, toTableId: table.table_id, evictId: residentId }],
        });
        visitedTables.add(`${table.table_id}::${residentId}`);
      }
    }

    while (queue.length > 0) {
      const node = queue.shift();
      const destDirect = tables.find(
        (t) =>
          t.table_id !== node.fromTableId &&
          canPlaceUnitAtTable([node.displaced], t, assignments[t.table_id], guestMap, apartLookup)
      );
      if (destDirect) {
        // Apply augmenting chain in reverse / order
        for (const step of node.steps) {
          if (step.fromTableId) {
            assignments[step.fromTableId] = assignments[step.fromTableId].filter((id) => id !== step.guestId);
          }
          if (step.evictId) {
            assignments[step.toTableId] = assignments[step.toTableId].filter((id) => id !== step.evictId);
          }
          assignments[step.toTableId].push(step.guestId);
        }
        assignments[node.fromTableId] = assignments[node.fromTableId].filter((id) => id !== node.displaced.guest_id);
        assignments[destDirect.table_id].push(node.displaced.guest_id);
        return true;
      }

      if (node.steps.length >= 3) continue;

      for (const nextTable of tables) {
        if (nextTable.table_id === node.fromTableId) continue;
        if (node.displaced.avoid_draught && nextTable.warmth_tier === 'draughty') continue;
        if (node.displaced.requires_wheelchair && !nextTable.wheelchair_accessible) continue;
        const nextGids = assignments[nextTable.table_id];
        if (nextGids.length < nextTable.capacity) continue;

        for (const res2Id of nextGids) {
          if (!allowGrouped && groupedIds.has(res2Id)) continue;
          const visitKey = `${nextTable.table_id}::${res2Id}`;
          if (visitedTables.has(visitKey)) continue;
          if (node.steps.some((s) => s.guestId === res2Id || s.evictId === res2Id)) continue;
          const res2 = guestMap.get(res2Id);
          if (!res2) continue;
          const withoutRes2 = nextGids.filter((id) => id !== res2Id);
          if (!canPlaceUnitAtTable([node.displaced], nextTable, withoutRes2, guestMap, apartLookup)) continue;

          visitedTables.add(visitKey);
          queue.push({
            displaced: res2,
            fromTableId: nextTable.table_id,
            steps: [
              ...node.steps,
              { guestId: node.displaced.guest_id, fromTableId: node.fromTableId, toTableId: nextTable.table_id, evictId: res2Id },
            ],
          });
        }
      }
    }
    void tableById;
  }
  return false;
}

function optimizeWarmSwaps(assignments, tables, guestMap, keepTogetherGroups, apartLookup) {
  const guestToUnit = new Map();
  for (const grp of keepTogetherGroups) {
    const present = grp.guest_ids.filter((gid) => guestMap.has(gid));
    for (const gid of present) guestToUnit.set(gid, present);
  }
  for (const gid of guestMap.keys()) {
    if (!guestToUnit.has(gid)) guestToUnit.set(gid, [gid]);
  }

  const warmTables = tables.filter((t) => t.warmth_tier === 'warm');
  const otherTables = tables.filter((t) => t.warmth_tier !== 'warm');

  const tableUnits = (tid) => {
    const seen = new Set();
    const res = [];
    const current = assignments[tid] || [];
    for (const gid of current) {
      if (seen.has(gid)) continue;
      const unit = (guestToUnit.get(gid) || [gid]).filter((u) => current.includes(u));
      for (const u of unit) seen.add(u);
      res.push(unit);
    }
    return res;
  };

  let improved = true;
  let passes = 0;
  while (improved && passes < 6) {
    improved = false;
    passes += 1;
    for (const wt of warmTables) {
      for (const ot of otherTables) {
        for (const uWarm of tableUnits(wt.table_id)) {
          if (uWarm.some((gid) => guestMap.get(gid)?.preferred_table_id === wt.table_id)) continue;
          const warmInU1 = uWarm.filter((gid) => guestMap.get(gid)?.prefers_warm_table).length;
          for (const uOther of tableUnits(ot.table_id)) {
            if (uOther.some((gid) => guestMap.get(gid)?.preferred_table_id === ot.table_id)) continue;
            const warmInU2 = uOther.filter((gid) => guestMap.get(gid)?.prefers_warm_table).length;
            if (warmInU2 <= warmInU1) continue;

            const remWarm = assignments[wt.table_id].filter((gid) => !uWarm.includes(gid));
            const remOther = assignments[ot.table_id].filter((gid) => !uOther.includes(gid));
            const uWarmObjs = uWarm.map((gid) => guestMap.get(gid)).filter(Boolean);
            const uOtherObjs = uOther.map((gid) => guestMap.get(gid)).filter(Boolean);

            if (
              canPlaceUnitAtTable(uOtherObjs, wt, remWarm, guestMap, apartLookup) &&
              canPlaceUnitAtTable(uWarmObjs, ot, remOther, guestMap, apartLookup)
            ) {
              assignments[wt.table_id] = [...remWarm, ...uOther];
              assignments[ot.table_id] = [...remOther, ...uWarm];
              improved = true;
              break;
            }
          }
          if (improved) break;
        }
      }
    }
  }
}

export function solveInitialLocal(dataset) {
  const guests = dataset.guests;
  const guestMap = buildGuestMap(guests);
  const apartLookup = buildKeepApartLookup(dataset.constraints.keep_apart_pairs);
  const weights = dataset.constraints.solver_weights;

  const assignments = {};
  for (const t of dataset.tables) assignments[t.table_id] = [];

  const units = buildAtomicUnits(guests, dataset.constraints.keep_together_groups);
  const groupedIds = new Set(
    (dataset.constraints.keep_together_groups || []).flatMap((grp) => grp.guest_ids || [])
  );
  const unseated = [];

  for (const unit of units) {
    let bestTable = null;
    let bestScore = -Infinity;

    for (const table of dataset.tables) {
      if (!canPlaceUnitAtTable(unit.guests, table, assignments[table.table_id], guestMap, apartLookup)) {
        continue;
      }
      const sc = scoreUnitPlacement(unit.guests, table, weights, assignments[table.table_id].length);
      if (sc > bestScore) {
        bestScore = sc;
        bestTable = table;
      }
    }

    if (bestTable) {
      for (const g of unit.guests) assignments[bestTable.table_id].push(g.guest_id);
    } else {
      for (const g of unit.guests) {
        const candidate = dataset.tables.find((table) =>
          canPlaceUnitAtTable([g], table, assignments[table.table_id], guestMap, apartLookup)
        );
        if (candidate) {
          assignments[candidate.table_id].push(g.guest_id);
        } else {
          unseated.push(g);
        }
      }
    }
  }

  for (const g of unseated) {
    relocateGuestToSeat(g, dataset.tables, assignments, guestMap, apartLookup, groupedIds);
  }

  optimizeWarmSwaps(
    assignments,
    dataset.tables,
    guestMap,
    dataset.constraints.keep_together_groups,
    apartLookup
  );

  const metrics = auditSolution(dataset, assignments, null);
  return {
    planId: `local_${Date.now().toString(36)}`,
    event_id: dataset.event.event_id,
    status: metrics.hard_violations === 0 ? 'FEASIBLE' : 'CONFLICT',
    source: 'local-solver',
    metrics,
    assignments,
  };
}

export function solveLateRsvpLocal(dataset, previousAssignments, newFamily = null) {
  const workingDataset = structuredClone(dataset);
  const baseAssignments = previousAssignments
    ? structuredClone(previousAssignments)
    : solveInitialLocal(workingDataset).assignments;

  // Backfill preset late guests & family group if already seated before a subsequent custom family
  const existingIds = new Set(workingDataset.guests.map((g) => g.guest_id));
  const existingGroupIds = new Set(
    workingDataset.constraints.keep_together_groups.map((grp) => grp.group_id)
  );
  const seatedIds = new Set(Object.values(baseAssignments).flat());
  const presetLate = workingDataset.simulated_late_rsvp;
  if (presetLate) {
    let hasSeatedPreset = false;
    for (const pg of presetLate.guests || []) {
      if (seatedIds.has(pg.guest_id)) {
        hasSeatedPreset = true;
        if (!existingIds.has(pg.guest_id)) {
          workingDataset.guests.push(pg);
          existingIds.add(pg.guest_id);
        }
      }
    }
    if (
      hasSeatedPreset &&
      presetLate.keep_together_group &&
      !existingGroupIds.has(presetLate.keep_together_group.group_id)
    ) {
      workingDataset.constraints.keep_together_groups.push(presetLate.keep_together_group);
      existingGroupIds.add(presetLate.keep_together_group.group_id);
    }
  }

  let lateGuests = [];
  if (newFamily) {
    const built = buildCustomLateRsvp(workingDataset, newFamily, baseAssignments);
    lateGuests = built.lateGuests;
    workingDataset.constraints.keep_together_groups.push(built.keepTogetherGroup);
    workingDataset.constraints.keep_apart_pairs.push(...built.extraApartPairs);
  } else if (presetLate) {
    lateGuests = (presetLate.guests || []).filter((g) => !seatedIds.has(g.guest_id));
    if (presetLate.keep_together_group) {
      workingDataset.constraints.keep_together_groups.push(presetLate.keep_together_group);
    }
  }

  validateCapacityLocal(workingDataset, baseAssignments, lateGuests);

  if (lateGuests.length === 0) {
    const metrics = auditSolution(workingDataset, baseAssignments, baseAssignments);
    return {
      planId: `local_${Date.now().toString(36)}`,
      event_id: workingDataset.event.event_id,
      status: metrics.hard_violations === 0 ? 'FEASIBLE' : 'CONFLICT',
      source: 'local-solver',
      metrics,
      churn_summary: buildChurnSummary(baseAssignments, baseAssignments, [], metrics.moved_guests),
      added_guests: [],
      assignments: baseAssignments,
    };
  }

  const allGuests = [...workingDataset.guests, ...lateGuests];
  const guestMap = buildGuestMap(allGuests);
  const apartLookup = buildKeepApartLookup(workingDataset.constraints.keep_apart_pairs);
  const lateIds = lateGuests.map((g) => g.guest_id);
  const lateSize = lateGuests.length;
  const lateWc = lateGuests.filter((g) => g.requires_wheelchair).length;
  const lateAvoidDraught = lateGuests.some((g) => g.avoid_draught);
  const lateConflictTargets = new Set(
    lateIds.flatMap((gid) => (apartLookup.get(gid) || []).map((c) => c.otherId))
  );

  // Pass 1: Direct placement (0 existing guests moved)
  const directCandidates = workingDataset.tables
    .filter((t) => canPlaceUnitAtTable(lateGuests, t, baseAssignments[t.table_id], guestMap, apartLookup))
    .sort((a, b) => b.warmth_score - a.warmth_score);

  if (directCandidates.length > 0) {
    const target = directCandidates[0];
    const finalAssignments = structuredClone(baseAssignments);
    finalAssignments[target.table_id].push(...lateIds);
    const metrics = auditSolution(workingDataset, finalAssignments, baseAssignments, lateGuests);
    return {
      planId: `local_${Date.now().toString(36)}`,
      event_id: workingDataset.event.event_id,
      status: metrics.hard_violations === 0 ? 'FEASIBLE' : 'CONFLICT',
      source: 'local-solver',
      metrics,
      churn_summary: buildChurnSummary(baseAssignments, finalAssignments, lateIds, metrics.moved_guests),
      added_guests: lateGuests,
      assignments: finalAssignments,
    };
  }

  // Pass 2: Minimal-churn single-table eviction
  const guestGroupMap = new Map();
  for (const grp of workingDataset.constraints.keep_together_groups) {
    for (const gid of grp.guest_ids) guestGroupMap.set(gid, grp);
  }

  let bestPlan = null;

  for (const targetTable of workingDataset.tables) {
    if (lateAvoidDraught && targetTable.warmth_tier === 'draughty') continue;
    if (lateWc > 0 && (!targetTable.wheelchair_accessible || lateWc > targetTable.max_wheelchairs)) continue;
    if (lateSize > targetTable.capacity) continue;

    const currentIds = baseAssignments[targetTable.table_id];
    const freeNow = targetTable.capacity - currentIds.length;
    const needToFree = Math.max(0, lateSize - freeNow);

    const residentUnits = [];
    const seenGrp = new Set();
    for (const gid of currentIds) {
      const grp = guestGroupMap.get(gid);
      if (grp) {
        if (!seenGrp.has(grp.group_id)) {
          seenGrp.add(grp.group_id);
          const members = grp.guest_ids.filter((id) => currentIds.includes(id));
          residentUnits.push({
            ids: members,
            wc: members.filter((id) => guestMap.get(id)?.requires_wheelchair).length,
            conflictsWithLate: members.some((id) => lateConflictTargets.has(id)),
          });
        }
      } else {
        residentUnits.push({
          ids: [gid],
          wc: guestMap.get(gid)?.requires_wheelchair ? 1 : 0,
          conflictsWithLate: lateConflictTargets.has(gid),
        });
      }
    }

    residentUnits.sort((a, b) => {
      if (a.conflictsWithLate !== b.conflictsWithLate) return a.conflictsWithLate ? -1 : 1;
      if (a.wc !== b.wc) return a.wc - b.wc;
      const aCovers = a.ids.length >= needToFree ? 0 : 1;
      const bCovers = b.ids.length >= needToFree ? 0 : 1;
      if (aCovers !== bCovers) return aCovers - bCovers;
      return a.ids.length - b.ids.length;
    });

    const candidate = structuredClone(baseAssignments);
    let movedCount = 0;

    for (const unit of residentUnits) {
      if (canPlaceUnitAtTable(lateGuests, targetTable, candidate[targetTable.table_id], guestMap, apartLookup)) {
        break;
      }
      const unitGuests = unit.ids.map((id) => guestMap.get(id)).filter(Boolean);
      const destTable = workingDataset.tables
        .filter((t) => t.table_id !== targetTable.table_id)
        .filter((t) => canPlaceUnitAtTable(unitGuests, t, candidate[t.table_id], guestMap, apartLookup))
        .sort((a, b) => b.warmth_score - a.warmth_score)[0];

      if (destTable) {
        candidate[targetTable.table_id] = candidate[targetTable.table_id].filter((id) => !unit.ids.includes(id));
        candidate[destTable.table_id].push(...unit.ids);
        movedCount += unit.ids.length;
      }
    }

    if (canPlaceUnitAtTable(lateGuests, targetTable, candidate[targetTable.table_id], guestMap, apartLookup)) {
      candidate[targetTable.table_id].push(...lateIds);
      const score = -movedCount * 100 + targetTable.warmth_score * 5 + (targetTable.near_stage ? 10 : 0);
      if (!bestPlan || score > bestPlan.score) {
        bestPlan = { score, assignments: candidate };
      }
    }
  }

  // Pass 3: Split fallback with augmenting relocation for large or tightly constrained custom families
  let finalAssignments = bestPlan ? bestPlan.assignments : null;
  if (!finalAssignments) {
    finalAssignments = structuredClone(baseAssignments);
    const groupedIds = new Set(
      (workingDataset.constraints.keep_together_groups || []).flatMap((grp) => grp.guest_ids || [])
    );
    const stillUnseated = [];
    for (const g of lateGuests) {
      const validTables = workingDataset.tables
        .filter((t) => canPlaceUnitAtTable([g], t, finalAssignments[t.table_id], guestMap, apartLookup))
        .sort((a, b) => b.warmth_score - a.warmth_score);
      if (validTables.length > 0) {
        finalAssignments[validTables[0].table_id].push(g.guest_id);
      } else {
        stillUnseated.push(g);
      }
    }
    for (const g of stillUnseated) {
      relocateGuestToSeat(g, workingDataset.tables, finalAssignments, guestMap, apartLookup, groupedIds);
    }
  }

  const metrics = auditSolution(workingDataset, finalAssignments, baseAssignments, lateGuests);
  return {
    planId: `local_${Date.now().toString(36)}`,
    event_id: workingDataset.event.event_id,
    status: metrics.hard_violations === 0 ? 'FEASIBLE' : 'CONFLICT',
    source: 'local-solver',
    metrics,
    churn_summary: buildChurnSummary(baseAssignments, finalAssignments, lateIds, metrics.moved_guests),
    added_guests: lateGuests,
    assignments: finalAssignments,
  };
}

export function auditPlanLocal(dataset, assignments) {
  const metrics = auditSolution(dataset, assignments, null, []);
  return {
    planId: `local_${Date.now().toString(36)}`,
    event_id: dataset.event.event_id,
    status: metrics.hard_violations === 0 ? 'FEASIBLE' : 'CONFLICT',
    source: 'local-solver',
    metrics,
    assignments,
  };
}
