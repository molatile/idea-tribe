import { verifyAdminCaller } from './_adminAuth.js';
import {
  VALID_BOOKING_STATUSES,
  deleteLocalBooking,
  isMissingBookingsTableError,
  readLocalBookings,
  updateLocalBooking,
} from './_tourismBookingsStore.js';

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return req.body;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!['GET', 'PATCH', 'DELETE'].includes(req.method)) {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const auth = await verifyAdminCaller(req, { requireServiceRole: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  const dbClient = auth.serviceClient || auth.dbClient;

  if (req.method === 'GET') {
    const { data, error } = await dbClient
      .from('tourism_bookings')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error) {
      return res.status(200).json({
        ok: true,
        source: 'supabase',
        tableMissing: false,
        bookings: data || [],
      });
    }

    if (isMissingBookingsTableError(error)) {
      return res.status(200).json({
        ok: true,
        source: 'local_file',
        tableMissing: true,
        bookings: readLocalBookings(),
      });
    }

    return res.status(500).json({ error: error.message || 'Failed to load tourism bookings.' });
  }

  const body = parseBody(req);
  if (body === null) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  if (req.method === 'PATCH') {
    const id = String(body.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'Booking ID is required.' });
    }

    const patch = {};
    if (body.status !== undefined) {
      const nextStatus = String(body.status).trim();
      if (!VALID_BOOKING_STATUSES.includes(nextStatus)) {
        return res.status(400).json({ error: 'Invalid booking status.' });
      }
      patch.status = nextStatus;
    }
    if (body.adminNotes !== undefined || body.admin_notes !== undefined) {
      patch.admin_notes = String(body.adminNotes ?? body.admin_notes ?? '').trim();
    }
    if (body.emailStatus !== undefined || body.email_status !== undefined) {
      patch.email_status = String(body.emailStatus ?? body.email_status ?? '').trim();
    }

    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ error: 'No update fields provided.' });
    }

    const { data, error } = await dbClient
      .from('tourism_bookings')
      .update(patch)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (!error) {
      if (!data) {
        return res.status(404).json({ error: 'Tourism booking not found.' });
      }
      return res.status(200).json({
        ok: true,
        source: 'supabase',
        tableMissing: false,
        booking: data,
      });
    }

    if (isMissingBookingsTableError(error)) {
      const localRes = updateLocalBooking(id, patch);
      if (!localRes.ok) {
        return res.status(localRes.notFound ? 404 : 503).json({
          error: localRes.error || 'Failed to update local tourism booking.',
          tableMissing: true,
        });
      }
      return res.status(200).json({
        ok: true,
        source: 'local_file',
        tableMissing: true,
        booking: localRes.row,
      });
    }

    return res.status(500).json({ error: error.message || 'Failed to update tourism booking.' });
  }

  if (req.method === 'DELETE') {
    const id = String(body.id || req.query?.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'Booking ID is required.' });
    }

    const { error } = await dbClient.from('tourism_bookings').delete().eq('id', id);
    if (!error) {
      return res.status(200).json({
        ok: true,
        source: 'supabase',
        tableMissing: false,
        removedId: id,
      });
    }

    if (isMissingBookingsTableError(error)) {
      const localRes = deleteLocalBooking(id);
      if (!localRes.ok) {
        return res.status(localRes.notFound ? 404 : 503).json({
          error: localRes.error || 'Failed to delete local tourism booking.',
          tableMissing: true,
        });
      }
      return res.status(200).json({
        ok: true,
        source: 'local_file',
        tableMissing: true,
        removedId: id,
      });
    }

    return res.status(500).json({ error: error.message || 'Failed to delete tourism booking.' });
  }

  return res.status(405).json({ error: 'Method not allowed.' });
}
