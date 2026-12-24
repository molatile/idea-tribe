export function parseOrderPrice(priceStr) {
  if (typeof priceStr === 'number' && Number.isFinite(priceStr)) {
    return priceStr;
  }
  if (!priceStr) return 0;
  return parseInt(String(priceStr).replace(/[^\d]/g, ''), 10) || 0;
}

export function normalizeOrderItems(items = []) {
  return (items || []).map((item) => {
    const unitPrice = parseOrderPrice(item.discountPrice || item.price);
    const quantity = Math.max(1, Number(item.quantity) || 1);
    return {
      id: String(item.id || ''),
      name: String(item.name || 'Handcrafted Item'),
      tribe: String(item.tribe || ''),
      price: String(item.discountPrice || item.price || `₹${unitPrice}`),
      unitPrice,
      quantity,
      lineTotal: unitPrice * quantity,
      image: String(item.image || ''),
    };
  });
}

/**
 * Persists a customer order and its line items via the serverless /api/create-order endpoint
 * BEFORE sending receipt emails. The server enforces status = 'confirmed' and sets
 * confirmation_email_sent_at so the browser can never set any other status.
 * Throws an error if the request fails or the server rejects the order.
 */
export async function createOrderInSupabase({ order, customer }) {
  const normalizedItems = normalizeOrderItems(order?.items);
  if (normalizedItems.length === 0) {
    throw new Error('Cannot place an order with no items.');
  }

  const computedTotal = normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const totalAmount = Number(order?.total) > 0 ? Number(order.total) : computedTotal;

  const response = await fetch('/api/create-order', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      order: {
        id: order?.id,
        items: normalizedItems,
        total: totalAmount,
      },
      customer: {
        name: String(customer?.name || '').trim(),
        email: String(customer?.email || '').trim(),
        phone: String(customer?.phone || '').trim(),
        address: String(customer?.rawAddress || customer?.address || '').trim(),
        rawAddress: String(customer?.rawAddress || customer?.address || '').trim(),
        pincode: String(customer?.pincode || '').trim(),
        notes: String(customer?.notes || '').trim(),
      },
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || 'Failed to save your order. Please try again.');
  }

  return {
    orderId: payload.orderId || order?.id,
    status: payload.status || 'confirmed',
    confirmation_email_sent_at: payload.confirmation_email_sent_at || null,
    items: payload.items || normalizedItems,
    total: payload.total ?? totalAmount,
    confirmationCall: payload.confirmationCall || null,
  };
}
