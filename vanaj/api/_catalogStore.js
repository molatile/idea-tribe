import fs from 'node:fs';
import path from 'node:path';

export const VALID_SECTIONS = [
  'marketplace',
  'tourism_places',
  'workshops',
  'dance',
  'food',
  'flashcards',
  'festivals',
  'sacred_symbols',
];

const LOCAL_STORE_PATH = path.resolve(process.cwd(), '.vanaj-catalog.json');

export function isMissingTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('relation "public.site_content" does not exist') ||
    msg.includes('does not exist')
  );
}

export function readLocalCatalogRows() {
  try {
    if (!fs.existsSync(LOCAL_STORE_PATH)) {
      return [];
    }
    const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalCatalogRows(rows) {
  try {
    fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(rows, null, 2), 'utf8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Unable to write local catalog file.' };
  }
}

export function upsertLocalCatalogRow(row) {
  const rows = readLocalCatalogRows();
  const next = rows.filter((r) => !(r.section === row.section && String(r.id) === String(row.id)));
  next.unshift({
    ...row,
    updated_at: new Date().toISOString(),
  });
  return writeLocalCatalogRows(next);
}

export function deleteLocalCatalogRow({ section, id, isBuiltIn }) {
  const rows = readLocalCatalogRows();
  const filtered = rows.filter((r) => !(r.section === section && String(r.id) === String(id)));
  if (isBuiltIn) {
    filtered.unshift({
      id: String(id),
      section,
      data: {},
      is_deleted: true,
      updated_at: new Date().toISOString(),
    });
  }
  return writeLocalCatalogRows(filtered);
}
