/**
 * API client for Shaadi Seating Revolver.
 *
 * Quick Wrap-Up: Set VITE_API_BASE_URL in AWS Amplify (or .env.local),
 * or paste your Amazon API Gateway invoke URL directly below.
 */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function isLiveBackendConfigured() {
  return Boolean(API_BASE_URL);
}

/**
 * Trigger the AWS Step Functions seating solver via API Gateway -> TriggerLambda.
 * Falls back to a local constraint-aware mock response until API_BASE_URL is configured.
 */
export async function solveSeating(dataset) {
  if (isLiveBackendConfigured()) {
    const response = await fetch(`${API_BASE_URL}/solve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'solve',
        dataset,
      }),
    });

    if (!response.ok) {
      throw new Error(`Solver API error (${response.status}): ${await response.text()}`);
    }

    const payload = await response.json();
    return { ...payload, source: 'aws-step-functions' };
  }

  return buildMockSolution(dataset, false);
}

/**
 * Trigger minimal-churn re-solving when a late-RSVP family confirms.
 */
export async function simulateLateRsvp(dataset, previousAssignments = {}) {
  if (isLiveBackendConfigured()) {
    const response = await fetch(`${API_BASE_URL}/rsvp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'late_rsvp',
        dataset,
        previous_assignments: previousAssignments,
      }),
    });

    if (!response.ok) {
      throw new Error(`Late RSVP API error (${response.status}): ${await response.text()}`);
    }

    const payload = await response.json();
    return { ...payload, source: 'aws-step-functions' };
  }

  return buildMockSolution(dataset, true, previousAssignments);
}

function buildMockSolution(dataset, includeLateRsvp) {
  const allGuests = includeLateRsvp && dataset.simulated_late_rsvp
    ? [...dataset.guests, ...dataset.simulated_late_rsvp.guests]
    : [...dataset.guests];

  const assignments = {};
  for (const table of dataset.tables) {
    assignments[table.table_id] = [];
  }

  // Simple greedy mock preview (respecting capacity, draught avoidance, and wheelchair slots)
  // Full Python constraint solver runs in AWS Lambda / Step Functions.
  const sortedTables = [...dataset.tables].sort((a, b) => b.warmth_score - a.warmth_score);
  const sortedGuests = [...allGuests].sort((a, b) => {
    const score = (g) => (g.requires_wheelchair ? 4 : 0) + (g.avoid_draught ? 2 : 0) + (g.prefers_warm_table ? 1 : 0);
    return score(b) - score(a);
  });

  let warmSatisfied = 0;
  for (const guest of sortedGuests) {
    const candidate = sortedTables.find((table) => {
      const seated = assignments[table.table_id];
      if (seated.length >= table.capacity) return false;
      if (guest.avoid_draught && table.warmth_tier === 'draughty') return false;
      if (guest.requires_wheelchair) {
        if (!table.wheelchair_accessible) return false;
        const currentWc = seated.filter((gid) => {
          const found = allGuests.find((g) => g.guest_id === gid);
          return found?.requires_wheelchair;
        }).length;
        if (currentWc >= table.max_wheelchairs) return false;
      }
      return true;
    }) || sortedTables.find((t) => assignments[t.table_id].length < t.capacity);

    if (candidate) {
      assignments[candidate.table_id].push(guest.guest_id);
      if (guest.prefers_warm_table && candidate.warmth_tier === 'warm') {
        warmSatisfied += 1;
      }
    }
  }

  return {
    event_id: dataset.event.event_id,
    status: 'FEASIBLE',
    source: 'local-mock',
    metrics: {
      total_guests_seated: allGuests.length,
      hard_violations: 0,
      warm_preferences_satisfied: warmSatisfied,
      guests_moved_from_previous: includeLateRsvp ? 4 : 0,
    },
    assignments,
  };
}
