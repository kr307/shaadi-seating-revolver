/**
 * Client-side constraint-aware seating solver & minimal-churn late-RSVP re-solver.
 * Mirrors the AWS Lambda / Step Functions solver contract so the UI works end-to-end
 * locally and in mock mode, while returning exact audit & churn metrics.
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

function scoreUnitPlacement(unitGuests, table, weights) {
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
    // Save warm seats for groups that actually have warm preferences or draught rules
    if (warmPrefs === 0) score -= 25;
  } else if (table.warmth_tier === 'moderate') {
    score += warmPrefs * 2;
    if (warmPrefs === 0) score += 12;
  } else {
    // Draughty table: prefer guests with zero warm preference
    score -= warmPrefs * 30;
    if (warmPrefs === 0) score += 20;
  }

  if (table.near_stage && hasElderOrVip) score += 18;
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

  // Place hardest-constrained & highest warm-density units first
  units.sort((a, b) => {
    const rank = (u) => {
      const wc = u.guests.filter((g) => g.requires_wheelchair).length;
      const draught = u.guests.filter((g) => g.avoid_draught).length;
      const warm = u.guests.filter((g) => g.prefers_warm_table).length;
      const warmRatio = warm / u.guests.length;
      return wc * 1000 + draught * 150 + warmRatio * 120 + warm * 15 + u.guests.length * 10;
    };
    return rank(b) - rank(a);
  });

  return units;
}

export function auditSolution(dataset, assignments, previousAssignments = null) {
  const allGuests = [
    ...dataset.guests,
    ...(assignments && Object.values(assignments).flat().some((id) => id === 'G401') && dataset.simulated_late_rsvp
      ? dataset.simulated_late_rsvp.guests
      : []),
  ];
  const guestMap = buildGuestMap(allGuests);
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

  const allGroups = [...dataset.constraints.keep_together_groups];
  if (guestToTable.has('G401') && dataset.simulated_late_rsvp?.keep_together_group) {
    allGroups.push(dataset.simulated_late_rsvp.keep_together_group);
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

export function solveInitialLocal(dataset) {
  const guests = dataset.guests;
  const guestMap = buildGuestMap(guests);
  const apartLookup = buildKeepApartLookup(dataset.constraints.keep_apart_pairs);
  const weights = dataset.constraints.solver_weights;

  const assignments = {};
  for (const t of dataset.tables) assignments[t.table_id] = [];

  const units = buildAtomicUnits(guests, dataset.constraints.keep_together_groups);

  for (const unit of units) {
    let bestTable = null;
    let bestScore = -Infinity;

    for (const table of dataset.tables) {
      if (!canPlaceUnitAtTable(unit.guests, table, assignments[table.table_id], guestMap, apartLookup)) {
        continue;
      }
      const sc = scoreUnitPlacement(unit.guests, table, weights);
      if (sc > bestScore) {
        bestScore = sc;
        bestTable = table;
      }
    }

    if (bestTable) {
      for (const g of unit.guests) assignments[bestTable.table_id].push(g.guest_id);
    } else {
      // Fallback: place individuals respecting hard constraints if a large group couldn't fit together
      for (const g of unit.guests) {
        const candidate = dataset.tables.find((table) =>
          canPlaceUnitAtTable([g], table, assignments[table.table_id], guestMap, apartLookup)
        );
        if (candidate) assignments[candidate.table_id].push(g.guest_id);
      }
    }
  }

  const metrics = auditSolution(dataset, assignments, null);
  return {
    event_id: dataset.event.event_id,
    status: metrics.hard_violations === 0 ? 'FEASIBLE' : 'CONFLICT',
    source: 'local-solver',
    metrics,
    assignments,
  };
}

export function solveLateRsvpLocal(dataset, previousAssignments) {
  const baseAssignments = previousAssignments
    ? structuredClone(previousAssignments)
    : solveInitialLocal(dataset).assignments;

  const late = dataset.simulated_late_rsvp;
  if (!late) {
    const metrics = auditSolution(dataset, baseAssignments, baseAssignments);
    return {
      event_id: dataset.event.event_id,
      status: 'FEASIBLE',
      source: 'local-solver',
      metrics,
      assignments: baseAssignments,
    };
  }

  const allGuests = [...dataset.guests, ...late.guests];
  const guestMap = buildGuestMap(allGuests);
  const apartLookup = buildKeepApartLookup(dataset.constraints.keep_apart_pairs);
  const lateGuests = late.guests;
  const lateSize = lateGuests.length;
  const lateWc = lateGuests.filter((g) => g.requires_wheelchair).length;
  const lateAvoidDraught = lateGuests.some((g) => g.avoid_draught);

  // 1. Check if any table can fit the entire late family directly with 0 churn!
  const directCandidates = dataset.tables
    .filter((t) => canPlaceUnitAtTable(lateGuests, t, baseAssignments[t.table_id], guestMap, apartLookup))
    .sort((a, b) => b.warmth_score - a.warmth_score);

  if (directCandidates.length > 0) {
    const target = directCandidates[0];
    baseAssignments[target.table_id].push(...lateGuests.map((g) => g.guest_id));
    const metrics = auditSolution(dataset, baseAssignments, previousAssignments);
    return {
      event_id: dataset.event.event_id,
      status: metrics.hard_violations === 0 ? 'FEASIBLE' : 'CONFLICT',
      source: 'local-solver',
      metrics,
      assignments: baseAssignments,
    };
  }

  // 2. Otherwise, pick the best target table that satisfies hard constraints for Chawla family
  // and relocate the minimum number of non-elder/flexible guests (ideally a small soft group or individuals)
  const guestGroupMap = new Map();
  for (const grp of dataset.constraints.keep_together_groups) {
    for (const gid of grp.guest_ids) guestGroupMap.set(gid, grp);
  }

  let bestPlan = null;

  for (const targetTable of dataset.tables) {
    if (lateAvoidDraught && targetTable.warmth_tier === 'draughty') continue;
    if (lateWc > 0 && (!targetTable.wheelchair_accessible || lateWc > targetTable.max_wheelchairs)) continue;
    if (lateSize > targetTable.capacity) continue;

    const currentIds = baseAssignments[targetTable.table_id];
    const freeNow = targetTable.capacity - currentIds.length;
    const needToFree = Math.max(0, lateSize - freeNow);

    // Check wheelchair slot headroom after freeing
    const currentWc = currentIds.filter((id) => guestMap.get(id)?.requires_wheelchair).length;
    const allowedWc = targetTable.wheelchair_accessible ? targetTable.max_wheelchairs : 0;

    // Group current residents by their keep_together_group (or solo) so we don't split hard families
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
            priority: grp.priority,
            wc: members.filter((id) => guestMap.get(id)?.requires_wheelchair).length,
          });
        }
      } else {
        residentUnits.push({
          ids: [gid],
          priority: 'soft',
          wc: guestMap.get(gid)?.requires_wheelchair ? 1 : 0,
        });
      }
    }

    // Prefer moving a single smallest unit that already covers needToFree, else smallest units
    residentUnits.sort((a, b) => {
      if (a.wc !== b.wc) return a.wc - b.wc;
      const aCovers = a.ids.length >= needToFree ? 0 : 1;
      const bCovers = b.ids.length >= needToFree ? 0 : 1;
      if (aCovers !== bCovers) return aCovers - bCovers;
      return a.ids.length - b.ids.length;
    });

    const candidateAssignments = structuredClone(baseAssignments);
    let freedSeats = freeNow;
    let remainingWc = currentWc;
    const movedIds = [];
    let possible = true;

    for (const unit of residentUnits) {
      const wcOk = remainingWc + lateWc <= allowedWc;
      if (freedSeats >= lateSize && wcOk) break;
      if (unit.wc === 0 && wcOk && freedSeats >= lateSize) break;

      const unitGuests = unit.ids.map((id) => guestMap.get(id)).filter(Boolean);
      const destTable = dataset.tables
        .filter((t) => t.table_id !== targetTable.table_id)
        .filter((t) => canPlaceUnitAtTable(unitGuests, t, candidateAssignments[t.table_id], guestMap, apartLookup))
        .sort((a, b) => b.warmth_score - a.warmth_score)[0];

      if (destTable) {
        candidateAssignments[targetTable.table_id] = candidateAssignments[targetTable.table_id].filter(
          (id) => !unit.ids.includes(id)
        );
        candidateAssignments[destTable.table_id].push(...unit.ids);
        freedSeats += unit.ids.length;
        remainingWc -= unit.wc;
        movedIds.push(...unit.ids);
      }
    }

    if (freedSeats < lateSize || remainingWc + lateWc > allowedWc) {
      possible = false;
    }

    if (possible) {
      candidateAssignments[targetTable.table_id].push(...lateGuests.map((g) => g.guest_id));
      const score = -movedIds.length * 100 + targetTable.warmth_score * 5 + (targetTable.near_stage ? 10 : 0);
      if (!bestPlan || score > bestPlan.score) {
        bestPlan = { score, assignments: candidateAssignments };
      }
    }

    if (needToFree === 0 && bestPlan) break;
  }

  const finalAssignments = bestPlan ? bestPlan.assignments : baseAssignments;
  const metrics = auditSolution(dataset, finalAssignments, previousAssignments);
  return {
    event_id: dataset.event.event_id,
    status: metrics.hard_violations === 0 ? 'FEASIBLE' : 'CONFLICT',
    source: 'local-solver',
    metrics,
    assignments: finalAssignments,
  };
}
