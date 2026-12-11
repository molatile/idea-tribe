// Serverless Automated Messaging Proxy (ElevenLabs WhatsApp, Twilio SMS, or In-App)
// Keeps API keys, phone number IDs, and Twilio credentials strictly on the server.

const ELEVENLABS_WHATSAPP_ENDPOINT = 'https://api.elevenlabs.io/v1/convai/whatsapp/outbound-message';

function normalizePhoneDigits(phone) {
  if (!phone || typeof phone !== 'string') return '';
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function formatE164(phone) {
  const digits = normalizePhoneDigits(phone);
  return digits ? `+${digits}` : '';
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Only POST is accepted.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON body.' });
    }
  }

  const {
    channel = 'in_app',
    recipientPhone = '',
    whatsappUserId = '',
    customerName = 'Valued Customer',
    message = '',
    templateName = '',
    templateLanguageCode = 'en',
    templateParams = null,
    orderId = '',
    totalAmount = '',
    itemsSummary = '',
    triggerType = 'manual'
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
      timestamp: new Date().toISOString()
    });
  }

  // 2. ElevenLabs WhatsApp Outbound Message (requires Meta Business number imported in ElevenLabs)
  if (cleanChannel === 'whatsapp') {
    const apiKey = process.env.ELEVENLABS_API_KEY;
    const whatsappPhoneNumberId = process.env.ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID;
    const agentId = process.env.ELEVENLABS_AGENT_ID || process.env.VITE_ELEVENLABS_AGENT_ID;
    const resolvedTemplate = templateName || process.env.ELEVENLABS_WHATSAPP_TEMPLATE_NAME || 'order_confirmation';

    if (!apiKey || !whatsappPhoneNumberId || !agentId || !cleanDigits) {
      const missing = [];
      if (!whatsappPhoneNumberId) missing.push('ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID');
      if (!apiKey) missing.push('ELEVENLABS_API_KEY');
      if (!agentId) missing.push('ELEVENLABS_AGENT_ID');
      if (!cleanDigits) missing.push('recipientPhone');

      return res.status(200).json({
        ok: true,
        channel: 'whatsapp',
        provider: 'elevenlabs_whatsapp',
        simulated: true,
        requiresPhoneNumber: !whatsappPhoneNumberId,
        missing,
        recipient: cleanDigits || recipientPhone || customerName,
        message: cleanMessage,
        whatsappDeepLink,
        notice: whatsappPhoneNumberId
          ? `Simulated WhatsApp send (missing: ${missing.join(', ')}).`
          : 'ElevenLabs WhatsApp Business phone number is not yet linked (ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID). Logged as preview with a WhatsApp handoff link.',
        triggerType,
        timestamp: new Date().toISOString()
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
              ...(totalAmount ? [{ type: 'text', parameter_name: 'total', text: String(totalAmount) }] : [])
            ]
          }
        ];

    try {
      const elResponse = await fetch(ELEVENLABS_WHATSAPP_ENDPOINT, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          whatsapp_phone_number_id: whatsappPhoneNumberId,
          whatsapp_user_id: cleanDigits,
          template_name: resolvedTemplate,
          template_language_code: templateLanguageCode || 'en',
          template_params: builtParams,
          agent_id: agentId,
          conversation_initiation_client_data: {
            dynamic_variables: {
              customer_name: String(customerName || 'Customer'),
              order_id: String(orderId || ''),
              total_amount: String(totalAmount || ''),
              items_summary: String(itemsSummary || ''),
              automated_message: cleanMessage
            }
          }
        }),
        signal: AbortSignal.timeout(10000)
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
          timestamp: new Date().toISOString()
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
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        channel: 'whatsapp',
        provider: 'elevenlabs_whatsapp',
        error: err.message || 'Network error calling ElevenLabs WhatsApp API',
        whatsappDeepLink
      });
    }
  }

  // 3. Twilio SMS Outbound (requires Twilio phone number + credentials)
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
        timestamp: new Date().toISOString()
      });
    }

    try {
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const formBody = new URLSearchParams({
        To: toNumber,
        From: fromNumber,
        Body: cleanMessage
      });

      const twilioRes = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: formBody.toString(),
        signal: AbortSignal.timeout(10000)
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
          timestamp: new Date().toISOString()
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
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        channel: 'sms',
        provider: 'twilio_sms',
        error: err.message || 'Network error calling Twilio SMS API'
      });
    }
  }

  return res.status(400).json({ error: `Unsupported messaging channel: ${cleanChannel}` });
}
