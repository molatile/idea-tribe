// Shared Edesy Voice & WhatsApp API helpers (prefixed with _ so Vercel ignores as a function).
import crypto from 'node:crypto';

export const EDESY_WHATSAPP_ENDPOINT = 'https://voice-api.edesy.in/v1/whatsapp/messages';
export const EDESY_VOICE_CALL_ENDPOINT = 'https://voice-api.edesy.in/v1/calls';
export const EDESY_VOICE_AGENT_CALL_ENDPOINT = 'https://voice-agent.edesy.in/api/v1/calls';
export const DEFAULT_EDESY_FROM_NUMBER = '+919429491740';
export const DEFAULT_EDESY_SUPPORT_AGENT_ID = '80987'; // Vanaj Phone Support (inbound calls on +919429491740)
export const DEFAULT_ORDER_VOICE_ID = 'Dy1awEdnuMQtEftpr6Pa'; // Rahul S (ElevenLabs)

export function signOrderAudioToken(orderId) {
  const secret = (process.env.ELEVENLABS_API_KEY || process.env.EDESY_API_KEY || '').trim();
  if (!secret || !orderId) return '';
  return crypto.createHmac('sha256', secret).update(`order-audio:${String(orderId)}`).digest('hex').slice(0, 16);
}

export function verifyOrderAudioToken(orderId, sig) {
  const expected = signOrderAudioToken(orderId);
  const provided = String(sig || '').trim();
  if (!expected || !provided || expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

export function buildOrderConfirmationAudioUrl(orderId, siteOrigin = '') {
  let base = String(process.env.PUBLIC_SITE_URL || siteOrigin || 'https://www.vanaj-jhar.com')
    .trim()
    .replace(/\/+$/, '');
  if (base === 'https://vanaj-jhar.com' || base === 'http://vanaj-jhar.com') {
    base = 'https://www.vanaj-jhar.com';
  }
  const sig = signOrderAudioToken(orderId);
  return `${base}/api/tts?orderId=${encodeURIComponent(String(orderId))}&sig=${encodeURIComponent(sig)}&file=confirmation.mp3`;
}

export function buildOrderConfirmationVoiceMlUrl(orderId, siteOrigin = '') {
  const audioUrl = buildOrderConfirmationAudioUrl(orderId, siteOrigin);
  return `${audioUrl}&mode=voiceml`;
}

export function normalizePhoneDigits(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function getLast10Digits(phone) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function formatE164(phone) {
  const digits = normalizePhoneDigits(phone);
  return digits ? `+${digits}` : '';
}

export function maskPhone(phone) {
  const e164 = formatE164(phone);
  if (e164.length < 6) return e164;
  return `${e164.slice(0, 3)}XXXXXX${e164.slice(-4)}`;
}

export function buildOrderConfirmationSpeech({ orderId, customerName, items = [], totalAmount }) {
  const name = String(customerName || 'Customer').trim();
  const itemNames = Array.isArray(items) && items.length > 0
    ? items
        .map((it) => {
          const itemName = it?.name || it?.product_name || 'handcrafted item';
          const qty = Math.max(1, Number(it?.quantity) || 1);
          return qty > 1 ? `${qty} ${itemName}` : itemName;
        })
        .slice(0, 3)
        .join(', ')
    : 'your handcrafted Vanaj item';
  const extraCount = Array.isArray(items) && items.length > 3 ? ` and ${items.length - 3} more item${items.length - 3 > 1 ? 's' : ''}` : '';
  const totalNum = Math.round(Number(totalAmount) || 0);
  const amountText = totalNum > 0 ? `, total ${totalNum} rupees,` : '';
  const shortCodeMatch = String(orderId || '').match(/(\d{3,6})$/);
  const orderText = shortCodeMatch ? ` ending in ${shortCodeMatch[1]}` : '';

  return `Johar ${name}. Your Vanaj order${orderText} for ${itemNames}${extraCount}${amountText} has been confirmed. Thank you for supporting Jharkhand tribal artisans.`;
}

export function buildOrderDetailsWhatsAppMessage({ customerName, orders = [] }) {
  const name = String(customerName || 'Customer').trim();
  if (!orders.length) {
    return `Johar ${name}! We could not find any recent Vanaj orders linked to your phone number. Please reply with your Order ID (e.g. VNJ-...) or call +91 94294 91740 for help.`;
  }

  const lines = [`Johar ${name}! Here are your latest Vanaj order details:`];
  orders.slice(0, 3).forEach((order) => {
    const itemsList = Array.isArray(order.items) && order.items.length > 0
      ? order.items.map((it) => `${it.name || 'Item'} x${Math.max(1, Number(it.quantity) || 1)}`).join(', ')
      : 'Handcrafted items';
    const total = Number(order.total) > 0 ? `₹${Number(order.total).toLocaleString('en-IN')}` : '—';
    const status = String(order.status || 'confirmed').toUpperCase();
    lines.push(
      `\n• Order: ${order.id}\n  Status: ${status}\n  Items: ${itemsList}\n  Total: ${total}\n  Delivery Address: ${order.address || '—'}${order.pincode ? ` (${order.pincode})` : ''}`
    );
  });
  lines.push('\nNeed an update (like changing your address)? Reply here or call +91 94294 91740.');
  return lines.join('\n');
}

/**
 * Triggers an automated outbound phone call via Edesy to confirm a placed order.
 * Prefers Edesy Programmable Voice API (voice-api.edesy.in/v1/calls) with ElevenLabs Rahul S VoiceML
 * whenever EDESY_API_KEY is set so inbound support routing on +919429491740 (agent_id=80987) is never disturbed.
 * Uses Edesy Voice Agent (voice-agent.edesy.in/api/v1/calls) only when EDESY_ORDER_CALL_MODE=agent
 * or when EDESY_API_KEY is not configured.
 * Never throws so order creation always succeeds cleanly.
 */
export async function placeOrderConfirmationCall({
  orderId,
  customerName,
  customerPhone,
  items = [],
  totalAmount = 0,
  siteOrigin = '',
}) {
  const toNumber = formatE164(customerPhone);
  const fromNumber = formatE164(process.env.EDESY_FROM_NUMBER || DEFAULT_EDESY_FROM_NUMBER);
  const voiceAgentIdRaw = (process.env.EDESY_VOICE_AGENT_ID || '').trim();
  const voiceAgentApiKey = (process.env.EDESY_VOICE_AGENT_API_KEY || process.env.EDESY_API_KEY || '').trim();
  const voiceApiKey = (process.env.EDESY_API_KEY || '').trim();
  const orderCallMode = (process.env.EDESY_ORDER_CALL_MODE || '').trim().toLowerCase();
  const useVoiceAgent = Boolean(voiceAgentIdRaw && voiceAgentApiKey) && (orderCallMode === 'agent' || !voiceApiKey);
  const speechText = buildOrderConfirmationSpeech({
    orderId,
    customerName,
    items,
    totalAmount,
  });

  if (!toNumber) {
    return {
      ok: false,
      simulated: true,
      provider: 'edesy_voice',
      notice: 'Missing valid customer phone number for automated confirmation call.',
    };
  }

  // Option 1: Edesy AI Voice Agent API (voice-agent.edesy.in) — opt-in via EDESY_ORDER_CALL_MODE=agent
  // or fallback when EDESY_API_KEY is absent. Keeps inbound support agent (80987) separate.
  if (useVoiceAgent) {
    const parsedAgentId = /^\d+$/.test(voiceAgentIdRaw) ? Number(voiceAgentIdRaw) : voiceAgentIdRaw;
    const itemsSummary = Array.isArray(items)
      ? items.map((it) => `${it?.name || 'Item'} x${Math.max(1, Number(it?.quantity) || 1)}`).join(', ')
      : '';

    try {
      const response = await fetch(EDESY_VOICE_AGENT_CALL_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${voiceAgentApiKey}`,
          'Content-Type': 'application/json',
          ...(orderId ? { 'Idempotency-Key': `vanaj-order-${String(orderId)}` } : {}),
        },
        body: JSON.stringify({
          agentId: parsedAgentId,
          phoneNumber: toNumber,
          fromNumber,
          variables: {
            customer_name: String(customerName || 'Customer'),
            order_id: String(orderId || ''),
            items_summary: itemsSummary,
            total_amount: `Rs. ${Number(totalAmount || 0).toLocaleString('en-IN')}`,
            confirmation_message: speechText,
          },
          metadata: {
            source: 'vanaj_order_confirmation',
            orderId: String(orderId || ''),
            customerName: String(customerName || ''),
          },
        }),
        signal: AbortSignal.timeout(9000),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errMsg = data?.error?.message || data?.message || data?.detail || `Edesy Voice Agent returned ${response.status}`;
        return {
          ok: false,
          simulated: true,
          provider: 'edesy_voice_agent',
          error: typeof errMsg === 'string' ? errMsg : JSON.stringify(errMsg),
          notice: `Order saved, but confirmation call failed: ${typeof errMsg === 'string' ? errMsg : response.status}`,
        };
      }

      const callData = data?.data || data || {};
      return {
        ok: true,
        simulated: false,
        provider: 'edesy_voice_agent',
        callId: callData.id || callData.callId || callData.call_id || null,
        status: callData.status || 'queued',
        recipient: toNumber,
      };
    } catch (err) {
      return {
        ok: false,
        simulated: true,
        provider: 'edesy_voice_agent',
        error: err?.message || 'Network error calling Edesy Voice Agent API',
        notice: 'Order saved, but could not reach Edesy Voice Agent API for the confirmation call.',
      };
    }
  }

  // Option 2: Edesy Programmable Voice API (voice-api.edesy.in/v1/calls)
  // Plays ElevenLabs Rahul S audio via VoiceML play + auto-hangup; falls back to plain text if needed.
  if (voiceApiKey) {
    const hasElevenLabs = Boolean((process.env.ELEVENLABS_API_KEY || '').trim()) && Boolean(orderId);
    const sendVoiceApiCall = async (callBody) => {
      const response = await fetch(EDESY_VOICE_CALL_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${voiceApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(callBody),
        signal: AbortSignal.timeout(9000),
      });
      const data = await response.json().catch(() => ({}));
      return { response, data };
    };

    try {
      let usedVoiceMl = false;
      let result;

      if (hasElevenLabs) {
        const audioUrl = buildOrderConfirmationAudioUrl(orderId, siteOrigin);
        // Pre-warm Vercel edge cache so Edesy receives the Rahul S MP3 immediately
        try {
          await fetch(audioUrl, { method: 'GET', signal: AbortSignal.timeout(7000) });
        } catch {
          // Non-fatal: Edesy will trigger generation directly if pre-warm times out
        }

        const voiceMlUrl = buildOrderConfirmationVoiceMlUrl(orderId, siteOrigin);
        usedVoiceMl = true;
        result = await sendVoiceApiCall({
          from: fromNumber,
          to: toNumber,
          url: voiceMlUrl,
        });

        // Fallback 1: inline voiceml if answer URL rejected with 4xx
        if (!result.response.ok && result.response.status >= 400 && result.response.status < 500) {
          const urlErr = result.data?.error?.message || result.data?.message || result.data?.detail || `HTTP ${result.response.status}`;
          const audioUrl = buildOrderConfirmationAudioUrl(orderId, siteOrigin);
          result = await sendVoiceApiCall({
            from: fromNumber,
            to: toNumber,
            voiceml: {
              instructions: [
                { verb: 'play', url: audioUrl },
                { verb: 'hangup' },
              ],
            },
          });

          // Fallback 2: inline text TTS so the confirmation call still goes through
          if (!result.response.ok && result.response.status >= 400 && result.response.status < 500) {
            usedVoiceMl = false;
            const voiceMlError = result.data?.error?.message || result.data?.message || result.data?.detail || `HTTP ${result.response.status}`;
            result = await sendVoiceApiCall({
              from: fromNumber,
              to: toNumber,
              text: speechText,
            });
            if (result.response.ok) {
              const callData = result.data?.data || result.data || {};
              return {
                ok: true,
                simulated: false,
                provider: 'edesy_voice',
                callId: callData.id || callData.call_id || callData.callId || null,
                status: callData.status || 'queued',
                recipient: toNumber,
                voiceMlFallbackReason: `url=${typeof urlErr === 'string' ? urlErr : JSON.stringify(urlErr)}; voiceml=${typeof voiceMlError === 'string' ? voiceMlError : JSON.stringify(voiceMlError)}`,
              };
            }
          }
        }
      } else {
        result = await sendVoiceApiCall({
          from: fromNumber,
          to: toNumber,
          text: speechText,
        });
      }

      const { response, data } = result;
      if (!response.ok) {
        const errMsg = data?.error?.message || data?.message || data?.detail || `Edesy Voice API returned ${response.status}`;
        return {
          ok: false,
          simulated: true,
          provider: 'edesy_voice',
          error: typeof errMsg === 'string' ? errMsg : JSON.stringify(errMsg),
          notice: `Order saved, but confirmation call failed: ${typeof errMsg === 'string' ? errMsg : response.status}`,
        };
      }

      const callData = data?.data || data || {};
      return {
        ok: true,
        simulated: false,
        provider: usedVoiceMl ? 'edesy_voice_elevenlabs' : 'edesy_voice',
        callId: callData.id || callData.call_id || callData.callId || null,
        status: callData.status || 'queued',
        recipient: toNumber,
      };
    } catch (err) {
      return {
        ok: false,
        simulated: true,
        provider: 'edesy_voice',
        error: err?.message || 'Network error calling Edesy Voice API',
        notice: 'Order saved, but could not reach Edesy Voice API for the confirmation call.',
      };
    }
  }

  return {
    ok: true,
    simulated: true,
    provider: 'edesy_voice',
    recipient: toNumber,
    scriptPreview: speechText,
    notice: 'Confirmation call preview: add EDESY_API_KEY (and optionally EDESY_VOICE_AGENT_ID) in .env / Vercel to place live Edesy confirmation calls.',
  };
}

/**
 * Sends a WhatsApp message via Edesy WhatsApp Business API.
 */
export async function sendEdesyWhatsAppMessage({
  toPhone,
  message,
  customerName = 'Valued Customer',
  templateName = '',
  templateLanguageCode = '',
  templateParams = null,
  orderId = '',
  totalAmount = '',
  allowDefaultTemplate = true,
  preferTextFirst = false,
}) {
  const edesyApiKey = (process.env.EDESY_API_KEY || '').trim();
  const edesyPhoneNumberId = (process.env.EDESY_WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const resolvedTemplate =
    (templateName || '').trim() ||
    (allowDefaultTemplate ? (process.env.EDESY_WHATSAPP_TEMPLATE_NAME || '').trim() : '');
  const resolvedLang =
    (process.env.EDESY_WHATSAPP_TEMPLATE_LANG || '').trim() ||
    (templateLanguageCode || '').trim() ||
    'en_US';
  const toNumber = formatE164(toPhone);

  if (!edesyApiKey || !edesyPhoneNumberId || !toNumber) {
    const missing = [];
    if (!edesyApiKey) missing.push('EDESY_API_KEY');
    if (!edesyPhoneNumberId) missing.push('EDESY_WHATSAPP_PHONE_NUMBER_ID');
    if (!toNumber) missing.push('recipientPhone');

    return {
      ok: true,
      simulated: true,
      requiresPhoneNumber: !edesyApiKey || !edesyPhoneNumberId,
      missing,
      recipient: toNumber || String(toPhone || customerName),
      notice: !edesyApiKey || !edesyPhoneNumberId
        ? `Edesy WhatsApp is not connected yet (missing: ${missing.filter((m) => m !== 'recipientPhone').join(', ')}). Connect +91 94294 91740 in wa-connect.edesy.in to send real order messages.`
        : `Simulated WhatsApp send (missing: ${missing.join(', ')}).`,
    };
  }

  const sendPayload = async (bodyPayload) => {
    const edesyRes = await fetch(EDESY_WHATSAPP_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${edesyApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(10000),
    });
    const edesyData = await edesyRes.json().catch(() => ({}));
    return { edesyRes, edesyData };
  };

  const buildTemplatePayload = (tplName) => {
    const bodyParams = [
      { type: 'text', text: String(customerName || 'Customer') },
      ...(orderId ? [{ type: 'text', text: String(orderId) }] : []),
      ...(totalAmount ? [{ type: 'text', text: String(totalAmount) }] : []),
    ];
    const components = Array.isArray(templateParams) && templateParams.length > 0
      ? templateParams
      : [{ type: 'body', parameters: bodyParams }];

    return {
      phone_number_id: edesyPhoneNumberId,
      to: toNumber,
      type: 'template',
      template: {
        name: tplName,
        language: { code: resolvedLang },
        components,
      },
    };
  };

  const textPayload = {
    phone_number_id: edesyPhoneNumberId,
    to: toNumber,
    type: 'text',
    text: { body: message },
  };

  try {
    // If preferTextFirst is set (e.g. full order details), send full text when inside the 24h window.
    let { edesyRes, edesyData } = await sendPayload(
      preferTextFirst || !resolvedTemplate ? textPayload : buildTemplatePayload(resolvedTemplate)
    );

    // If free-form text hit the 24-hour window limit and a fallback template exists, retry with template.
    const errCode = String(edesyData?.error?.code || edesyData?.code || '').toUpperCase();
    const errText = String(edesyData?.error?.message || edesyData?.message || edesyData?.detail || '').toLowerCase();
    const isWindowExpired = errCode === 'MESSAGING_WINDOW_EXPIRED' || errText.includes('24-hour') || errText.includes('window expired');
    const fallbackTemplate = resolvedTemplate || (process.env.EDESY_WHATSAPP_TEMPLATE_NAME || '').trim();

    if (!edesyRes.ok && isWindowExpired && (preferTextFirst || !resolvedTemplate) && fallbackTemplate) {
      ({ edesyRes, edesyData } = await sendPayload(buildTemplatePayload(fallbackTemplate)));
    }

    if (!edesyRes.ok) {
      const errMsg =
        edesyData?.error?.message ||
        edesyData?.message ||
        edesyData?.detail ||
        `Edesy WhatsApp API returned ${edesyRes.status}`;
      return {
        ok: false,
        simulated: true,
        requiresPhoneNumber: edesyRes.status === 401 || edesyRes.status === 404,
        error: typeof errMsg === 'string' ? errMsg : JSON.stringify(errMsg),
        errorCode: errCode || undefined,
        recipient: toNumber,
      };
    }

    const msgData = edesyData?.data || edesyData || {};
    return {
      ok: true,
      simulated: false,
      requiresPhoneNumber: false,
      messageId: msgData.id || null,
      wamid: msgData.wamid || null,
      status: msgData.status || 'queued',
      recipient: toNumber,
    };
  } catch (err) {
    return {
      ok: false,
      simulated: true,
      error: err?.message || 'Network error calling Edesy WhatsApp API',
      recipient: toNumber,
      networkError: true,
    };
  }
}
