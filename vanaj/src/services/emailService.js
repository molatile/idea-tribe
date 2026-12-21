// Brevo Email Client Service
// Calls /api/order-status-email so BREVO_API_KEY remains strictly on the server.

const getNormalizedItemDisplay = (item) => {
  const qty = Math.max(1, Number(item?.quantity) || 1);
  const rawPrice = item?.discountPrice ?? item?.price ?? item?.unitPrice ?? item?.unit_price ?? 0;
  const priceNum =
    typeof rawPrice === 'number' && Number.isFinite(rawPrice)
      ? rawPrice
      : parseInt(String(rawPrice).replace(/[^\d]/g, ''), 10) || 0;
  const lineTotalRaw = item?.lineTotal ?? item?.line_total;
  const totalItemPrice =
    typeof lineTotalRaw === 'number' && Number.isFinite(lineTotalRaw)
      ? lineTotalRaw
      : priceNum * qty;
  const unitPriceLabel = item?.discountPrice || item?.price || `₹${priceNum.toLocaleString('en-IN')}`;
  return {
    name: item?.name || item?.product_name || 'Artisan Item',
    tribe: item?.tribe || 'Handcrafted',
    qty,
    unitPriceLabel,
    totalItemPrice,
  };
};

/**
 * Formats order items into a clean plain text receipt summary
 */
export const formatItemsSummary = (items) => {
  if (!items || items.length === 0) return 'No items';
  return items
    .map((item, idx) => {
      const { name, tribe, qty, unitPriceLabel, totalItemPrice } = getNormalizedItemDisplay(item);
      return `${idx + 1}. ${name} (${tribe}) - Qty: ${qty} @ ${unitPriceLabel} = ₹${totalItemPrice.toLocaleString('en-IN')}`;
    })
    .join('\n');
};

/**
 * Checks whether Brevo is configured on the server (no secret keys exposed).
 */
export const fetchEmailServiceStatus = async () => {
  try {
    const response = await fetch('/api/order-status-email', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!response.ok) {
      return { configured: false, provider: 'brevo' };
    }
    const data = await response.json().catch(() => ({}));
    return {
      configured: Boolean(data.configured),
      provider: data.provider || 'brevo',
    };
  } catch {
    return { configured: false, provider: 'brevo' };
  }
};

/**
 * Sends automated order receipt emails via /api/order-status-email (Brevo):
 * 1. An Order Alert receipt to the configured store owner email.
 * 2. A Purchase Confirmation receipt to the Buyer.
 *
 * @param {Object} params
 * @param {Object} params.order - The order details { id, items, total, date }
 * @param {Object} params.customer - Customer details { name, email, phone, address, notes }
 * @returns {Promise<Object>}
 */
export const sendOrderReceipt = async ({ order, customer }) => {
  const response = await fetch('/api/order-status-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'order_receipt',
      order,
      customer,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.error || `Failed to send order receipt (${response.status})`);
  }

  return data;
};

/**
 * Sends an order completion email to the customer via /api/order-status-email (Brevo).
 * Requires an authenticated admin Bearer token.
 *
 * @param {Object} order - Supabase order row
 * @param {string} accessToken - Authenticated admin Supabase access token
 * @returns {Promise<{ success: true, provider: string, messageId: string | null }>}
 */
export const sendOrderCompletionEmail = async (order, accessToken) => {
  const customerEmail = String(order?.customer_email || '').trim();
  if (!customerEmail) {
    throw new Error('Customer email address is missing for this order.');
  }

  if (!accessToken) {
    throw new Error('Admin session token is missing. Please sign in again.');
  }

  const response = await fetch('/api/order-status-email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      type: 'order_completion',
      order,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.error || `Failed to send completion email (${response.status})`);
  }

  return {
    success: true,
    provider: data.provider || 'brevo',
    messageId: data.messageId || null,
  };
};

/**
 * Sends Tourism Booking notifications via /api/order-status-email (Brevo).
 */
export const sendTourismBookingEmails = async (booking) => {
  const response = await fetch('/api/order-status-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'tourism_booking',
      booking,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Failed to send tourism booking email (${response.status})`);
  }

  return data;
};
