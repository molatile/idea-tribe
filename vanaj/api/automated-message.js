// Serverless Automated Messaging, Support Call Issues & Edesy Webhook Proxy
// Keeps API keys, phone number IDs, webhook secrets, and Twilio credentials strictly on the server.
// Kept inside this single endpoint to stay within Vercel Hobby's 12-function limit.

import crypto from 'node:crypto';
import { createServiceClient, verifyAdminCaller } from './_adminAuth.js';
import {
  buildOrderDetailsWhatsAppMessage,
  formatE164,
  getLast10Digits,
  maskPhone,
  normalizePhoneDigits,
  sendEdesyWhatsAppMessage,
} from './_edesy.js';
import {
  VALID_ISSUE_CATEGORIES,
  VALID_ISSUE_STATUSES,
  deleteLocalSupportIssue,
  inferIssueCategory,
  isMissingSupportTableError,
  isWhatsAppHaltedForPhone,
  readLocalSupportIssues,
  sanitizeRequestedChanges,
  saveSupportIssue,
  updateLocalSupportIssue,
} from './_supportIssuesStore.js';

const ELEVENLABS_WHATSAPP_ENDPOINT = 'https://api.elevenlabs.io/v1/convai/whatsapp/outbound-message';
const EDESY_WEBHOOK_EVENTS = new Set([
  'call.analyzed',
  'call.ended',
  'call.completed',
  'call.extracted',
  'call.summarized',
  'form.submitted',
]);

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

function getAction(req, body) {
  const queryAction = req.query?.action;
  const bodyAction = body?.action;
  const raw = String(bodyAction || queryAction || '').trim().toLowerCase();
  if (raw) return raw;
  const eventName = String(body?.event || body?.type || '').trim().toLowerCase();
  if (EDESY_WEBHOOK_EVENTS.has(eventName)) {
    return 'edesy_webhook';
  }
  return '';
}

function verifyOptionalWebhookSecret(req, rawBodyObj) {
  const secret = (process.env.EDESY_WEBHOOK_SECRET || '').trim();
  if (!secret) return true; // Not configured yet; allow webhook setup/testing

  const headerSig = String(
    req.headers?.['x-edesy-signature'] ||
    req.headers?.['x-webhook-signature'] ||
    req.headers?.['x-hub-signature-256'] ||
    ''
  ).trim();
  const headerSecret = String(req.headers?.['x-webhook-secret'] || '').trim();
  const authHeader = String(req.headers?.authorization || '').trim();
  const bearerSecret = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const querySecret = String(req.query?.secret || '').trim();

  const providedDirect = headerSecret || bearerSecret || querySecret;
  if (providedDirect) {
    const a = Buffer.from(providedDirect);
    const b = Buffer.from(secret);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  if (headerSig) {
    const payloadStr = typeof req.body === 'string' ? req.body : JSON.stringify(rawBodyObj || {});
    const expectedHex = crypto.createHmac('sha256', secret).update(payloadStr).digest('hex');
    const cleanSig = headerSig.replace(/^sha256=/i, '');
    const a = Buffer.from(cleanSig);
    const b = Buffer.from(expectedHex);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  return false;
}

async function lookupOrdersForCustomer(serviceClient, { phone = '', orderId = '' }) {
  if (!serviceClient) return [];

  const cleanOrderId = String(orderId || '').trim();
  if (cleanOrderId) {
    const { data, error } = await serviceClient
      .from('orders')
      .select('id, customer_name, customer_phone, customer_email, address, pincode, items, total, status, created_at')
      .ilike('id', cleanOrderId)
      .order('created_at', { ascending: false })
      .limit(3);

    if (!error && Array.isArray(data) && data.length > 0) {
      return data;
    }
  }

  const last10 = getLast10Digits(phone);
  if (!last10) return [];

  const { data, error } = await serviceClient
    .from('orders')
    .select('id, customer_name, customer_phone, customer_email, address, pincode, items, total, status, created_at')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error || !Array.isArray(data)) return [];
  return data.filter((order) => getLast10Digits(order.customer_phone) === last10).slice(0, 3);
}

function extractSupportIssueFromWebhook(payload = {}) {
  const data = payload.data && typeof payload.data === 'object' ? payload.data : payload;
  const call = data.call && typeof data.call === 'object' ? data.call : data;
  const analysis = data.analysis && typeof data.analysis === 'object' ? data.analysis : (call.analysis || {});
  const extractedRaw =
    data.extracted_fields ||
    data.extractedFields ||
    data.extracted ||
    analysis.extracted_fields ||
    analysis.extracted ||
    data.variables ||
    data.form_data ||
    {};
  const extracted = extractedRaw && typeof extractedRaw === 'object' ? extractedRaw : {};

  const customerPhone = String(
    extracted.phone ||
    extracted.phone_number ||
    extracted.customer_phone ||
    call.from ||
    call.fromNumber ||
    call.caller_number ||
    data.phone_number ||
    data.phoneNumber ||
    data.customer_phone ||
    payload.phone ||
    ''
  ).trim();

  const customerName = String(
    extracted.name ||
    extracted.customer_name ||
    extracted.full_name ||
    data.customer_name ||
    call.customer_name ||
    payload.name ||
    'Caller'
  ).trim();

  const orderId = String(
    extracted.order_id ||
    extracted.orderId ||
    data.order_id ||
    data.orderId ||
    ''
  ).trim();

  const transcript = typeof (data.transcript || call.transcript) === 'string'
    ? String(data.transcript || call.transcript)
    : Array.isArray(data.transcript || call.transcript)
      ? (data.transcript || call.transcript)
          .map((turn) => `${turn.role || turn.speaker || 'speaker'}: ${turn.text || turn.message || ''}`)
          .join('\n')
      : '';

  const summary = String(
    data.summary ||
    analysis.summary ||
    call.summary ||
    extracted.issue ||
    extracted.issue_summary ||
    extracted.reason ||
    extracted.message ||
    (transcript ? transcript.slice(0, 320) : 'Support call recorded from Edesy')
  ).trim();

  const requestedChanges = { ...sanitizeRequestedChanges(extracted) };
  delete requestedChanges.name;
  delete requestedChanges.customer_name;
  delete requestedChanges.full_name;
  delete requestedChanges.phone;
  delete requestedChanges.phone_number;
  delete requestedChanges.customer_phone;

  const explicitCategory = String(extracted.category || data.category || '').trim();
  const category = inferIssueCategory(
    `${summary} ${Object.keys(requestedChanges).join(' ')} ${Object.values(requestedChanges).join(' ')} ${transcript}`,
    explicitCategory
  );

  const wantsOrderDetails = Boolean(
    extracted.send_order_details ||
    extracted.order_details_requested ||
    category === 'order_details' ||
    /order\s*(detail|status|info|update|ki\s*detail)|mera\s*order|track.*order|where.*order|order\s*kaha|whatsapp\s*(pe|par|me|mein)\s*bhej/i.test(`${summary} ${transcript}`)
  );

  const externalCallId = String(
    call.id ||
    call.call_id ||
    call.callId ||
    data.call_id ||
    data.callId ||
    payload.callId ||
    ''
  ).trim();

  return {
    customer_name: customerName || 'Caller',
    customer_phone: customerPhone,
    order_id: orderId,
    category,
    summary,
    requested_changes: requestedChanges,
    transcript,
    source: 'edesy_call',
    external_call_id: externalCallId,
    wantsOrderDetails,
  };
}

async function handleGetSupportIssues(req, res) {
  const auth = await verifyAdminCaller(req, { requireServiceRole: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  const dbClient = auth.serviceClient || auth.dbClient;
  const { data, error } = await dbClient
    .from('support_issues')
    .select('*')
    .order('created_at', { ascending: false });

  if (!error) {
    return res.status(200).json({
      ok: true,
      source: 'supabase',
      tableMissing: false,
      issues: data || [],
    });
  }

  if (isMissingSupportTableError(error)) {
    return res.status(200).json({
      ok: true,
      source: 'local_file',
      tableMissing: true,
      issues: readLocalSupportIssues(),
    });
  }

  return res.status(500).json({ error: error.message || 'Failed to load support issues.' });
}

async function handleUpdateSupportIssue(req, res, body) {
  const auth = await verifyAdminCaller(req, { requireServiceRole: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  const id = String(body.id || '').trim();
  if (!id) {
    return res.status(400).json({ error: 'Support issue ID is required.' });
  }

  const nowIso = new Date().toISOString();
  const patch = {};

  if (body.status !== undefined) {
    const nextStatus = String(body.status).trim().toLowerCase();
    if (!VALID_ISSUE_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid support issue status.' });
    }
    patch.status = nextStatus;
    if (nextStatus === 'resolved' || nextStatus === 'closed') {
      patch.resolved_at = nowIso;
      // Default behavior: resolving/closing halts automated WhatsApp unless explicitly disabled
      if (body.haltWhatsapp !== false && body.whatsapp_halted === undefined && body.whatsappHalted === undefined) {
        patch.whatsapp_halted = true;
        patch.whatsapp_halted_at = nowIso;
      }
    } else if (nextStatus === 'open' || nextStatus === 'in_progress') {
      patch.resolved_at = null;
    }
  }

  if (body.whatsappHalted !== undefined || body.whatsapp_halted !== undefined) {
    const halted = Boolean(body.whatsappHalted ?? body.whatsapp_halted);
    patch.whatsapp_halted = halted;
    patch.whatsapp_halted_at = halted ? nowIso : null;
  }

  if (body.adminNotes !== undefined || body.admin_notes !== undefined) {
    patch.admin_notes = String(body.adminNotes ?? body.admin_notes ?? '').trim().slice(0, 1000);
  }

  if (body.category !== undefined) {
    const cat = String(body.category || '').trim().toLowerCase();
    if (VALID_ISSUE_CATEGORIES.includes(cat)) {
      patch.category = cat;
    }
  }

  if (Object.keys(patch).length === 0) {
    return res.status(400).json({ error: 'No update fields provided.' });
  }

  const dbClient = auth.serviceClient || auth.dbClient;
  const { data, error } = await dbClient
    .from('support_issues')
    .update(patch)
    .eq('id', id)
    .select('*')
    .maybeSingle();

  if (!error) {
    if (!data) {
      return res.status(404).json({ error: 'Support issue not found.' });
    }
    return res.status(200).json({
      ok: true,
      source: 'supabase',
      tableMissing: false,
      issue: data,
    });
  }

  if (isMissingSupportTableError(error)) {
    const localRes = updateLocalSupportIssue(id, patch);
    if (!localRes.ok) {
      return res.status(localRes.notFound ? 404 : 503).json({
        error: localRes.error || 'Failed to update local support issue.',
        tableMissing: true,
      });
    }
    return res.status(200).json({
      ok: true,
      source: 'local_file',
      tableMissing: true,
      issue: localRes.row,
    });
  }

  return res.status(500).json({ error: error.message || 'Failed to update support issue.' });
}

async function handleDeleteSupportIssue(req, res, body) {
  const auth = await verifyAdminCaller(req, { requireServiceRole: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  const id = String(body.id || req.query?.id || '').trim();
  if (!id) {
    return res.status(400).json({ error: 'Support issue ID is required.' });
  }

  const dbClient = auth.serviceClient || auth.dbClient;
  const { error } = await dbClient.from('support_issues').delete().eq('id', id);
  if (!error) {
    return res.status(200).json({
      ok: true,
      source: 'supabase',
      tableMissing: false,
      removedId: id,
    });
  }

  if (isMissingSupportTableError(error)) {
    const localRes = deleteLocalSupportIssue(id);
    if (!localRes.ok) {
      return res.status(localRes.notFound ? 404 : 503).json({
        error: localRes.error || 'Failed to delete local support issue.',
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

  return res.status(500).json({ error: error.message || 'Failed to delete support issue.' });
}

async function handleOrderDetailsWhatsApp(req, res, body) {
  const serviceClient = createServiceClient();
  const requestedPhone = String(body.recipientPhone || body.phone || body.customerPhone || '').trim();
  const orderId = String(body.orderId || body.order_id || '').trim();
  const customerNameHint = String(body.customerName || body.name || '').trim();

  if (!requestedPhone && !orderId) {
    return res.status(400).json({ error: 'Phone number or Order ID is required.' });
  }

  // Only allow bypassHalt if caller is a verified admin
  let isAdmin = false;
  if (body.bypassHalt) {
    const auth = await verifyAdminCaller(req, { requireServiceRole: false });
    isAdmin = auth.ok;
  }

  const matchedOrders = await lookupOrdersForCustomer(serviceClient, {
    phone: requestedPhone,
    orderId,
  });

  const targetPhone = requestedPhone || matchedOrders[0]?.customer_phone || '';
  const targetName = customerNameHint || matchedOrders[0]?.customer_name || 'Customer';

  if (!targetPhone) {
    return res.status(200).json({
      ok: false,
      matchedOrders: matchedOrders.length,
      sent: false,
      notice: 'No phone number found for that order.',
    });
  }

  const halted = !isAdmin && (await isWhatsAppHaltedForPhone(serviceClient, targetPhone));
  if (halted) {
    return res.status(200).json({
      ok: true,
      halted: true,
      sent: false,
      matchedOrders: matchedOrders.length,
      recipient: isAdmin ? formatE164(targetPhone) : maskPhone(targetPhone),
      notice: 'Automated WhatsApp messages are currently halted for this phone number.',
    });
  }

  const message = buildOrderDetailsWhatsAppMessage({
    customerName: targetName,
    orders: matchedOrders,
  });

  const sendResult = await sendEdesyWhatsAppMessage({
    toPhone: targetPhone,
    message,
    customerName: targetName,
    templateName: body.templateName || process.env.EDESY_ORDER_DETAILS_TEMPLATE_NAME || '',
    templateLanguageCode: body.templateLanguageCode || process.env.EDESY_WHATSAPP_TEMPLATE_LANG || '',
    orderId: matchedOrders[0]?.id || orderId,
    totalAmount: matchedOrders[0]?.total ? `₹${Number(matchedOrders[0].total).toLocaleString('en-IN')}` : '',
    allowDefaultTemplate: false,
    preferTextFirst: true,
  });

  return res.status(200).json({
    ok: sendResult.ok,
    channel: 'whatsapp',
    provider: 'edesy_whatsapp',
    simulated: Boolean(sendResult.simulated),
    requiresPhoneNumber: Boolean(sendResult.requiresPhoneNumber),
    halted: false,
    sent: sendResult.ok && !sendResult.simulated,
    matchedOrders: matchedOrders.length,
    recipient: isAdmin ? sendResult.recipient : maskPhone(targetPhone),
    messageId: sendResult.messageId || null,
    wamid: sendResult.wamid || null,
    notice: sendResult.notice || sendResult.error || null,
    timestamp: new Date().toISOString(),
  });
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Edesy-Signature, X-Webhook-Signature, X-Webhook-Secret');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    const action = String(req.query?.action || '').trim().toLowerCase();
    if (action === 'support_issues') {
      return handleGetSupportIssues(req, res);
    }
    return res.status(400).json({ error: 'Unsupported GET action.' });
  }

  const body = parseBody(req);
  if (body === null) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  const action = getAction(req, body);

  if (req.method === 'PATCH') {
    if (action === 'update_support_issue' || !action) {
      return handleUpdateSupportIssue(req, res, body);
    }
    return res.status(400).json({ error: `Unsupported PATCH action: ${action}` });
  }

  if (req.method === 'DELETE') {
    if (action === 'delete_support_issue' || !action) {
      return handleDeleteSupportIssue(req, res, body);
    }
    return res.status(400).json({ error: `Unsupported DELETE action: ${action}` });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  // --- Action A: Edesy Voice Agent post-call webhook ---
  if (action === 'edesy_webhook') {
    if (!verifyOptionalWebhookSecret(req, body)) {
      return res.status(401).json({ error: 'Invalid webhook signature or secret.' });
    }

    const serviceClient = createServiceClient();
    const extracted = extractSupportIssueFromWebhook(body);

    if (!extracted.customer_phone) {
      return res.status(200).json({
        ok: true,
        ignored: true,
        reason: 'No customer phone number present in webhook payload.',
      });
    }

    const saved = await saveSupportIssue(serviceClient, extracted);
    if (!saved.ok) {
      return res.status(saved.tableMissing ? 503 : 500).json({
        ok: false,
        error: saved.error,
        tableMissing: Boolean(saved.tableMissing),
      });
    }

    let orderDetailsWhatsApp = null;
    if (extracted.wantsOrderDetails) {
      const halted = await isWhatsAppHaltedForPhone(serviceClient, extracted.customer_phone);
      if (halted) {
        orderDetailsWhatsApp = { ok: true, halted: true, sent: false };
      } else {
        const matchedOrders = await lookupOrdersForCustomer(serviceClient, {
          phone: extracted.customer_phone,
          orderId: extracted.order_id,
        });
        if (matchedOrders.length > 0) {
          const msg = buildOrderDetailsWhatsAppMessage({
            customerName: extracted.customer_name,
            orders: matchedOrders,
          });
          const waRes = await sendEdesyWhatsAppMessage({
            toPhone: extracted.customer_phone,
            message: msg,
            customerName: extracted.customer_name,
            templateName: process.env.EDESY_ORDER_DETAILS_TEMPLATE_NAME || '',
            orderId: matchedOrders[0]?.id || extracted.order_id,
            totalAmount: matchedOrders[0]?.total ? `₹${Number(matchedOrders[0].total).toLocaleString('en-IN')}` : '',
            allowDefaultTemplate: false,
            preferTextFirst: true,
          });
          orderDetailsWhatsApp = {
            ok: waRes.ok,
            simulated: Boolean(waRes.simulated),
            sent: waRes.ok && !waRes.simulated,
            matchedOrders: matchedOrders.length,
            messageId: waRes.messageId || null,
            error: waRes.error || undefined,
            notice: waRes.notice || undefined,
          };
        }
      }
    }

    return res.status(200).json({
      ok: true,
      issueId: saved.issue?.id || null,
      source: saved.source,
      tableMissing: Boolean(saved.tableMissing),
      orderDetailsWhatsApp,
    });
  }

  // --- Action B: Direct Support Issue creation (in-app voice tool, Edesy tool, or Admin) ---
  if (action === 'create_support_issue') {
    const customerPhone = String(body.customerPhone || body.phone || body.customer_phone || '').trim();
    const summary = String(body.summary || body.issue || '').trim();
    if (!customerPhone || !summary) {
      return res.status(400).json({ error: 'Customer phone number and issue summary are required.' });
    }

    const serviceClient = createServiceClient();
    const saved = await saveSupportIssue(serviceClient, {
      customer_name: body.customerName || body.name || body.customer_name || 'Caller',
      customer_phone: customerPhone,
      order_id: body.orderId || body.order_id || '',
      category: body.category || '',
      summary,
      requested_changes: body.requestedChanges || body.requested_changes || {},
      transcript: body.transcript || '',
      source: body.source || 'voice_support',
      external_call_id: body.externalCallId || body.callId || '',
      admin_notes: '',
      status: 'open',
      whatsapp_halted: false,
    });

    if (!saved.ok) {
      return res.status(saved.tableMissing ? 503 : 500).json({
        ok: false,
        error: saved.error,
        tableMissing: Boolean(saved.tableMissing),
      });
    }

    return res.status(201).json({
      ok: true,
      issueId: saved.issue?.id || null,
      source: saved.source,
      tableMissing: Boolean(saved.tableMissing),
      category: saved.issue?.category || 'general',
    });
  }

  // --- Action C: Send Order Details via WhatsApp ---
  if (action === 'order_details_whatsapp') {
    return handleOrderDetailsWhatsApp(req, res, body);
  }

  // --- Action D: Existing Outbound Automated Messaging (In-App, Edesy WA, ElevenLabs WA, Twilio SMS) ---
  const {
    channel = 'in_app',
    recipientPhone = '',
    whatsappUserId = '',
    customerName = 'Valued Customer',
    message = '',
    templateName = '',
    templateLanguageCode = '',
    templateParams = null,
    orderId = '',
    totalAmount = '',
    itemsSummary = '',
    triggerType = 'manual',
    bypassHalt = false,
  } = body || {};

  const cleanChannel = String(channel || 'in_app').toLowerCase();
  const cleanMessage = String(message || '').trim() || `Johar ${customerName}! Thank you for connecting with Vanaj.`;
  const cleanDigits = normalizePhoneDigits(whatsappUserId || recipientPhone);
  const whatsappDeepLink = `https://wa.me/${cleanDigits || '919341931941'}?text=${encodeURIComponent(cleanMessage)}`;

  // 1. In-app automated messaging (no phone number required)
  if (cleanChannel === 'in_app') {
    return res.status(200).json({
      ok: true,
      channel: 'in_app',
      provider: 'vanaj_in_app',
      simulated: false,
      requiresPhoneNumber: false,
      recipient: customerName,
      message: cleanMessage,
      triggerType,
      timestamp: new Date().toISOString(),
    });
  }

  // 2. WhatsApp Outbound Message (Edesy WhatsApp Business API preferred; ElevenLabs fallback)
  if (cleanChannel === 'whatsapp' || cleanChannel === 'edesy_whatsapp') {
    const serviceClient = createServiceClient();
    const targetPhone = whatsappUserId || recipientPhone;

    // Respect admin WhatsApp halt unless a verified admin explicitly bypasses it
    let canBypass = false;
    if (bypassHalt) {
      const auth = await verifyAdminCaller(req, { requireServiceRole: false });
      canBypass = auth.ok;
    }

    if (targetPhone && !canBypass) {
      const halted = await isWhatsAppHaltedForPhone(serviceClient, targetPhone);
      if (halted) {
        return res.status(200).json({
          ok: true,
          channel: 'whatsapp',
          provider: 'edesy_whatsapp',
          simulated: true,
          halted: true,
          requiresPhoneNumber: false,
          recipient: formatE164(targetPhone),
          message: cleanMessage,
          whatsappDeepLink,
          notice: 'Automated WhatsApp messages are halted for this customer because an admin paused/resolved their support issue.',
          triggerType,
          timestamp: new Date().toISOString(),
        });
      }
    }

    const edesyApiKey = process.env.EDESY_API_KEY;
    const edesyPhoneNumberId = process.env.EDESY_WHATSAPP_PHONE_NUMBER_ID;
    const elApiKey = process.env.ELEVENLABS_API_KEY;
    const elWhatsappPhoneNumberId = process.env.ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID;
    const elAgentId = process.env.ELEVENLABS_AGENT_ID || process.env.VITE_ELEVENLABS_AGENT_ID;
    const elResolvedTemplate = templateName || process.env.ELEVENLABS_WHATSAPP_TEMPLATE_NAME || 'order_confirmation';

    const useEdesy = cleanChannel === 'edesy_whatsapp' || Boolean(edesyApiKey || edesyPhoneNumberId) || !elWhatsappPhoneNumberId;

    // 2a. Edesy WhatsApp Business API
    if (useEdesy) {
      const waResult = await sendEdesyWhatsAppMessage({
        toPhone: targetPhone,
        message: cleanMessage,
        customerName,
        templateName,
        templateLanguageCode,
        templateParams,
        orderId,
        totalAmount,
      });

      if (waResult.networkError) {
        return res.status(502).json({
          ok: false,
          channel: 'whatsapp',
          provider: 'edesy_whatsapp',
          error: waResult.error,
          whatsappDeepLink,
        });
      }

      return res.status(200).json({
        ok: waResult.ok,
        channel: 'whatsapp',
        provider: 'edesy_whatsapp',
        simulated: Boolean(waResult.simulated),
        requiresPhoneNumber: Boolean(waResult.requiresPhoneNumber),
        missing: waResult.missing,
        messageId: waResult.messageId || null,
        wamid: waResult.wamid || null,
        status: waResult.status || (waResult.simulated ? 'preview' : 'queued'),
        recipient: waResult.recipient,
        message: cleanMessage,
        whatsappDeepLink,
        notice: waResult.notice || null,
        error: waResult.error || undefined,
        triggerType,
        timestamp: new Date().toISOString(),
      });
    }

    // 2b. ElevenLabs WhatsApp Outbound Message
    if (!elApiKey || !elWhatsappPhoneNumberId || !elAgentId || !cleanDigits) {
      const missing = [];
      if (!elWhatsappPhoneNumberId) missing.push('ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID');
      if (!elApiKey) missing.push('ELEVENLABS_API_KEY');
      if (!elAgentId) missing.push('ELEVENLABS_AGENT_ID');
      if (!cleanDigits) missing.push('recipientPhone');

      return res.status(200).json({
        ok: true,
        channel: 'whatsapp',
        provider: 'elevenlabs_whatsapp',
        simulated: true,
        requiresPhoneNumber: !elWhatsappPhoneNumberId,
        missing,
        recipient: cleanDigits || recipientPhone || customerName,
        message: cleanMessage,
        whatsappDeepLink,
        notice: elWhatsappPhoneNumberId
          ? `Simulated WhatsApp send (missing: ${missing.join(', ')}).`
          : 'ElevenLabs WhatsApp Business phone number is not yet linked (ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID). Logged as preview with a WhatsApp handoff link.',
        triggerType,
        timestamp: new Date().toISOString(),
      });
    }

    const builtParams = Array.isArray(templateParams) && templateParams.length > 0
      ? templateParams
      : [
          {
            type: 'body',
            parameters: [
              { type: 'text', parameter_name: 'name', text: String(customerName || 'Customer') },
              ...(orderId ? [{ type: 'text', parameter_name: 'order_id', text: String(orderId) }] : []),
              ...(totalAmount ? [{ type: 'text', parameter_name: 'total', text: String(totalAmount) }] : []),
            ],
          },
        ];

    try {
      const elResponse = await fetch(ELEVENLABS_WHATSAPP_ENDPOINT, {
        method: 'POST',
        headers: {
          'xi-api-key': elApiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          whatsapp_phone_number_id: elWhatsappPhoneNumberId,
          whatsapp_user_id: cleanDigits,
          template_name: elResolvedTemplate,
          template_language_code: templateLanguageCode || 'en',
          template_params: builtParams,
          agent_id: elAgentId,
          conversation_initiation_client_data: {
            dynamic_variables: {
              customer_name: String(customerName || 'Customer'),
              order_id: String(orderId || ''),
              total_amount: String(totalAmount || ''),
              items_summary: String(itemsSummary || ''),
              automated_message: cleanMessage,
            },
          },
        }),
        signal: AbortSignal.timeout(10000),
      });

      const elData = await elResponse.json().catch(() => ({}));
      if (!elResponse.ok) {
        return res.status(200).json({
          ok: false,
          channel: 'whatsapp',
          provider: 'elevenlabs_whatsapp',
          simulated: true,
          requiresPhoneNumber: elResponse.status === 404 || elResponse.status === 400,
          error: elData?.detail?.message || elData?.detail || `ElevenLabs WhatsApp API returned ${elResponse.status}`,
          recipient: cleanDigits,
          message: cleanMessage,
          whatsappDeepLink,
          triggerType,
          timestamp: new Date().toISOString(),
        });
      }

      return res.status(200).json({
        ok: true,
        channel: 'whatsapp',
        provider: 'elevenlabs_whatsapp',
        simulated: false,
        requiresPhoneNumber: false,
        conversationId: elData.conversation_id || null,
        recipient: cleanDigits,
        message: cleanMessage,
        whatsappDeepLink,
        triggerType,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        channel: 'whatsapp',
        provider: 'elevenlabs_whatsapp',
        error: err.message || 'Network error calling ElevenLabs WhatsApp API',
        whatsappDeepLink,
      });
    }
  }

  // 3. Twilio SMS Outbound
  if (cleanChannel === 'sms') {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    const fromNumber = process.env.TWILIO_PHONE_NUMBER;
    const toNumber = formatE164(recipientPhone);

    if (!sid || !token || !fromNumber || !toNumber) {
      const missing = [];
      if (!sid) missing.push('TWILIO_ACCOUNT_SID');
      if (!token) missing.push('TWILIO_AUTH_TOKEN');
      if (!fromNumber) missing.push('TWILIO_PHONE_NUMBER');
      if (!toNumber) missing.push('recipientPhone');

      return res.status(200).json({
        ok: true,
        channel: 'sms',
        provider: 'twilio_sms',
        simulated: true,
        requiresPhoneNumber: !fromNumber,
        missing,
        recipient: toNumber || recipientPhone || customerName,
        message: cleanMessage,
        notice: fromNumber
          ? `Simulated SMS send (missing: ${missing.join(', ')}).`
          : 'Twilio phone number is not configured yet (TWILIO_PHONE_NUMBER). Logged as preview.',
        triggerType,
        timestamp: new Date().toISOString(),
      });
    }

    try {
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const formBody = new URLSearchParams({
        To: toNumber,
        From: fromNumber,
        Body: cleanMessage,
      });

      const twilioRes = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formBody.toString(),
        signal: AbortSignal.timeout(10000),
      });

      const twilioData = await twilioRes.json().catch(() => ({}));
      if (!twilioRes.ok) {
        return res.status(200).json({
          ok: false,
          channel: 'sms',
          provider: 'twilio_sms',
          simulated: true,
          error: twilioData?.message || `Twilio API returned ${twilioRes.status}`,
          recipient: toNumber,
          message: cleanMessage,
          triggerType,
          timestamp: new Date().toISOString(),
        });
      }

      return res.status(200).json({
        ok: true,
        channel: 'sms',
        provider: 'twilio_sms',
        simulated: false,
        requiresPhoneNumber: false,
        messageSid: twilioData.sid || null,
        recipient: toNumber,
        message: cleanMessage,
        triggerType,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        channel: 'sms',
        provider: 'twilio_sms',
        error: err.message || 'Network error calling Twilio SMS API',
      });
    }
  }

  return res.status(400).json({ error: `Unsupported messaging channel: ${cleanChannel}` });
}
