import fs from 'node:fs';
import path from 'node:path';

const LOCAL_BOOKINGS_PATH = path.resolve(process.cwd(), '.vanaj-tourism-bookings.json');

export const VALID_BOOKING_TYPES = ['destination', 'workshop', 'custom_tour'];
export const VALID_BOOKING_STATUSES = ['pending', 'contacted', 'confirmed', 'completed', 'cancelled'];

export function isMissingBookingsTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('relation "public.tourism_bookings" does not exist') ||
    msg.includes('does not exist')
  );
}

export function readLocalBookings() {
  try {
    if (!fs.existsSync(LOCAL_BOOKINGS_PATH)) {
      return [];
    }
    const raw = fs.readFileSync(LOCAL_BOOKINGS_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalBookings(rows) {
  try {
    fs.writeFileSync(LOCAL_BOOKINGS_PATH, JSON.stringify(rows, null, 2), 'utf8');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Unable to write local bookings file.' };
  }
}

export function insertLocalBooking(row) {
  const rows = readLocalBookings();
  const nowIso = new Date().toISOString();
  const nextRow = {
    ...row,
    created_at: row.created_at || nowIso,
    updated_at: row.updated_at || nowIso,
  };
  const next = [nextRow, ...rows.filter((r) => String(r.id) !== String(nextRow.id))];
  const saved = writeLocalBookings(next);
  return saved.ok ? { ok: true, row: nextRow } : saved;
}

export function updateLocalBooking(id, patch) {
  const rows = readLocalBookings();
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
    return { ok: false, notFound: true, error: 'Booking not found.' };
  }
  const saved = writeLocalBookings(next);
  return saved.ok ? { ok: true, row: updated } : saved;
}

export function deleteLocalBooking(id) {
  const rows = readLocalBookings();
  const next = rows.filter((row) => String(row.id) !== String(id));
  if (next.length === rows.length) {
    return { ok: false, notFound: true, error: 'Booking not found.' };
  }
  return writeLocalBookings(next);
}
