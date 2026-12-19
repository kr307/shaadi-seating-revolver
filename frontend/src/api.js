import { auditPlanLocal, solveInitialLocal, solveLateRsvpLocal } from './solver/localSolver';
import { parseSpreadsheetFileLocally } from './utils/spreadsheetParser';

/**
 * API client for Shaadi Seating Revolver.
 *
 * Set VITE_API_BASE_URL in AWS Amplify Environment Variables (or frontend/.env.local),
 * or paste your API Gateway HTTP API Invoke URL directly below.
 */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function isLiveBackendConfigured() {
  return Boolean(API_BASE_URL);
}

async function parseErrorResponse(response) {
  const rawText = await response.text();
  try {
    const parsed = JSON.parse(rawText);
    if (parsed?.error) {
      return parsed.error;
    }
  } catch {
    // Fall back to raw response text when non-JSON
  }
  return `API Gateway error (${response.status}): ${rawText}`;
}

async function callGenerateEndpoint(bodyPayload) {
  const response = await fetch(`${API_BASE_URL}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyPayload),
  });

  if (response.status === 202) {
    const { planId } = await response.json();
    return pollSavedPlan(planId);
  }

  if (!response.ok) {
    throw new Error(await parseErrorResponse(response));
  }

  const payload = await response.json();
  return { ...payload, source: 'aws-step-functions' };
}

export async function getSavedPlan(planId) {
  if (!isLiveBackendConfigured()) {
    throw new Error('API_BASE_URL is not configured.');
  }
  const response = await fetch(`${API_BASE_URL}/plan/${encodeURIComponent(planId)}`);
  if (!response.ok) {
    throw new Error(await parseErrorResponse(response));
  }
  const payload = await response.json();
  return { ...payload, source: 'aws-dynamodb' };
}

async function pollSavedPlan(planId, maxAttempts = 20) {
  for (let i = 0; i < maxAttempts; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 600));
    const response = await fetch(`${API_BASE_URL}/plan/${encodeURIComponent(planId)}`);
    if (response.ok) {
      const payload = await response.json();
      return { ...payload, source: 'aws-step-functions' };
    }
  }
  throw new Error(`Timed out waiting for plan ${planId} in DynamoDB.`);
}

/**
 * Trigger initial 400-guest solve via POST /generate -> ShaadiTriggerLambda -> Step Functions.
 */
export async function solveSeating(dataset) {
  if (isLiveBackendConfigured()) {
    return callGenerateEndpoint({
      action: 'solve',
      dataset,
    });
  }
  return solveInitialLocal(dataset);
}

/**
 * Trigger minimal-churn re-solving on late RSVP (preset Chawla or custom new_family) via POST /generate.
 */
export async function simulateLateRsvp(dataset, previousAssignments = null, newFamily = null) {
  if (isLiveBackendConfigured()) {
    const payload = {
      action: 'late_rsvp',
      dataset,
      previous_assignments: previousAssignments,
    };
    if (newFamily) {
      payload.new_family = newFamily;
    }
    return callGenerateEndpoint(payload);
  }
  return solveLateRsvpLocal(dataset, previousAssignments, newFamily);
}

/**
 * Re-audit and persist updated assignments after editing or deleting a custom RSVP family.
 * Strips simulated_late_rsvp so the backend audits in-place with zero churn and saves to DynamoDB.
 */
export async function syncPlanChanges(dataset, updatedAssignments) {
  if (isLiveBackendConfigured()) {
    const cleanDataset = { ...dataset };
    delete cleanDataset.simulated_late_rsvp;
    return callGenerateEndpoint({
      action: 'late_rsvp',
      dataset: cleanDataset,
      previous_assignments: updatedAssignments,
    });
  }
  return auditPlanLocal(dataset, updatedAssignments);
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Scan and normalize a guest spreadsheet (.csv, .xlsx, or image/PDF via AWS /scan).
 * Falls back cleanly to local CSV/XLSX parsing when offline or if /scan is not deployed.
 */
export async function scanGuestSheet(file) {
  const filename = file.name || 'guests.csv';
  const ext = filename.includes('.') ? filename.split('.').pop().toLowerCase() : 'csv';

  if (isLiveBackendConfigured()) {
    try {
      const isCsvText = ['csv', 'tsv', 'txt'].includes(ext);
      const body = isCsvText
        ? { filename, csv_text: await file.text() }
        : { filename, content_base64: arrayBufferToBase64(await file.arrayBuffer()) };

      const response = await fetch(`${API_BASE_URL}/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (response.ok) {
        return await response.json();
      }
      if (response.status !== 404 && !['csv', 'tsv', 'txt', 'xlsx'].includes(ext)) {
        throw new Error(await parseErrorResponse(response));
      }
    } catch (err) {
      if (!['csv', 'tsv', 'txt', 'xlsx'].includes(ext)) {
        throw err;
      }
    }
  }

  return parseSpreadsheetFileLocally(file);
}
