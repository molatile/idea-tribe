import { createServiceClient } from './_adminAuth.js';
import { placeOrderConfirmationCall } from './_edesy.js';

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

function parseOrderPrice(priceStr) {
  if (typeof priceStr === 'number' && Number.isFinite(priceStr)) {
    return Math.max(0, priceStr);
  }
  if (!priceStr) return 0;
  return parseInt(String(priceStr).replace(/[^\d]/g, ''), 10) || 0;
}

function normalizeOrderItems(items = []) {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    const unitPrice = parseOrderPrice(item?.discountPrice || item?.price || item?.unitPrice);
    const quantity = Math.max(1, Math.floor(Number(item?.quantity) || 1));
    return {
      id: String(item?.id || ''),
      name: String(item?.name || 'Handcrafted Item'),
      tribe: String(item?.tribe || ''),
      price: String(item?.discountPrice || item?.price || `₹${unitPrice}`),
      unitPrice,
      quantity,
      lineTotal: unitPrice * quantity,
      image: String(item?.image || ''),
    };
  });
}

function generateOrderId() {
  return `VNJ-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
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

  const serviceClient = createServiceClient();
  if (!serviceClient) {
    return res.status(503).json({
      error: 'Order server is not configured (missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY).',
    });
  }

  const body = parseBody(req);
  if (body === null) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  const order = body.order || {};
  const customer = body.customer || {};

  const customerName = String(customer.name || '').trim();
  const customerEmail = String(customer.email || '').trim();
  const customerPhone = String(customer.phone || '').trim();
  const address = String(customer.rawAddress || customer.address || '').trim();
  const pincode = String(customer.pincode || '').trim();
  const notes = String(customer.notes || '').trim();

  if (!customerName || !customerEmail || !customerPhone || !address) {
    return res.status(400).json({
      error: 'Customer name, email, phone number, and delivery address are required.',
    });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    return res.status(400).json({ error: 'Please enter a valid customer email address.' });
  }

  const normalizedItems = normalizeOrderItems(order.items);
  if (normalizedItems.length === 0) {
    return res.status(400).json({ error: 'Cannot place an order with no items.' });
  }

  const totalAmount = normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const requestedId = String(order.id || '').trim();
  const orderId =
    requestedId && /^VNJ-[A-Za-z0-9-]{4,50}$/.test(requestedId) ? requestedId : generateOrderId();

  // Always force confirmed status + confirmation timestamp server-side
  const nowIso = new Date().toISOString();
  const orderRow = {
    id: orderId,
    customer_name: customerName,
    customer_email: customerEmail,
    customer_phone: customerPhone,
    address,
    pincode,
    notes,
    items: normalizedItems,
    total: totalAmount,
    status: 'confirmed',
    confirmation_email_sent_at: nowIso,
    completion_email_sent_at: null,
  };

  const { error: orderError } = await serviceClient.from('orders').insert([orderRow]);
  if (orderError) {
    return res.status(500).json({
      error: orderError.message || 'Failed to save your order. Please try again.',
    });
  }

  const itemRows = normalizedItems.map((item) => ({
    order_id: orderId,
    product_id: item.id,
    product_name: item.name,
    tribe: item.tribe,
    unit_price: item.unitPrice,
    quantity: item.quantity,
    line_total: item.lineTotal,
    image: item.image,
  }));

  const { error: itemsError } = await serviceClient.from('order_items').insert(itemRows);
  if (itemsError) {
    await serviceClient.from('orders').delete().eq('id', orderId);
    return res.status(500).json({
      error: itemsError.message || 'Order could not save line items. Please try again.',
    });
  }

  // Trigger automated Edesy order confirmation phone call (non-blocking for order validity)
  const forwardedProto = String(req.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const hostHeader = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
  const siteOrigin = hostHeader && !hostHeader.includes('localhost') ? `${forwardedProto}://${hostHeader}` : 'https://www.vanaj-jhar.com';

  let confirmationCall = null;
  try {
    confirmationCall = await placeOrderConfirmationCall({
      orderId,
      customerName,
      customerPhone,
      items: normalizedItems,
      totalAmount,
      siteOrigin,
    });
  } catch (callErr) {
    confirmationCall = {
      ok: false,
      simulated: true,
      provider: 'edesy_voice',
      notice: callErr?.message || 'Order saved, but confirmation call could not be triggered.',
    };
  }

  return res.status(201).json({
    ok: true,
    orderId,
    status: 'confirmed',
    confirmation_email_sent_at: nowIso,
    items: normalizedItems,
    total: totalAmount,
    confirmationCall,
  });
}
