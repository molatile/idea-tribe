import { verifyAdminCaller } from './_adminAuth.js';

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
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Only POST is accepted.' });
  }

  const auth = await verifyAdminCaller(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  const body = parseBody(req);
  if (body === null) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  const orderId = String(body.orderId || '').trim();
  const action = String(body.action || '').trim().toLowerCase();

  if (action === 'complete') {
    return res.status(410).json({
      error: 'Server-side completion emails are disabled. Completion emails are sent from the browser via EmailJS.',
    });
  }

  if (!orderId || action !== 'cancel') {
    return res.status(400).json({ error: 'Valid orderId and action (cancel) are required.' });
  }

  const { dbClient } = auth;

  const { data: existingOrder, error: fetchError } = await dbClient
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle();

  if (fetchError) {
    return res.status(500).json({ error: fetchError.message || 'Failed to load order.' });
  }
  if (!existingOrder) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  if (existingOrder.status === 'cancelled') {
    return res.status(200).json({
      ok: true,
      alreadyUpdated: true,
      emailSent: false,
      order: existingOrder,
      message: 'Order is already cancelled.',
    });
  }

  if (existingOrder.status === 'completed') {
    return res.status(400).json({ error: 'Completed orders cannot be cancelled.' });
  }

  const { data: updatedOrder, error: updateErr } = await dbClient
    .from('orders')
    .update({ status: 'cancelled' })
    .eq('id', orderId)
    .select('*')
    .single();

  if (updateErr) {
    return res.status(500).json({ error: updateErr.message || 'Failed to cancel order.' });
  }

  return res.status(200).json({
    ok: true,
    emailSent: false,
    order: updatedOrder,
    message: `Order ${orderId} marked as cancelled.`,
  });
}
