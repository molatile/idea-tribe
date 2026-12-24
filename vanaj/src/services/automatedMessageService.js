// Automated Messaging Client Service (In-App Agent, Edesy WhatsApp, ElevenLabs WhatsApp, Twilio SMS)

const AUTO_MESSAGES_STORAGE_KEY = 'vanaj_automated_messages';
const MAX_STORED_MESSAGES = 25;

export function getAutomatedMessageLog() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(AUTO_MESSAGES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function clearAutomatedMessageLog() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(AUTO_MESSAGES_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('vanaj:automated-message', { detail: { cleared: true } }));
  } catch {}
}

function appendAutomatedMessageLog(entry) {
  if (typeof window === 'undefined') return entry;
  try {
    const current = getAutomatedMessageLog();
    const next = [entry, ...current].slice(0, MAX_STORED_MESSAGES);
    localStorage.setItem(AUTO_MESSAGES_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('vanaj:automated-message', { detail: entry }));
  } catch {}
  return entry;
}

export function buildOrderConfirmationMessage({ orderId, customerName, itemsSummary, totalAmount }) {
  const name = (customerName || 'Valued Customer').trim();
  const total = totalAmount ? ` (Total: ${String(totalAmount).startsWith('₹') ? totalAmount : `₹${Number(totalAmount).toLocaleString('en-IN')}`})` : '';
  const itemsText = itemsSummary ? ` Items: ${itemsSummary}.` : '';
  return `Johar ${name}! Your Vanaj artisan order ${orderId || ''} is confirmed${total}.${itemsText} Our team will share tracking updates shortly. Helpline: +91 94294 91740.`.replace(/\s+/g, ' ').trim();
}

export function buildCartReminderMessage({ customerName, itemsSummary, totalAmount }) {
  const name = (customerName || 'Friend').trim();
  return `Johar ${name}! You left handcrafted tribal items in your Vanaj cart (${itemsSummary || 'selected crafts'}, ${totalAmount || ''}). Reply or open Vanaj Checkout anytime to complete your order!`.replace(/\s+/g, ' ').trim();
}

export async function sendAutomatedMessage({
  channel = 'in_app',
  recipientPhone = '',
  customerName = 'Valued Customer',
  message = '',
  templateName = '',
  templateLanguageCode = 'en',
  orderId = '',
  totalAmount = '',
  itemsSummary = '',
  triggerType = 'manual'
} = {}) {
  const cleanMessage = (message || '').trim() || buildOrderConfirmationMessage({ orderId, customerName, itemsSummary, totalAmount });
  const payload = {
    channel,
    recipientPhone,
    customerName,
    message: cleanMessage,
    templateName,
    templateLanguageCode,
    orderId,
    totalAmount,
    itemsSummary,
    triggerType
  };

  try {
    const response = await fetch('/api/automated-message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));

    const entry = {
      id: `automsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      channel: data.channel || channel,
      provider: data.provider || channel,
      simulated: Boolean(data.simulated),
      halted: Boolean(data.halted),
      requiresPhoneNumber: Boolean(data.requiresPhoneNumber),
      ok: response.ok && data.ok !== false,
      recipient: data.recipient || recipientPhone || customerName,
      message: data.message || cleanMessage,
      messageId: data.messageId || null,
      wamid: data.wamid || null,
      status: data.status || null,
      whatsappDeepLink: data.whatsappDeepLink || null,
      notice: data.notice || data.error || null,
      orderId: orderId || null,
      triggerType,
      timestamp: data.timestamp || new Date().toISOString()
    };

    return appendAutomatedMessageLog(entry);
  } catch (err) {
    const fallbackDigits = String(recipientPhone || '').replace(/[^\d]/g, '');
    const entry = {
      id: `automsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      channel,
      provider: 'local_fallback',
      simulated: true,
      requiresPhoneNumber: channel !== 'in_app',
      ok: true,
      recipient: recipientPhone || customerName,
      message: cleanMessage,
      whatsappDeepLink: `https://wa.me/${fallbackDigits || '919341931941'}?text=${encodeURIComponent(cleanMessage)}`,
      notice: err?.message || 'Saved locally (offline preview).',
      orderId: orderId || null,
      triggerType,
      timestamp: new Date().toISOString()
    };
    return appendAutomatedMessageLog(entry);
  }
}
