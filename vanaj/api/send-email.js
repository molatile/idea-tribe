// Serverless Brevo transactional email endpoint
// GET  -> returns whether Brevo is configured (no secrets exposed)
// POST -> sends order_receipt, tourism_booking, or admin-authenticated order_completion emails

import { verifyAdminCaller } from './_adminAuth.js';
import {
  buildOrderCompletionEmail,
  buildOrderEmails,
  buildTourismEmails,
  getBrevoConfig,
  isBrevoConfigured,
  sendBrevoEmail,
} from './_brevo.js';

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

function isValidEmail(email) {
  return Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim()));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    return res.status(200).json({
      provider: 'brevo',
      configured: isBrevoConfigured(),
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use GET or POST.' });
  }

  const body = parseBody(req);
  if (body === null) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  const type = String(body.type || '').trim().toLowerCase();
  const { receiptEmail } = getBrevoConfig();

  // 1. Order Receipt (sent to configured store owner + buyer)
  if (type === 'order_receipt') {
    const order = body.order || {};
    const customer = body.customer || {};
    const buyerEmail = String(customer.email || '').trim();
    const orderId = String(order.id || `VNJ-${Date.now().toString(36).toUpperCase()}`);

    if (!isBrevoConfigured()) {
      return res.status(200).json({
        success: true,
        simulated: true,
        provider: 'brevo',
        orderId,
        buyerEmail,
        message: `Brevo is not configured yet. Simulated receipt for ${buyerEmail || 'order'}.`,
      });
    }

    const { admin, buyer } = buildOrderEmails({
      order: { ...order, id: orderId },
      customer,
    });

    const results = {
      adminSent: false,
      buyerSent: false,
      errors: [],
    };

    if (isValidEmail(receiptEmail)) {
      try {
        await sendBrevoEmail({
          to: [{ email: receiptEmail, name: 'Vanaj Store Owner' }],
          replyTo: isValidEmail(buyerEmail)
            ? { email: buyerEmail, name: customer.name || 'Customer' }
            : undefined,
          ...admin,
        });
        results.adminSent = true;
      } catch (err) {
        results.errors.push(`Admin receipt failed: ${err.message}`);
      }
    }

    if (isValidEmail(buyerEmail)) {
      try {
        await sendBrevoEmail({
          to: [{ email: buyerEmail, name: customer.name || 'Valued Customer' }],
          replyTo: isValidEmail(receiptEmail)
            ? { email: receiptEmail, name: 'Vanaj Tribal Heritage' }
            : undefined,
          ...buyer,
        });
        results.buyerSent = true;
      } catch (err) {
        results.errors.push(`Buyer receipt failed: ${err.message}`);
      }
    }

    if (!results.adminSent && !results.buyerSent && results.errors.length > 0) {
      return res.status(502).json({
        success: false,
        error: results.errors.join('; '),
        results,
      });
    }

    return res.status(200).json({
      success: true,
      simulated: false,
      provider: 'brevo',
      orderId,
      storeOwnerEmail: receiptEmail,
      buyerEmail,
      results,
    });
  }

  // 2. Order Completion Email (requires authenticated admin)
  if (type === 'order_completion') {
    const auth = await verifyAdminCaller(req);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const order = body.order || {};
    const customerEmail = String(order.customer_email || '').trim();
    if (!isValidEmail(customerEmail)) {
      return res.status(400).json({ error: 'Customer email address is missing or invalid for this order.' });
    }

    if (!isBrevoConfigured()) {
      return res.status(503).json({
        error: 'Brevo is not configured on the server. Set BREVO_API_KEY and BREVO_SENDER_EMAIL.',
      });
    }

    try {
      const email = buildOrderCompletionEmail(order);
      const sent = await sendBrevoEmail({
        to: [{ email: customerEmail, name: order.customer_name || 'Valued Patron' }],
        replyTo: isValidEmail(receiptEmail)
          ? { email: receiptEmail, name: 'Vanaj Tribal Heritage' }
          : undefined,
        ...email,
      });

      return res.status(200).json({
        success: true,
        provider: 'brevo',
        messageId: sent.messageId,
      });
    } catch (err) {
      return res.status(502).json({
        error: err.message || 'Brevo failed to send completion email.',
      });
    }
  }

  // 3. Tourism Booking Emails (sent to configured admin + traveler)
  if (type === 'tourism_booking') {
    const booking = body.booking || {};
    const { admin, traveler, bookingId, travelerEmail, customerName } = buildTourismEmails(booking);

    if (!isBrevoConfigured()) {
      return res.status(200).json({
        success: true,
        simulated: true,
        provider: 'brevo',
        emailStatus: 'not_configured',
        bookingId,
      });
    }

    const results = {
      adminSent: false,
      travelerSent: false,
      errors: [],
    };

    if (isValidEmail(receiptEmail)) {
      try {
        await sendBrevoEmail({
          to: [{ email: receiptEmail, name: 'Vanaj Tourism Admin' }],
          replyTo: isValidEmail(travelerEmail)
            ? { email: travelerEmail, name: customerName }
            : undefined,
          ...admin,
        });
        results.adminSent = true;
      } catch (err) {
        results.errors.push(`Admin tourism email failed: ${err.message}`);
      }
    }

    if (isValidEmail(travelerEmail)) {
      try {
        await sendBrevoEmail({
          to: [{ email: travelerEmail, name: customerName }],
          replyTo: isValidEmail(receiptEmail)
            ? { email: receiptEmail, name: 'Vanaj Tribal Heritage Tourism' }
            : undefined,
          ...traveler,
        });
        results.travelerSent = true;
      } catch (err) {
        results.errors.push(`Traveler tourism email failed: ${err.message}`);
      }
    }

    return res.status(200).json({
      success: results.errors.length === 0,
      simulated: false,
      provider: 'brevo',
      emailStatus: results.adminSent || results.travelerSent ? 'sent' : 'failed',
      bookingId,
      results,
    });
  }

  return res.status(400).json({
    error: 'Invalid email type. Expected "order_receipt", "order_completion", or "tourism_booking".',
  });
}
