import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Link2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import demoDataset from '../../demo_400.json';
import {
  getSavedPlan,
  isLiveBackendConfigured,
  simulateLateRsvp,
  solveSeating,
  syncPlanChanges,
} from './api';
import Floorplan2D from './components/Floorplan2D';
import IntakePage from './components/IntakePage';
import LateRsvpModal from './components/LateRsvpModal';
import OnboardingTour from './components/OnboardingTour';
import RulesView from './components/RulesView';
import TableDirectory from './components/TableDirectory';
import TableInspector from './components/TableInspector';
import { HeaderArchCurve, PageSideGarlands } from './components/WeddingDecor';
import { auditPlanLocal } from './solver/localSolver';

const LOCAL_PLAN_STORAGE_PREFIX = 'shaadi_plan_';

function createEmptyHallDataset(tables = demoDataset.tables, venueName = '') {
  return {
    schema_version: '1.0.0',
    event: {
      event_id: 'EMPTY_HALL',
      title: 'Empty Wedding Hall',
      season: 'winter',
      venue_name: (venueName || '').trim() || 'Royal Courtyard & Shamiyana Grounds',
      total_guests: 0,
    },
    tables,
    guests: [],
    constraints: {
      keep_together_groups: [],
      keep_apart_pairs: [],
      solver_weights: demoDataset.constraints.solver_weights,
    },
  };
}

function createEmptyAssignments(tables = demoDataset.tables) {
  const assignments = {};
  for (const t of tables) assignments[t.table_id] = [];
  return assignments;
}

function syncUrlPlanId(planId) {
  const nextUrl = new URL(window.location.href);
  if (planId) {
    nextUrl.searchParams.set('planId', planId);
  } else {
    nextUrl.searchParams.delete('planId');
  }
  window.history.replaceState(null, '', nextUrl.toString());
}

function saveLocalPlanSnapshot(planId, payload, baseDataset, allAddedGuests, extraPairs) {
  if (!planId) return;
  try {
    localStorage.setItem(
      `${LOCAL_PLAN_STORAGE_PREFIX}${planId}`,
      JSON.stringify({
        ...payload,
        base_dataset: baseDataset,
        added_guests: allAddedGuests,
        extra_apart_pairs: extraPairs,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadLocalPlanSnapshot(planId) {
  if (!planId) return null;
  try {
    const raw = localStorage.getItem(`${LOCAL_PLAN_STORAGE_PREFIX}${planId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function buildDatasetWithAdditions(baseDataset, guestsToAdd, extraPairs) {
  if (guestsToAdd.length === 0 && extraPairs.length === 0) {
    return baseDataset;
  }

  const baseIds = new Set(baseDataset.guests.map((g) => g.guest_id));
  const mergedGuests = [...baseDataset.guests];
  for (const g of guestsToAdd) {
    if (!baseIds.has(g.guest_id)) {
      mergedGuests.push(g);
      baseIds.add(g.guest_id);
    }
  }

  const baseGroups = baseDataset.constraints?.keep_together_groups || [];
  const existingGroupIds = new Set(baseGroups.map((grp) => grp.group_id));
  const extraGroupsMap = new Map();
  for (const g of guestsToAdd) {
    const groupId = g.family_id === 'FAM_LATE_01' ? 'KTG_FAM_LATE_01' : `KTG_${g.family_id}`;
    if (existingGroupIds.has(groupId)) continue;
    if (!extraGroupsMap.has(groupId)) {
      extraGroupsMap.set(groupId, {
        group_id: groupId,
        label: g.family_name,
        guest_ids: [],
        priority: 'hard',
      });
    }
    extraGroupsMap.get(groupId).guest_ids.push(g.guest_id);
  }

  return {
    ...baseDataset,
    event: {
      ...baseDataset.event,
      total_guests: mergedGuests.length,
    },
    guests: mergedGuests,
    constraints: {
      ...baseDataset.constraints,
      keep_together_groups: [...baseGroups, ...extraGroupsMap.values()],
      keep_apart_pairs: [
        ...(baseDataset.constraints?.keep_apart_pairs || []),
        ...extraPairs,
      ],
    },
  };
}

export default function App() {
  const [screen, setScreen] = useState('intake'); // 'intake' | 'workspace'
  const [baseDataset, setBaseDataset] = useState(() => createEmptyHallDataset());
  const [hallEmptiedNotice, setHallEmptiedNotice] = useState(false);
  const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false);

  const [solution, setSolution] = useState(null);
  const [addedGuests, setAddedGuests] = useState([]);
  const [extraApartPairs, setExtraApartPairs] = useState([]);
  const [presetApplied, setPresetApplied] = useState(false);
  const [lastRsvpInfo, setLastRsvpInfo] = useState(null);
  const [showMovedDetails, setShowMovedDetails] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [activeTab, setActiveTab] = useState('tables'); // 'tables' | 'map' | 'rules'
  const [selectedTableId, setSelectedTableId] = useState('T01');
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [filterTier, setFilterTier] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const urlPlanId = new URLSearchParams(window.location.search).get('planId');
    if (urlPlanId) {
      handleLoadSavedPlan(urlPlanId);
    }
  }, []);

  const guestMap = useMemo(() => {
    const map = new Map();
    for (const g of baseDataset.guests) map.set(g.guest_id, g);
    for (const g of baseDataset.simulated_late_rsvp?.guests || []) map.set(g.guest_id, g);
    for (const g of addedGuests) map.set(g.guest_id, g);
    return map;
  }, [baseDataset, addedGuests]);

  const tableMap = useMemo(
    () => new Map(baseDataset.tables.map((t) => [t.table_id, t])),
    [baseDataset]
  );

  const activeDataset = useMemo(
    () => buildDatasetWithAdditions(baseDataset, addedGuests, extraApartPairs),
    [baseDataset, addedGuests, extraApartPairs]
  );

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
    () => [...(baseDataset.constraints?.keep_apart_pairs || []), ...extraApartPairs],
    [baseDataset, extraApartPairs]
  );

  const guestToTable = useMemo(() => {
    const map = new Map();
    if (!solution?.assignments) return map;
    for (const [tid, gids] of Object.entries(solution.assignments)) {
      for (const gid of gids) map.set(gid, tid);
    }
    return map;
  }, [solution]);

  const customLateFamilies = useMemo(() => {
    const famMap = new Map();
    for (const g of addedGuests) {
      if (!famMap.has(g.family_id)) {
        famMap.set(g.family_id, {
          familyId: g.family_id,
          familyName: g.family_name,
          side: g.side || 'bride',
          members: [],
          tableIds: [],
        });
      }
      const entry = famMap.get(g.family_id);
      entry.members.push(g);
      const tid = guestToTable.get(g.guest_id);
      if (tid && !entry.tableIds.includes(tid)) {
        entry.tableIds.push(tid);
      }
    }
    return [...famMap.values()];
  }, [addedGuests, guestToTable]);

  const movedGuestLookup = useMemo(() => {
    const map = new Map();
    const movedList = solution?.churn_summary?.moved_details || solution?.metrics?.moved_guests || [];
    for (const item of movedList) {
      map.set(item.guest_id, item);
    }
    return map;
  }, [solution]);

  const changedTableIds = useMemo(() => {
    const set = new Set();
    const movedList = solution?.churn_summary?.moved_details || solution?.metrics?.moved_guests || [];
    for (const item of movedList) {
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
    for (const table of baseDataset.tables) {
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
  }, [searchQuery, solution, guestMap, baseDataset.tables]);

  function hydrateSavedPlan(res) {
    const resolvedBase = res.base_dataset || demoDataset;
    const hydratedAdded = Array.isArray(res.added_guests) ? res.added_guests : [];
    const hydratedPairs = Array.isArray(res.extra_apart_pairs) ? res.extra_apart_pairs : [];
    const seatedSet = new Set(Object.values(res.assignments || {}).flat());
    const presetGuests = resolvedBase.simulated_late_rsvp?.guests || [];
    const hasPreset = presetGuests.some((pg) => seatedSet.has(pg.guest_id));

    const mergedAdded = new Map(hydratedAdded.map((g) => [g.guest_id, g]));
    if (hasPreset) {
      for (const pg of presetGuests) {
        if (seatedSet.has(pg.guest_id) && !mergedAdded.has(pg.guest_id)) {
          mergedAdded.set(pg.guest_id, pg);
        }
      }
    }
    const finalAdded = [...mergedAdded.values()];

    setBaseDataset(resolvedBase);
    setSolution(res);
    setAddedGuests(finalAdded);
    setExtraApartPairs(hydratedPairs);
    setPresetApplied(hasPreset);
    setShowMovedDetails(false);
    setHallEmptiedNotice(false);
    setScreen('workspace');

    if (res.churn_summary) {
      const targetIds = new Set(finalAdded.map((g) => g.guest_id));
      const hostedTables = Object.entries(res.assignments || {})
        .filter(([, gids]) => gids.some((id) => targetIds.has(id)))
        .map(([tid]) => tid);
      if (hostedTables.length > 0) setSelectedTableId(hostedTables[0]);
      setLastRsvpInfo({
        familyName: finalAdded[0]?.family_name || 'Late-RSVP Family',
        count: res.churn_summary.new_guests_seated ?? finalAdded.length,
        tables: hostedTables,
        churnSummary: res.churn_summary,
      });
    } else {
      setLastRsvpInfo(null);
    }

    if (res.planId) {
      syncUrlPlanId(res.planId);
    }
  }

  async function handleLoadSavedPlan(planId) {
    setLoading(true);
    setError('');
    try {
      if (isLiveBackendConfigured()) {
        const res = await getSavedPlan(planId);
        hydrateSavedPlan(res);
        return;
      }

      const localSnapshot = loadLocalPlanSnapshot(planId);
      if (localSnapshot) {
        hydrateSavedPlan(localSnapshot);
        return;
      }

      throw new Error(`Saved plan '${planId}' was not found locally.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to load plan '${planId}'`);
      syncUrlPlanId(null);
      setScreen('intake');
    } finally {
      setLoading(false);
    }
  }

  async function handleAllocateDataset(targetDataset) {
    setLoading(true);
    setError('');
    try {
      const res = await solveSeating(targetDataset);
      setBaseDataset(targetDataset);
      setSolution(res);
      setAddedGuests([]);
      setExtraApartPairs([]);
      setPresetApplied(false);
      setLastRsvpInfo(null);
      setShowMovedDetails(false);
      setHallEmptiedNotice(false);
      setFilterTier('all');
      setSearchQuery('');
      setSelectedTableId(targetDataset.tables[0]?.table_id || 'T01');
      setMobileInspectorOpen(false);
      setActiveTab('tables');
      setScreen('workspace');
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (res.planId) {
        syncUrlPlanId(res.planId);
        saveLocalPlanSnapshot(res.planId, res, targetDataset, [], []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to allocate seating');
    } finally {
      setLoading(false);
    }
  }

  function handleViewEmptyHall(customTables = demoDataset.tables, customVenue = '') {
    const resolvedTables = Array.isArray(customTables) && customTables.length > 0 ? customTables : demoDataset.tables;
    const emptyDs = createEmptyHallDataset(resolvedTables, customVenue);
    const emptyAssignments = createEmptyAssignments(resolvedTables);
    const emptyAudit = auditPlanLocal(emptyDs, emptyAssignments);
    setBaseDataset(emptyDs);
    setSolution(emptyAudit);
    setAddedGuests([]);
    setExtraApartPairs([]);
    setPresetApplied(false);
    setLastRsvpInfo(null);
    setShowMovedDetails(false);
    setFilterTier('all');
    setSearchQuery('');
    setSelectedTableId(resolvedTables[0]?.table_id || 'T01');
    setMobileInspectorOpen(false);
    setActiveTab('tables');
    setScreen('workspace');
    window.scrollTo({ top: 0, behavior: 'instant' });
    syncUrlPlanId(null);
  }

  function handleConfirmEmptyHall() {
    const emptyDs = createEmptyHallDataset(baseDataset.tables, baseDataset.event?.venue_name);
    const emptyAssignments = createEmptyAssignments(baseDataset.tables);
    const emptyAudit = auditPlanLocal(emptyDs, emptyAssignments);
    setBaseDataset(emptyDs);
    setSolution(emptyAudit);
    setAddedGuests([]);
    setExtraApartPairs([]);
    setPresetApplied(false);
    setLastRsvpInfo(null);
    setShowMovedDetails(false);
    setFilterTier('all');
    setSearchQuery('');
    setError('');
    setConfirmEmptyOpen(false);
    setMobileInspectorOpen(false);
    setHallEmptiedNotice(true);
    syncUrlPlanId(null);
    setScreen('intake');
  }

  function applyLateRsvpResult(res, customFamily = null) {
    const newGuests = res.added_guests?.length
      ? res.added_guests
      : customFamily
        ? []
        : baseDataset.simulated_late_rsvp?.guests || [];

    const mergedMap = new Map(addedGuests.map((g) => [g.guest_id, g]));
    for (const g of newGuests) mergedMap.set(g.guest_id, g);
    const nextAddedGuests = [...mergedMap.values()];
    setAddedGuests(nextAddedGuests);

    let nextExtraPairs = extraApartPairs;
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
        nextExtraPairs = [...extraApartPairs, ...newPairs];
        setExtraApartPairs(nextExtraPairs);
      }
    }

    setSolution(res);
    setShowMovedDetails(false);

    if (res.planId) {
      syncUrlPlanId(res.planId);
      saveLocalPlanSnapshot(res.planId, res, baseDataset, nextAddedGuests, nextExtraPairs);
    }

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
      count: res.churn_summary?.new_guests_seated ?? newGuests.length,
      tables: hostedTables,
      churnSummary: res.churn_summary || null,
    });
  }

  async function handleSimulatePresetLateRsvp() {
    if (!solution?.assignments || presetApplied || loading || !baseDataset.simulated_late_rsvp) return;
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
    if (!solution?.assignments || loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await simulateLateRsvp(activeDataset, solution.assignments, newFamily);
      applyLateRsvpResult(res, newFamily);
      setModalOpen(false);
    } finally {
      setLoading(false);
    }
  }

  async function handleEditFamilyName(familyId, nextFamilyName) {
    if (!solution?.assignments || loading) return;
    const targetMembers = addedGuests.filter((g) => g.family_id === familyId);
    if (targetMembers.length === 0) return;

    const oldFamilyName = targetMembers[0].family_name;
    const nextAddedGuests = addedGuests.map((g) => {
      if (g.family_id !== familyId) return g;
      const defaultPrefix = `${oldFamilyName} Member `;
      const nextGuestName = g.name.startsWith(defaultPrefix)
        ? `${nextFamilyName} Member ${g.name.slice(defaultPrefix.length)}`
        : g.name;
      return {
        ...g,
        family_name: nextFamilyName,
        name: nextGuestName,
      };
    });

    const targetIds = new Set(targetMembers.map((g) => g.guest_id));
    const nextExtraPairs = extraApartPairs.map((pair) =>
      targetIds.has(pair.guest_a) || targetIds.has(pair.guest_b)
        ? { ...pair, reason: pair.reason.replace(oldFamilyName, nextFamilyName) }
        : pair
    );

    setLoading(true);
    setError('');
    try {
      const nextDataset = buildDatasetWithAdditions(baseDataset, nextAddedGuests, nextExtraPairs);
      const res = await syncPlanChanges(nextDataset, solution.assignments);
      setAddedGuests(nextAddedGuests);
      setExtraApartPairs(nextExtraPairs);
      setSolution(res);
      if (lastRsvpInfo?.familyName === oldFamilyName) {
        setLastRsvpInfo((prev) => (prev ? { ...prev, familyName: nextFamilyName } : null));
      }
      if (res.planId) {
        syncUrlPlanId(res.planId);
        saveLocalPlanSnapshot(res.planId, res, baseDataset, nextAddedGuests, nextExtraPairs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update family name');
    } finally {
      setLoading(false);
    }
  }

  async function handleEditMemberName(guestId, nextName) {
    if (!solution?.assignments || loading) return;
    const exists = addedGuests.some((g) => g.guest_id === guestId);
    if (!exists) return;

    const nextAddedGuests = addedGuests.map((g) =>
      g.guest_id === guestId ? { ...g, name: nextName } : g
    );

    setLoading(true);
    setError('');
    try {
      const nextDataset = buildDatasetWithAdditions(baseDataset, nextAddedGuests, extraApartPairs);
      const res = await syncPlanChanges(nextDataset, solution.assignments);
      setAddedGuests(nextAddedGuests);
      setSolution(res);
      if (res.planId) {
        syncUrlPlanId(res.planId);
        saveLocalPlanSnapshot(res.planId, res, baseDataset, nextAddedGuests, extraApartPairs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update member name');
    } finally {
      setLoading(false);
    }
  }

  async function removeGuestsByIds(familyId, removedIds, familyName, remainingCount) {
    const nextAddedGuests = addedGuests.filter((g) => !removedIds.has(g.guest_id));
    const nextExtraPairs = extraApartPairs.filter(
      (p) => !removedIds.has(p.guest_a) && !removedIds.has(p.guest_b)
    );

    const nextAssignments = {};
    for (const [tid, gids] of Object.entries(solution.assignments)) {
      nextAssignments[tid] = gids.filter((id) => !removedIds.has(id));
    }

    setLoading(true);
    setError('');
    try {
      const nextDataset = buildDatasetWithAdditions(baseDataset, nextAddedGuests, nextExtraPairs);
      const res = await syncPlanChanges(nextDataset, nextAssignments);
      setAddedGuests(nextAddedGuests);
      setExtraApartPairs(nextExtraPairs);
      setSolution(res);
      if (familyId === 'FAM_LATE_01' && remainingCount === 0) {
        setPresetApplied(false);
      }
      if (nextAddedGuests.length === 0) {
        setLastRsvpInfo(null);
        setShowMovedDetails(false);
        if (filterTier === 'changed') setFilterTier('all');
      } else if (lastRsvpInfo) {
        const remainingForBanner = nextAddedGuests.filter(
          (g) => g.family_name === lastRsvpInfo.familyName
        );
        if (remainingForBanner.length === 0) {
          setLastRsvpInfo(null);
          setShowMovedDetails(false);
        } else {
          const bannerIds = new Set(remainingForBanner.map((g) => g.guest_id));
          setLastRsvpInfo((prev) =>
            prev
              ? {
                  ...prev,
                  count: remainingForBanner.length,
                  tables: Object.entries(nextAssignments)
                    .filter(([, gids]) => gids.some((id) => bannerIds.has(id)))
                    .map(([tid]) => tid),
                }
              : null
          );
        }
      } else {
        setLastRsvpInfo({
          familyName,
          count: remainingCount,
          tables: Object.entries(nextAssignments)
            .filter(([, gids]) =>
              gids.some((id) =>
                nextAddedGuests.some((g) => g.guest_id === id && g.family_id === familyId)
              )
            )
            .map(([tid]) => tid),
          churnSummary: null,
        });
      }
      if (res.planId) {
        syncUrlPlanId(res.planId);
        saveLocalPlanSnapshot(res.planId, res, baseDataset, nextAddedGuests, nextExtraPairs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete guests from family');
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteFamilyMembers(familyId, countToRemove) {
    if (!solution?.assignments || loading) return;
    const familyMembers = addedGuests.filter((g) => g.family_id === familyId);
    if (familyMembers.length === 0) return;

    const clampedCount = Math.max(1, Math.min(familyMembers.length, countToRemove));
    const removedIds = new Set(
      familyMembers.slice(familyMembers.length - clampedCount).map((g) => g.guest_id)
    );
    await removeGuestsByIds(
      familyId,
      removedIds,
      familyMembers[0].family_name,
      familyMembers.length - clampedCount
    );
  }

  async function handleDeleteSingleMember(familyId, guestId) {
    if (!solution?.assignments || loading) return;
    const familyMembers = addedGuests.filter((g) => g.family_id === familyId);
    if (!familyMembers.some((g) => g.guest_id === guestId)) return;

    await removeGuestsByIds(
      familyId,
      new Set([guestId]),
      familyMembers[0].family_name,
      familyMembers.length - 1
    );
  }

  async function handleUpdateTableGuest(guestId, patch) {
    if (!solution?.assignments || loading) return;
    const inBase = baseDataset.guests.some((g) => g.guest_id === guestId);
    const inAdded = addedGuests.some((g) => g.guest_id === guestId);
    if (!inBase && !inAdded) return;

    const applyPatch = (g) => (g.guest_id === guestId ? { ...g, ...patch } : g);
    const nextBaseDataset = inBase
      ? { ...baseDataset, guests: baseDataset.guests.map(applyPatch) }
      : baseDataset;
    const nextAddedGuests = inAdded ? addedGuests.map(applyPatch) : addedGuests;

    setLoading(true);
    setError('');
    try {
      const nextDataset = buildDatasetWithAdditions(nextBaseDataset, nextAddedGuests, extraApartPairs);
      const res = await syncPlanChanges(nextDataset, solution.assignments);
      if (inBase) setBaseDataset(nextBaseDataset);
      if (inAdded) setAddedGuests(nextAddedGuests);
      setSolution(res);
      if (res.planId) {
        syncUrlPlanId(res.planId);
        saveLocalPlanSnapshot(res.planId, res, nextBaseDataset, nextAddedGuests, extraApartPairs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update guest details');
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteTableGuests(guestIdsToDelete) {
    if (!solution?.assignments || loading || !guestIdsToDelete?.length) return;
    const removedIds = new Set(guestIdsToDelete);

    const nextBaseGuests = baseDataset.guests.filter((g) => !removedIds.has(g.guest_id));
    const nextBaseGroups = (baseDataset.constraints?.keep_together_groups || [])
      .map((grp) => ({
        ...grp,
        guest_ids: (grp.guest_ids || []).filter((id) => !removedIds.has(id)),
      }))
      .filter((grp) => grp.guest_ids.length > 0);
    const nextBasePairs = (baseDataset.constraints?.keep_apart_pairs || []).filter(
      (p) => !removedIds.has(p.guest_a) && !removedIds.has(p.guest_b)
    );

    const nextBaseDataset = {
      ...baseDataset,
      event: {
        ...baseDataset.event,
        total_guests: nextBaseGuests.length,
      },
      guests: nextBaseGuests,
      constraints: {
        ...baseDataset.constraints,
        keep_together_groups: nextBaseGroups,
        keep_apart_pairs: nextBasePairs,
      },
    };

    const nextAddedGuests = addedGuests.filter((g) => !removedIds.has(g.guest_id));
    const nextExtraPairs = extraApartPairs.filter(
      (p) => !removedIds.has(p.guest_a) && !removedIds.has(p.guest_b)
    );

    const nextAssignments = {};
    for (const [tid, gids] of Object.entries(solution.assignments)) {
      nextAssignments[tid] = gids.filter((id) => !removedIds.has(id));
    }

    setLoading(true);
    setError('');
    try {
      const nextDataset = buildDatasetWithAdditions(nextBaseDataset, nextAddedGuests, nextExtraPairs);
      const res = await syncPlanChanges(nextDataset, nextAssignments);
      setBaseDataset(nextBaseDataset);
      setAddedGuests(nextAddedGuests);
      setExtraApartPairs(nextExtraPairs);
      setSolution(res);
      if (!nextAddedGuests.some((g) => g.family_id === 'FAM_LATE_01')) {
        setPresetApplied(false);
      }
      if (nextAddedGuests.length === 0) {
        setLastRsvpInfo(null);
        setShowMovedDetails(false);
        if (filterTier === 'changed') setFilterTier('all');
      } else if (lastRsvpInfo) {
        const remainingForBanner = nextAddedGuests.filter(
          (g) => g.family_name === lastRsvpInfo.familyName
        );
        if (remainingForBanner.length === 0) {
          setLastRsvpInfo(null);
          setShowMovedDetails(false);
        } else {
          const bannerIds = new Set(remainingForBanner.map((g) => g.guest_id));
          setLastRsvpInfo((prev) =>
            prev
              ? {
                  ...prev,
                  count: remainingForBanner.length,
                  tables: Object.entries(nextAssignments)
                    .filter(([, gids]) => gids.some((id) => bannerIds.has(id)))
                    .map(([tid]) => tid),
                }
              : null
          );
        }
      }
      if (res.planId) {
        syncUrlPlanId(res.planId);
        saveLocalPlanSnapshot(res.planId, res, nextBaseDataset, nextAddedGuests, nextExtraPairs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove selected guests');
    } finally {
      setLoading(false);
    }
  }

  function handleSelectTableFromView(tid) {
    setSelectedTableId(tid);
    setMobileInspectorOpen(true);
  }

  async function handleCopyShareLink() {
    if (!solution?.planId) return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setError('Could not copy link automatically. Copy the URL from your browser address bar.');
    }
  }

  if (screen === 'intake') {
    return (
      <IntakePage
        tables={baseDataset.tables?.length ? baseDataset.tables : demoDataset.tables}
        hallEmptiedNotice={hallEmptiedNotice}
        loading={loading}
        error={error}
        onClearError={() => setError('')}
        onAllocateDataset={handleAllocateDataset}
        onViewEmptyHall={handleViewEmptyHall}
      />
    );
  }

  const totalSeats = baseDataset.tables.reduce((sum, t) => sum + t.capacity, 0);
  const totalWheelchairSlots = baseDataset.tables
    .filter((t) => t.wheelchair_accessible)
    .reduce((sum, t) => sum + (t.max_wheelchairs || 0), 0);

  const seatedCount = Object.values(solution?.assignments || {}).reduce(
    (sum, gids) => sum + gids.length,
    0
  );
  let usedWheelchairSlots = 0;
  for (const gids of Object.values(solution?.assignments || {})) {
    for (const gid of gids) {
      if (guestMap.get(gid)?.requires_wheelchair) usedWheelchairSlots += 1;
    }
  }

  const hasLateChanges = addedGuests.length > 0 || presetApplied;
  const selectedTable = tableMap.get(selectedTableId) || baseDataset.tables[0] || null;
  const seatedAtSelected = selectedTable ? solution?.assignments?.[selectedTable.table_id] || [] : [];
  const metrics = solution?.metrics;
  const movedDetails =
    lastRsvpInfo?.churnSummary?.moved_details || metrics?.moved_guests || [];
  const movedCount =
    lastRsvpInfo?.churnSummary?.existing_guests_moved ??
    metrics?.guests_moved_from_previous ??
    0;

  const warmTablesCount = baseDataset.tables.filter((t) => t.warmth_tier === 'warm').length;
  const moderateTablesCount = baseDataset.tables.filter((t) => t.warmth_tier === 'moderate').length;
  const breezeTablesCount = baseDataset.tables.filter((t) => t.warmth_tier === 'draughty').length;
  const wcTablesCount = baseDataset.tables.filter((t) => t.wheelchair_accessible).length;

  return (
    <div className="relative min-h-screen overflow-x-clip bg-palace-wall text-[#1B2230]">
      {/* Bespoke Midnight Navy Header with Curved Gold Architectural Silhouette */}
      <header className="relative z-20 bg-[#0E1A30] text-[#FAF3E8]">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-4 pt-3.5 pb-2.5 sm:px-6">
          <div className="flex items-center gap-3.5">
            <img
              src="/swayamvaram-logo-header.png?v=2"
              alt="SwayamVaram"
              className="h-12 w-auto shrink-0 object-contain sm:h-14"
            />
            <div className="hidden border-l border-[#C8A355]/35 pl-3.5 sm:block">
              <p className="font-serif text-sm font-medium tracking-wide text-[#FAF3E8]">
                Shaadi aapki
              </p>
              <p className="font-serif text-xs italic tracking-wide text-[#DFC078]">
                Zimmedari hamari
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-tour="scan-btn"
              onClick={() => {
                setHallEmptiedNotice(false);
                setScreen('intake');
              }}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#C8A355]/45 bg-transparent px-3.5 py-1.5 text-xs font-medium text-[#FAF3E8] transition-colors hover:border-[#C8A355] hover:bg-white/5 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#C8A355]" />
              Import / New List
            </button>

            <button
              type="button"
              onClick={() => setConfirmEmptyOpen(true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose-300/35 bg-transparent px-3.5 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/10 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Empty Hall
            </button>

            {solution?.planId && (
              <button
                type="button"
                data-tour="share-btn"
                onClick={handleCopyShareLink}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#C8A355]/45 bg-transparent px-3.5 py-1.5 text-xs font-medium text-[#FAF3E8] transition-colors hover:border-[#C8A355] hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#34D399]" />
                    Copied Link
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5 text-[#C8A355]" />
                    Copy Shareable Plan Link
                  </>
                )}
              </button>
            )}

            {hasLateChanges && (
              <button
                type="button"
                data-tour="generate-btn"
                onClick={() => handleAllocateDataset(baseDataset)}
                disabled={loading}
                className="inline-flex items-center gap-1 rounded-full border border-[#C8A355]/45 bg-transparent px-3.5 py-1.5 text-xs font-medium text-[#FAF3E8] transition-colors hover:border-[#C8A355] hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#C8A355]" />
                {loading ? 'Working...' : `Reset (${baseDataset.guests.length})`}
              </button>
            )}

            <button
              type="button"
              data-tour="custom-rsvp-btn"
              onClick={() => setModalOpen(true)}
              disabled={loading || !solution?.assignments}
              className="inline-flex items-center gap-1 rounded-full border border-[#C8A355]/60 bg-[#182847] px-3.5 py-1.5 text-xs font-semibold text-[#FAF3E8] transition-colors hover:bg-[#22355C] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5 text-[#C8A355]" />
              Add Custom Family
            </button>

            {baseDataset.simulated_late_rsvp && (
              <button
                type="button"
                data-tour="late-rsvp-btn"
                onClick={handleSimulatePresetLateRsvp}
                disabled={loading || presetApplied}
                className="rounded-full bg-[#C8A355] px-4 py-1.5 text-xs font-bold text-[#0E1A30] transition-colors hover:bg-[#D5B46C] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading
                  ? 'Seating...'
                  : presetApplied
                    ? 'Chawla family seated'
                    : 'Simulate Late RSVP (+6 Chawla)'}
              </button>
            )}
          </div>
        </div>
      </header>
      <HeaderArchCurve />

      {/* Warm Parchment Workspace Sub-Navigation Strip */}
      <div className="relative z-10 border-b border-[#DCCBB0] bg-[#F5ECDD]/90">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2 px-4 sm:px-6 xl:px-14">
          <nav className="flex items-center gap-2 text-xs font-semibold tracking-wide">
            {[
              { id: 'tables', label: 'Seating Plan' },
              { id: 'map', label: 'Floorplan Map' },
              { id: 'rules', label: 'Rules & Conflicts' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-tour={`tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 px-3 py-2.5 transition-colors ${
                  activeTab === tab.id
                    ? 'border-[#0E1A30] text-[#0E1A30]'
                    : 'border-transparent text-[#6A5A46] hover:text-[#0E1A30]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 py-2 text-[11px] text-[#6A5A46]">
            {baseDataset.event?.title && (
              <span className="font-medium text-[#0E1A30]">
                {baseDataset.event.title}
                {baseDataset.event?.venue_name &&
                baseDataset.event.venue_name !== 'Royal Courtyard & Shamiyana Grounds'
                  ? ` · ${baseDataset.event.venue_name}`
                  : ''}
              </span>
            )}
            {solution?.planId && (
              <span>
                Plan: <strong className="font-mono text-[#0E1A30]">{solution.planId}</strong>
              </span>
            )}
            <span>
              {isLiveBackendConfigured() ? 'Connected to AWS API' : 'Local solver mode'}
            </span>
          </div>
        </div>
      </div>

      <div className="relative">
        {/* Floral side garlands anchored at top so they scroll naturally up out of view */}
        <PageSideGarlands />

        <main className="relative z-10 mx-auto max-w-[1320px] space-y-5 px-4 py-5 sm:px-6 xl:px-14">
        {/* Empty Hall Notice when viewing 0/450 empty tables */}
        {seatedCount === 0 && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#0F766E]/40 bg-[#F2FBF8] px-5 py-3 text-xs text-[#0E1A30]">
            <span>
              <strong>The hall is currently empty (0 of {totalSeats} seats occupied).</strong> Upload a
              spreadsheet or enter guests manually to allocate tables for your wedding.
            </span>
            <button
              type="button"
              onClick={() => setScreen('intake')}
              className="rounded-full bg-[#C8A355] px-4 py-1.5 font-bold text-[#0E1A30] hover:bg-[#D5B46C]"
            >
              Upload or Enter Guests
            </button>
          </section>
        )}

        {/* Unified Arched Ledger Strip (Stats + Search + Filter Rail in one calm band) */}
        <section
          data-tour="summary-bar"
          className="overflow-hidden rounded-t-[24px] rounded-b-[10px] border border-[#D8C6A8] bg-[#FFFDF9] shadow-[0_8px_24px_-16px_rgba(14,26,48,0.12)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[#6A5A46]">
              <span>
                Seated:{' '}
                <strong className="text-[#0E1A30]">
                  {metrics?.total_guests_seated ?? 0} of {totalSeats}
                </strong>{' '}
                ({baseDataset.tables.length} tables)
              </span>
              <span>
                Warm preferences met:{' '}
                <strong className="text-[#0E1A30]">{metrics?.warm_preferences_satisfied ?? 0}</strong>
              </span>
              <span>
                Rule conflicts:{' '}
                <strong className={(metrics?.hard_violations ?? 0) === 0 ? 'text-[#15803D]' : 'text-[#9F1239]'}>
                  {metrics?.hard_violations ?? 0}
                </strong>
              </span>
              {hasLateChanges && (
                <span>
                  Guests moved:{' '}
                  <strong className="text-[#0F766E]">{movedCount}</strong>
                </span>
              )}
            </div>

            {activeTab !== 'rules' && (
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#6A5A46]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search guest, family, or T01"
                  className="w-full rounded-full border border-[#D4C3A8] bg-[#FAF6EE] py-1.5 pr-3.5 pl-8.5 text-xs text-[#0E1A30] placeholder:text-[#6A5A46] focus:border-[#0E1A30] focus:bg-white focus:outline-none"
                />
              </div>
            )}
          </div>

          {activeTab !== 'rules' && (
            <div className="flex flex-wrap items-center gap-1 border-t border-[#EDE1CE] bg-[#FAF4E8]/60 px-5 text-xs">
              {[
                { id: 'all', label: `All tables (${baseDataset.tables.length})` },
                { id: 'warm', label: `Warm (${warmTablesCount})` },
                { id: 'moderate', label: `Moderate (${moderateTablesCount})` },
                { id: 'draughty', label: `Breeze (${breezeTablesCount})` },
                { id: 'wheelchair', label: `Wheelchair (${wcTablesCount})` },
                ...(hasLateChanges ? [{ id: 'changed', label: 'Changed by late RSVP' }] : []),
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilterTier(chip.id)}
                  className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                    filterTier === chip.id
                      ? 'border-[#0E1A30] font-semibold text-[#0E1A30]'
                      : 'border-transparent text-[#6A5A46] hover:text-[#0E1A30]'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}
        </section>

        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-lg border border-[#9F1239]/40 bg-[#FFF1F2] px-4 py-3 text-xs text-[#9F1239]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError('')}
              className="shrink-0 rounded p-0.5 text-[#9F1239] hover:bg-[#9F1239]/10"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Minimal-Churn Diff Banner */}
        {lastRsvpInfo && (
          <section className="rounded-2xl border border-[#C8A355]/55 bg-[#FFF9EB] px-4 py-3 text-xs text-[#0E1A30]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <strong>
                  +{lastRsvpInfo.churnSummary?.new_guests_seated ?? lastRsvpInfo.count} seated
                </strong>
                {lastRsvpInfo.churnSummary && (
                  <>
                    {' · '}
                    <strong>{lastRsvpInfo.churnSummary.existing_guests_unchanged}</strong> original
                    guests unchanged
                  </>
                )}
                {' · '}
                <strong className="text-[#0F766E]">
                  {movedCount === 0 ? '0 moved' : `Only ${movedCount} moved`}
                </strong>
                {' — '}
                <span>{lastRsvpInfo.familyName}</span>
                {lastRsvpInfo.tables.length > 0 && (
                  <>
                    {' at '}
                    {lastRsvpInfo.tables.map((tid, i) => (
                      <span key={tid}>
                        {i > 0 && ', '}
                        <button
                          type="button"
                          onClick={() => setSelectedTableId(tid)}
                          className="font-semibold text-[#0F766E] hover:underline"
                        >
                          {tid}
                        </button>
                      </span>
                    ))}
                  </>
                )}
              </p>

              <div className="flex shrink-0 items-center gap-2.5">
                {movedDetails.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowMovedDetails((prev) => !prev)}
                    className="inline-flex items-center gap-1 font-semibold text-[#0F766E] hover:underline"
                  >
                    {showMovedDetails ? (
                      <>
                        Hide moved details
                        <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        View moved details ({movedDetails.length})
                        <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setLastRsvpInfo(null);
                    setShowMovedDetails(false);
                  }}
                  aria-label="Dismiss RSVP summary"
                  className="rounded-full p-1 text-[#6A5A46] transition-colors hover:bg-[#C8A355]/20 hover:text-[#0E1A30]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {showMovedDetails && movedDetails.length > 0 && (
              <ul className="mt-2.5 grid grid-cols-1 gap-1.5 border-t border-[#B45309]/20 pt-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {movedDetails.map((m) => (
                  <li key={m.guest_id} className="text-[11px] text-[#2A1810]">
                    <span className="font-medium">{m.name}</span>:{' '}
                    <button
                      type="button"
                      onClick={() => setSelectedTableId(m.from_table)}
                      className="text-[#6B5344] hover:text-[#0F766E] hover:underline"
                    >
                      {m.from_table}
                    </button>{' '}
                    →{' '}
                    <button
                      type="button"
                      onClick={() => setSelectedTableId(m.to_table)}
                      className="font-semibold text-[#0F766E] hover:underline"
                    >
                      {m.to_table}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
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
              setMobileInspectorOpen(true);
              setActiveTab('tables');
              window.requestAnimationFrame(() => {
                document
                  .querySelector('[data-tour="table-inspector"]')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              });
            }}
          />
        ) : (
          <section data-tour="floorplan" className="grid gap-5 lg:grid-cols-12">
            <div data-tour="table-grid" className="lg:col-span-8">
              {activeTab === 'tables' ? (
                <TableDirectory
                  tables={baseDataset.tables}
                  assignments={solution?.assignments || {}}
                  guestMap={guestMap}
                  selectedTableId={selectedTable?.table_id}
                  onSelectTable={handleSelectTableFromView}
                  highlightedTableIds={highlightedTableIds}
                  changedTableIds={changedTableIds}
                  lateRsvpTableIds={lateRsvpTableIds}
                  movedGuestLookup={movedGuestLookup}
                  filterTier={filterTier}
                />
              ) : (
                <Floorplan2D
                  tables={baseDataset.tables}
                  assignments={solution?.assignments || {}}
                  selectedTableId={selectedTable?.table_id}
                  onSelectTable={handleSelectTableFromView}
                  highlightedTableIds={highlightedTableIds}
                  changedTableIds={changedTableIds}
                  lateRsvpTableIds={lateRsvpTableIds}
                  filterTier={filterTier}
                />
              )}
            </div>

            <div
              data-tour="table-inspector"
              className="lg:col-span-4 lg:sticky lg:top-4 lg:self-start"
            >
              <TableInspector
                table={selectedTable}
                seatedGuestIds={seatedAtSelected}
                guestMap={guestMap}
                guestToTable={guestToTable}
                keepApartPairs={allKeepApartPairs}
                movedGuestLookup={movedGuestLookup}
                loading={loading}
                onSelectTable={(tid) => {
                  setSelectedTableId(tid);
                  window.requestAnimationFrame(() => {
                    document
                      .querySelector('[data-tour="table-inspector"]')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  });
                }}
                onEditGuest={handleUpdateTableGuest}
                onDeleteGuests={handleDeleteTableGuests}
              />
            </div>
          </section>
        )}
      </main>
      </div>

      {/* Mobile-only Half-Page Bottom Sheet on Table Click */}
      {mobileInspectorOpen && activeTab !== 'rules' && selectedTable && (
        <div
          className="fixed inset-0 z-[45] flex items-end bg-[#0E1A30]/45 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`Table ${selectedTable.table_id} guest details`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileInspectorOpen(false);
          }}
        >
          <div className="mobile-sheet-up h-[54vh] max-h-[62vh] w-full">
            <TableInspector
              table={selectedTable}
              seatedGuestIds={seatedAtSelected}
              guestMap={guestMap}
              guestToTable={guestToTable}
              keepApartPairs={allKeepApartPairs}
              movedGuestLookup={movedGuestLookup}
              loading={loading}
              isMobileSheet
              onClose={() => setMobileInspectorOpen(false)}
              onSelectTable={handleSelectTableFromView}
              onEditGuest={handleUpdateTableGuest}
              onDeleteGuests={handleDeleteTableGuests}
            />
          </div>
        </div>
      )}

      <LateRsvpModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={handleCustomLateRsvpSubmit}
        loading={loading}
        families={existingFamilies}
        customLateFamilies={customLateFamilies}
        onEditFamilyName={handleEditFamilyName}
        onEditMemberName={handleEditMemberName}
        onDeleteFamilyMembers={handleDeleteFamilyMembers}
        onDeleteSingleMember={handleDeleteSingleMember}
        onSelectTable={setSelectedTableId}
        remainingSeats={Math.max(0, totalSeats - seatedCount)}
        totalCapacity={totalSeats}
        remainingWheelchairSlots={Math.max(0, totalWheelchairSlots - usedWheelchairSlots)}
        totalWheelchairSlots={totalWheelchairSlots}
      />

      {/* Empty Hall Confirmation Modal */}
      {confirmEmptyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1A30]/55 p-4"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setConfirmEmptyOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-md border border-[#D8C6A8] bg-[#FFFDF9] p-5 shadow-xl">
            <h2 className="font-serif text-lg font-semibold text-[#0E1A30]">Empty the Wedding Hall?</h2>
            <p className="mt-2 text-xs text-[#6B5344]">
              This will clear all <strong>{seatedCount}</strong> seated guests across the{' '}
              <strong>{baseDataset.tables.length} tables</strong> so you can reuse the hall for your
              next wedding.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmEmptyOpen(false)}
                className="rounded-sm border border-[#D8C6A8] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1B2230] hover:bg-[#FAF3E8]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmEmptyHall}
                className="rounded-sm bg-[#9F1239] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#881337]"
              >
                Empty Hall &amp; Start Next Wedding
              </button>
            </div>
          </div>
        </div>
      )}

      <OnboardingTour onEnsureTab={setActiveTab} seatedCount={seatedCount} />
    </div>
  );
}
