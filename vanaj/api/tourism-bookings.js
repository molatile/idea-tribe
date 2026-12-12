import { createClient } from '@supabase/supabase-js';
import { createServiceClient, getAnonKey, getSupabaseUrl } from './_adminAuth.js';
import {
  VALID_BOOKING_TYPES,
  insertLocalBooking,
  isMissingBookingsTableError,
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

function generateBookingId() {
  return `VNJ-TRM-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Only POST is accepted.' });
  }

  const body = parseBody(req);
  if (body === null) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  const bookingTypeRaw = String(body.bookingType || 'destination').trim();
  const bookingType = VALID_BOOKING_TYPES.includes(bookingTypeRaw) ? bookingTypeRaw : 'destination';
  const destinationId = String(body.destinationId || '').trim();
  const destinationName = String(body.destinationName || '').trim();
  const preferredDate = String(body.preferredDate || '').trim();
  const guests = Math.min(100, Math.max(1, parseInt(body.guests, 10) || 1));
  const duration = String(body.duration || 'Full Day').trim();

  const customerName = String(body.customerName || '').trim();
  const customerPhone = String(body.customerPhone || '').trim();
  const customerEmail = String(body.customerEmail || '').trim();
  const pickupLocation = String(body.pickupLocation || '').trim();
  const notes = String(body.notes || '').trim();
  const emailStatus = String(body.emailStatus || 'not_configured').trim();

  if (!destinationName || !preferredDate || !customerName || !customerPhone) {
    return res.status(400).json({
      error: 'Experience/destination, preferred date, full name, and phone number are required.',
    });
  }

  const phoneDigits = customerPhone.replace(/[^\d]/g, '');
  if (phoneDigits.length < 7) {
    return res.status(400).json({ error: 'Please enter a valid contact phone number.' });
  }

  if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const bookingId = generateBookingId();
  const bookingRow = {
    id: bookingId,
    booking_type: bookingType,
    destination_id: destinationId,
    destination_name: destinationName,
    preferred_date: preferredDate,
    guests,
    duration,
    customer_name: customerName,
    customer_phone: customerPhone,
    customer_email: customerEmail,
    pickup_location: pickupLocation,
    notes,
    status: 'pending',
    admin_notes: '',
    email_status: emailStatus,
  };

  const serviceClient = createServiceClient();
  const url = getSupabaseUrl();
  const anonKey = getAnonKey();
  const dbClient =
    serviceClient ||
    (url && anonKey
      ? createClient(url, anonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null);

  if (dbClient) {
    const { data, error } = await dbClient
      .from('tourism_bookings')
      .insert([bookingRow])
      .select('*')
      .maybeSingle();

    if (!error) {
      return res.status(201).json({
        ok: true,
        source: 'supabase',
        tableMissing: false,
        bookingId,
        booking: data || { ...bookingRow, created_at: new Date().toISOString() },
      });
    }

    if (!isMissingBookingsTableError(error)) {
      return res.status(500).json({
        error: error.message || 'Failed to submit tourism booking request.',
      });
    }
  }

  const localRes = insertLocalBooking(bookingRow);
  if (!localRes.ok) {
    return res.status(503).json({
      error:
        'Database table public.tourism_bookings is missing and local filesystem is read-only. Please run supabase/tourism_bookings_migration.sql in Supabase SQL Editor.',
      tableMissing: true,
    });
  }

  return res.status(201).json({
    ok: true,
    source: 'local_file',
    tableMissing: true,
    bookingId,
    booking: localRes.row,
  });
}
