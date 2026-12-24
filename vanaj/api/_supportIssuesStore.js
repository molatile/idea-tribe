import fs from 'node:fs';
import path from 'node:path';
import { getLast10Digits } from './_edesy.js';

const LOCAL_ISSUES_PATH = path.resolve(process.cwd(), '.vanaj-support-issues.json');

export const VALID_ISSUE_STATUSES = ['open', 'in_progress', 'resolved', 'closed'];
export const VALID_ISSUE_CATEGORIES = [
  'billing_address',
  'order_details',
  'delivery',
  'payment_refund',
  'product_issue',
  'general',
];

export function generateSupportIssueId() {
  return `VNJ-SUP-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

export function isMissingSupportTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('relation "public.support_issues" does not exist') ||
    msg.includes('does not exist')
  );
}

export function inferIssueCategory(text = '', explicit = '') {
  const cleanExplicit = String(explicit || '').toLowerCase().trim();
  if (VALID_ISSUE_CATEGORIES.includes(cleanExplicit)) {
    return cleanExplicit;
  }

  const hay = `${cleanExplicit} ${String(text || '')}`.toLowerCase();
  if (/billing|address|pin\s*code|pincode|street|shipping\s+address|location/.test(hay)) {
    return 'billing_address';
  }
  if (/order\s*detail|order\s*status|track|where\s+is\s+my\s+order|invoice|receipt/.test(hay)) {
    return 'order_details';
  }
  if (/deliver|delay|late|courier|shipment|dispatch/.test(hay)) {
    return 'delivery';
  }
  if (/refund|cancel|payment|upi|charge|double|paid/.test(hay)) {
    return 'payment_refund';
  }
  if (/broken|damage|wrong\s+item|defective|quality|size|exchange|return/.test(hay)) {
    return 'product_issue';
  }
  return 'general';
}

export function sanitizeRequestedChanges(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const clean = {};
  Object.entries(raw)
    .slice(0, 20)
    .forEach(([key, val]) => {
      const k = String(key || '').trim().slice(0, 60);
      if (!k || val === null || val === undefined) return;
      const v = typeof val === 'object' ? JSON.stringify(val) : String(val);
      const trimmed = v.trim().slice(0, 500);
      if (trimmed) clean[k] = trimmed;
    });
  return clean;
}

export function readLocalSupportIssues() {
  try {
    if (!fs.existsSync(LOCAL_ISSUES_PATH)) return [];
    const raw = fs.readFileSync(LOCAL_ISSUES_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalSupportIssues(rows) {
  try {
    fs.writeFileSync(LOCAL_ISSUES_PATH, JSON.stringify(rows, null, 2), 'utf8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Unable to write local support issues file.' };
  }
}

export function insertLocalSupportIssue(row) {
  const rows = readLocalSupportIssues();
  const nowIso = new Date().toISOString();
  const nextRow = {
    ...row,
    created_at: row.created_at || nowIso,
    updated_at: row.updated_at || nowIso,
  };
  const next = [nextRow, ...rows.filter((r) => String(r.id) !== String(nextRow.id))];
  const saved = writeLocalSupportIssues(next);
  return saved.ok ? { ok: true, row: nextRow } : saved;
}

export function updateLocalSupportIssue(id, patch) {
  const rows = readLocalSupportIssues();
  let updated = null;
  const next = rows.map((row) => {
    if (String(row.id) !== String(id)) return row;
    updated = {
      ...row,
      ...patch,
      updated_at: new Date().toISOString(),
    };
    return updated;
  });
  if (!updated) {
    return { ok: false, notFound: true, error: 'Support issue not found.' };
  }
  const saved = writeLocalSupportIssues(next);
  return saved.ok ? { ok: true, row: updated } : saved;
}

export function deleteLocalSupportIssue(id) {
  const rows = readLocalSupportIssues();
  const next = rows.filter((row) => String(row.id) !== String(id));
  if (next.length === rows.length) {
    return { ok: false, notFound: true, error: 'Support issue not found.' };
  }
  return writeLocalSupportIssues(next);
}

/**
 * Inserts a support issue row into Supabase (with local JSON fallback when table isn't migrated yet).
 */
export async function saveSupportIssue(dbClient, rawRow) {
  const nowIso = new Date().toISOString();
  const normalizedPhone = getLast10Digits(rawRow.customer_phone);
  const issueRow = {
    id: rawRow.id || generateSupportIssueId(),
    customer_name: String(rawRow.customer_name || 'Caller').trim().slice(0, 120) || 'Caller',
    customer_phone: String(rawRow.customer_phone || '').trim().slice(0, 40),
    normalized_phone: normalizedPhone,
    order_id: String(rawRow.order_id || '').trim().slice(0, 80),
    category: inferIssueCategory(`${rawRow.summary || ''} ${rawRow.transcript || ''}`, rawRow.category),
    summary: String(rawRow.summary || 'Support call follow-up requested').trim().slice(0, 1000),
    requested_changes: sanitizeRequestedChanges(rawRow.requested_changes),
    transcript: String(rawRow.transcript || '').trim().slice(0, 8000),
    source: String(rawRow.source || 'edesy_call').trim().slice(0, 60),
    external_call_id: String(rawRow.external_call_id || '').trim().slice(0, 120),
    status: VALID_ISSUE_STATUSES.includes(rawRow.status) ? rawRow.status : 'open',
    whatsapp_halted: Boolean(rawRow.whatsapp_halted),
    whatsapp_halted_at: rawRow.whatsapp_halted ? nowIso : null,
    resolved_at: null,
    admin_notes: String(rawRow.admin_notes || '').trim().slice(0, 1000),
  };

  if (dbClient) {
    const { data, error } = await dbClient
      .from('support_issues')
      .insert([issueRow])
      .select('*')
      .maybeSingle();

    if (!error) {
      return {
        ok: true,
        source: 'supabase',
        tableMissing: false,
        issue: data || { ...issueRow, created_at: nowIso, updated_at: nowIso },
      };
    }

    if (!isMissingSupportTableError(error)) {
      return { ok: false, error: error.message || 'Failed to save support issue.' };
    }
  }

  const localRes = insertLocalSupportIssue(issueRow);
  if (!localRes.ok) {
    return {
      ok: false,
      tableMissing: true,
      error:
        'Database table public.support_issues is missing and local filesystem is read-only. Please run supabase/support_issues_migration.sql in Supabase SQL Editor.',
    };
  }

  return {
    ok: true,
    source: 'local_file',
    tableMissing: true,
    issue: localRes.row,
  };
}

/**
 * Checks whether automated WhatsApp messages are currently halted for a phone number.
 */
export async function isWhatsAppHaltedForPhone(dbClient, phone) {
  const normalizedPhone = getLast10Digits(phone);
  if (!normalizedPhone) return false;

  if (dbClient) {
    const { data, error } = await dbClient
      .from('support_issues')
      .select('id, status, whatsapp_halted')
      .eq('normalized_phone', normalizedPhone)
      .eq('whatsapp_halted', true)
      .limit(1);

    if (!error) {
      return Array.isArray(data) && data.length > 0;
    }

    if (!isMissingSupportTableError(error)) {
      return false;
    }
  }

  return readLocalSupportIssues().some(
    (issue) =>
      getLast10Digits(issue.normalized_phone || issue.customer_phone) === normalizedPhone &&
      Boolean(issue.whatsapp_halted)
  );
}
