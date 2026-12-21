// Server-side Brevo Transactional Email helper
// Uses the exact Vanaj HTML email designs (parchment #FDF0E0, espresso #1A0F08, gold #C9952A, green #2D6A4F).
// Keeps BREVO_API_KEY strictly on the server (never exposed to browser bundles).

const BREVO_SMTP_EMAIL_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getBrevoConfig() {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const receiptEmail = (
    process.env.BREVO_RECEIPT_EMAIL ||
    'orders@vanaj.org'
  ).trim();
  const senderEmail = (process.env.BREVO_SENDER_EMAIL || receiptEmail).trim();
  const senderName = (process.env.BREVO_SENDER_NAME || 'Vanaj Tribal Heritage').trim();

  return {
    apiKey,
    senderEmail,
    senderName,
    receiptEmail,
  };
}

export function isBrevoConfigured() {
  const { apiKey, senderEmail } = getBrevoConfig();
  return Boolean(
    apiKey &&
      !apiKey.includes('your_') &&
      senderEmail &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)
  );
}

export async function sendBrevoEmail({ to, replyTo, subject, htmlContent, textContent }) {
  const { apiKey, senderEmail, senderName } = getBrevoConfig();

  if (!isBrevoConfigured()) {
    throw new Error(
      'Brevo is not configured on the server. Set BREVO_API_KEY and BREVO_SENDER_EMAIL in your environment.'
    );
  }

  const recipients = (Array.isArray(to) ? to : [to])
    .filter((r) => r && r.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(r.email).trim()))
    .map((r) => ({
      email: String(r.email).trim(),
      ...(r.name ? { name: String(r.name).trim() } : {}),
    }));

  if (recipients.length === 0) {
    throw new Error('No valid recipient email address provided.');
  }

  const payload = {
    sender: {
      name: senderName,
      email: senderEmail,
    },
    to: recipients,
    subject: String(subject || 'Notification from Vanaj'),
    htmlContent: String(htmlContent || ''),
    ...(textContent ? { textContent: String(textContent) } : {}),
  };

  if (replyTo?.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(replyTo.email).trim())) {
    payload.replyTo = {
      email: String(replyTo.email).trim(),
      ...(replyTo.name ? { name: String(replyTo.name).trim() } : {}),
    };
  }

  const response = await fetch(BREVO_SMTP_EMAIL_ENDPOINT, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const errMsg =
      data?.message || data?.error || `Brevo API error (${response.status})`;
    const err = new Error(errMsg);
    err.status = response.status;
    err.details = data;
    throw err;
  }

  return {
    ok: true,
    messageId: data?.messageId || null,
  };
}

function getNormalizedItem(item) {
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
    name: String(item?.name || item?.product_name || 'Artisan Item'),
    tribe: String(item?.tribe || 'Handcrafted'),
    qty,
    unitPriceLabel: String(unitPriceLabel),
    totalItemPrice,
  };
}

export function formatItemsPlain(items = []) {
  if (!Array.isArray(items) || items.length === 0) return 'No items';
  return items
    .map((item, idx) => {
      const { name, tribe, qty, unitPriceLabel, totalItemPrice } = getNormalizedItem(item);
      return `${idx + 1}. ${name} (${tribe}) - Qty: ${qty} @ ${unitPriceLabel} = ₹${totalItemPrice.toLocaleString('en-IN')}`;
    })
    .join('\n');
}

export function formatItemsTableRowsHtml(items = []) {
  if (!Array.isArray(items) || items.length === 0) {
    return '<tr><td colspan="4" style="padding: 12px 8px; color: #78716C;">No items</td></tr>';
  }
  return items
    .map((item) => {
      const { name, tribe, qty, unitPriceLabel, totalItemPrice } = getNormalizedItem(item);
      return `
        <tr style="border-bottom: 1px solid #EAD8C0;">
          <td style="padding: 12px 8px; font-size: 14px; color: #1A0F08; vertical-align: top;">
            <strong style="color: #1A0F08; font-size: 14px;">${escapeHtml(name)}</strong><br/>
            <span style="font-size: 12px; color: #78716C;">${escapeHtml(tribe)}</span>
          </td>
          <td style="padding: 12px 8px; font-size: 14px; text-align: center; color: #44403C; vertical-align: top;">${qty}</td>
          <td style="padding: 12px 8px; font-size: 14px; text-align: right; color: #44403C; vertical-align: top;">${escapeHtml(unitPriceLabel)}</td>
          <td style="padding: 12px 8px; font-size: 14px; text-align: right; font-weight: 700; color: #C9952A; vertical-align: top;">₹${totalItemPrice.toLocaleString('en-IN')}</td>
        </tr>
      `;
    })
    .join('');
}

export function buildOrderEmails({ order, customer }) {
  const { receiptEmail } = getBrevoConfig();
  const orderId = String(order?.id || 'VNJ-ORDER');
  const orderDate = String(
    order?.date ||
      new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
  );
  const items = Array.isArray(order?.items) ? order.items : [];
  const itemsCount = items.reduce((sum, item) => sum + (Math.max(1, Number(item?.quantity) || 1)), 0);
  const totalNum = Number(order?.total) || 0;
  const formattedTotal = `₹${totalNum.toLocaleString('en-IN')}`;
  const customerName = String(customer?.name || 'Valued Customer');
  const buyerEmail = String(customer?.email || '').trim();
  const phone = String(customer?.phone || 'Not provided');
  const address = String(customer?.address || 'Standard Delivery');
  const notes = String(customer?.notes || 'None');
  const plainSummary = formatItemsPlain(items);
  const itemsHtml = formatItemsTableRowsHtml(items);

  // 1. Admin New Order Alert (Vanaj template design)
  const adminText = [
    `New order placed by ${customerName}!`,
    ``,
    `Order ID: #${orderId}`,
    `Date: ${orderDate}`,
    `Total: ${formattedTotal} (${itemsCount} item(s))`,
    ``,
    `Customer Details:`,
    `- Name: ${customerName}`,
    `- Phone: ${phone}`,
    `- Email: ${buyerEmail || 'Not provided'}`,
    `- Delivery Address: ${address}`,
    `- Notes: ${notes}`,
    ``,
    `Items Ordered:`,
    plainSummary,
  ].join('\n');

  const adminHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>New Order Alert - Vanaj Admin</title>
</head>
<body style="margin: 0; padding: 24px 10px; background-color: #FDF0E0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">

  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 620px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 8px 24px rgba(44, 26, 14, 0.12); border: 1px solid #EAD8C0;">

    <!-- Urgent Alert Header -->
    <tr>
      <td style="background-color: #1A0F08; border-bottom: 5px solid #C9952A; padding: 28px 24px;">
        <span style="background-color: #8B1A1A; color: #ffffff; font-size: 11px; font-weight: 800; text-transform: uppercase; padding: 4px 10px; border-radius: 4px; letter-spacing: 1px; display: inline-block;">
          ⚡ Fulfillment Required
        </span>
        <h1 style="color: #ffffff; font-size: 24px; font-weight: 800; margin: 10px 0 4px 0;">
          New Marketplace Order Received!
        </h1>
        <p style="color: #C9952A; font-size: 14px; margin: 0; font-weight: 600;">
          Order #${escapeHtml(orderId)} • ${escapeHtml(orderDate)}
        </p>
      </td>
    </tr>

    <!-- Body Container -->
    <tr>
      <td style="padding: 24px;">

        <!-- Urgent Details Grid -->
        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 20px;">
          <tr>
            <!-- Customer Card -->
            <td width="48%" style="vertical-align: top; background-color: #FAF6F0; border: 1px solid #EAD8C0; border-radius: 10px; padding: 14px;">
              <strong style="color: #8B5E3C; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; display: block; margin-bottom: 6px;">
                👤 Customer Details:
              </strong>
              <div style="font-size: 16px; font-weight: 800; color: #1A0F08;">
                ${escapeHtml(customerName)}
              </div>
              <div style="font-size: 13px; color: #44403C; margin-top: 6px;">
                📞 <a href="tel:${escapeHtml(phone)}" style="color: #2D6A4F; font-weight: 700; text-decoration: none;">${escapeHtml(phone)}</a>
              </div>
              <div style="font-size: 13px; color: #44403C; margin-top: 4px;">
                ✉️ <a href="mailto:${escapeHtml(buyerEmail || receiptEmail)}" style="color: #2D6A4F; text-decoration: none;">${escapeHtml(buyerEmail || 'Not provided')}</a>
              </div>
            </td>

            <td width="4%">&nbsp;</td>

            <!-- Cash to Collect Box -->
            <td width="48%" style="vertical-align: top; background: linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%); border: 2px solid #C9952A; border-radius: 10px; padding: 14px;">
              <strong style="color: #78350F; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; display: block; margin-bottom: 4px;">
                💰 Payment to Collect:
              </strong>
              <div style="font-size: 24px; font-weight: 800; color: #8B1A1A;">
                ${escapeHtml(formattedTotal)}
              </div>
              <div style="font-size: 12px; color: #92400E; margin-top: 4px; font-weight: 600;">
                Mode: Cash / UPI on Delivery
              </div>
              <div style="font-size: 12px; color: #92400E; margin-top: 2px;">
                Total Items: <strong>${itemsCount} item(s)</strong>
              </div>
            </td>
          </tr>
        </table>

        <!-- Shipping / Delivery Address (Formatted for Courier) -->
        <div style="background-color: #FAF6F0; border-left: 5px solid #2D6A4F; border-radius: 6px; padding: 14px 18px; margin-bottom: 22px; border-top: 1px solid #EAD8C0; border-right: 1px solid #EAD8C0; border-bottom: 1px solid #EAD8C0;">
          <strong style="color: #2D6A4F; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; display: block; margin-bottom: 4px;">
            📦 Courier Shipping Address:
          </strong>
          <div style="font-size: 14px; color: #1A0F08; line-height: 1.5; font-family: monospace; white-space: pre-line;">${escapeHtml(address)}</div>
          <div style="font-size: 12px; color: #78716C; margin-top: 8px;">
            <strong>Customer Instructions/Notes:</strong> ${escapeHtml(notes)}
          </div>
        </div>

        <!-- Items Table -->
        <div style="border-bottom: 2px solid #C9952A; padding-bottom: 6px; margin-bottom: 12px;">
          <strong style="color: #1A0F08; font-size: 13px; text-transform: uppercase; letter-spacing: 1px;">
            🛍️ Items to Pack &amp; Dispatch:
          </strong>
        </div>

        <table width="100%" cellpadding="10" cellspacing="0" style="border-collapse: collapse; margin-bottom: 20px; font-size: 13px;">
          <thead>
            <tr style="background-color: #1A0F08; color: #FDF0E0; font-size: 12px; text-transform: uppercase;">
              <th align="left" style="padding: 10px 8px; border-top-left-radius: 8px;">Product &amp; Tribe</th>
              <th align="center" style="padding: 10px 8px;">Qty</th>
              <th align="right" style="padding: 10px 8px;">Unit Price</th>
              <th align="right" style="padding: 10px 8px; border-top-right-radius: 8px;">Line Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        <!-- Quick Action Tip -->
        <div style="background-color: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 8px; padding: 12px 16px; font-size: 13px; color: #166534;">
          💡 <em>Fulfillment Tip:</em> Click <strong>"Reply"</strong> in your email client to instantly email <strong>${escapeHtml(customerName)}</strong> with a tracking link or shipping update.
        </div>

      </td>
    </tr>

    <!-- Footer -->
    <tr>
      <td style="background-color: #1A0F08; padding: 18px 20px; text-align: center; border-top: 3px solid #C9952A;">
        <p style="color: #FDF0E0; font-size: 12px; font-weight: 700; margin: 0 0 4px 0;">
          Vanaj Admin Order Alert
        </p>
        <div style="color: #C9952A; font-size: 11px;">
          ✦ Empowering Tribal Communities • Preserving Indigenous Culture ✦
        </div>
      </td>
    </tr>

  </table>

</body>
</html>`;

  // 2. Buyer Order Confirmation Receipt (Vanaj template design)
  const buyerText = [
    `Dhanyawaad, ${customerName}!`,
    ``,
    `Your order has been recorded. Your purchase directly empowers indigenous tribal artisans and preserves ancestral crafts.`,
    ``,
    `Order Number: #${orderId}`,
    `Order Date: ${orderDate}`,
    `Payment Mode: Cash / UPI on Delivery`,
    `Grand Total to Pay: ${formattedTotal}`,
    `Delivery Destination: ${address}`,
    `Customer Phone: ${phone}`,
    ``,
    `Items in Your Package:`,
    plainSummary,
    ``,
    `Need assistance or changes? Reply to this email or write to ${receiptEmail}.`,
  ].join('\n');

  const buyerHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Order Confirmation - Vanaj</title>
</head>
<body style="margin: 0; padding: 24px 10px; background-color: #FDF0E0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">

  <!-- Main Email Card -->
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 8px 24px rgba(44, 26, 14, 0.12); border: 1px solid #EAD8C0;">

    <!-- Colorful Tribal Header -->
    <tr>
      <td style="background: linear-gradient(135deg, #1A0F08 0%, #2D6A4F 65%, #1B4332 100%); padding: 36px 24px 28px 24px; text-align: center; border-bottom: 5px solid #C9952A;">

        <!-- Tribal Badge -->
        <div style="display: inline-block; background-color: rgba(201, 149, 42, 0.2); border: 1px solid #C9952A; color: #FDF0E0; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; padding: 5px 14px; border-radius: 20px; margin-bottom: 12px;">
          ✦ Authentic Tribal Heritage ✦
        </div>

        <h1 style="color: #ffffff; font-size: 26px; font-weight: 800; margin: 0 0 6px 0; letter-spacing: 0.5px;">
          वनज • VANAJ
        </h1>
        <p style="color: #E2D9CC; font-size: 14px; margin: 0; font-weight: 500;">
          Order Confirmation &amp; Purchase Receipt
        </p>
      </td>
    </tr>

    <!-- Body Container -->
    <tr>
      <td style="padding: 28px 24px 20px 24px;">

        <!-- Success Greeting Pill -->
        <div style="background-color: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 10px; padding: 14px 18px; margin-bottom: 22px;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td width="36" style="vertical-align: top; font-size: 22px;">🎉</td>
              <td style="font-size: 14px; color: #166534; line-height: 1.5;">
                <strong style="color: #14532D; font-size: 15px;">Dhanyawaad, ${escapeHtml(customerName)}!</strong><br/>
                Your order has been recorded. Your purchase directly empowers indigenous tribal artisans and preserves ancestral crafts.
              </td>
            </tr>
          </table>
        </div>

        <!-- Order Meta Grid -->
        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 24px;">
          <tr>
            <!-- Order ID Card -->
            <td width="48%" style="background-color: #FAF6F0; border: 1px solid #EAD8C0; border-radius: 10px; padding: 12px 14px; vertical-align: top;">
              <span style="font-size: 11px; text-transform: uppercase; font-weight: 700; color: #8B5E3C; letter-spacing: 0.5px; display: block; margin-bottom: 4px;">
                Order Number
              </span>
              <span style="font-size: 15px; font-weight: 700; color: #1A0F08; font-family: monospace;">
                #${escapeHtml(orderId)}
              </span>
              <span style="display: block; font-size: 12px; color: #78716C; margin-top: 2px;">
                ${escapeHtml(orderDate)}
              </span>
            </td>

            <td width="4%">&nbsp;</td>

            <!-- Payment Badge Card -->
            <td width="48%" style="background-color: #FAF6F0; border: 1px solid #EAD8C0; border-radius: 10px; padding: 12px 14px; vertical-align: top;">
              <span style="font-size: 11px; text-transform: uppercase; font-weight: 700; color: #8B5E3C; letter-spacing: 0.5px; display: block; margin-bottom: 4px;">
                Payment Mode
              </span>
              <span style="display: inline-block; background-color: #2D6A4F; color: #ffffff; font-size: 12px; font-weight: 700; padding: 3px 8px; border-radius: 6px;">
                Cash / UPI on Delivery
              </span>
              <span style="display: block; font-size: 11px; color: #78716C; margin-top: 4px;">
                Pay at your doorstep
              </span>
            </td>
          </tr>
        </table>

        <!-- Section Heading: Items -->
        <div style="border-bottom: 2px solid #C9952A; padding-bottom: 6px; margin-bottom: 12px;">
          <span style="color: #2C1A0E; font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px;">
            🛍️ Items in Your Package
          </span>
        </div>

        <!-- Products Table -->
        <table width="100%" cellpadding="10" cellspacing="0" style="border-collapse: collapse; margin-bottom: 18px; font-size: 13px;">
          <thead>
            <tr style="background-color: #2D6A4F; color: #ffffff; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px;">
              <th align="left" style="padding: 10px 8px; border-top-left-radius: 8px;">Product &amp; Tribe</th>
              <th align="center" style="padding: 10px 8px;">Qty</th>
              <th align="right" style="padding: 10px 8px;">Unit Price</th>
              <th align="right" style="padding: 10px 8px; border-top-right-radius: 8px;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        <!-- Total Calculation Card -->
        <div style="background: linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%); border: 2px solid #C9952A; border-radius: 12px; padding: 16px 20px; margin-bottom: 24px;">
          <table width="100%" cellpadding="4" cellspacing="0">
            <tr>
              <td style="font-size: 13px; color: #78350F;">Delivery &amp; Shipping:</td>
              <td align="right" style="font-size: 13px; color: #2D6A4F; font-weight: 700;">
                FREE (Artisan Subsidized)
              </td>
            </tr>
            <tr style="border-top: 1px dashed #D97706;">
              <td style="font-size: 16px; font-weight: 800; color: #1A0F08; padding-top: 10px;">
                Grand Total to Pay:
              </td>
              <td align="right" style="font-size: 22px; font-weight: 800; color: #8B1A1A; padding-top: 10px;">
                ${escapeHtml(formattedTotal)}
              </td>
            </tr>
          </table>
        </div>

        <!-- Delivery Address Card (Terracotta Accent) -->
        <div style="background-color: #FAF6F0; border-left: 5px solid #8B1A1A; border-radius: 6px; padding: 14px 18px; margin-bottom: 24px; border-top: 1px solid #EAD8C0; border-right: 1px solid #EAD8C0; border-bottom: 1px solid #EAD8C0;">
          <span style="font-size: 12px; font-weight: 800; color: #8B1A1A; text-transform: uppercase; letter-spacing: 0.5px; display: block; margin-bottom: 6px;">
            📍 Delivery Destination:
          </span>
          <div style="font-size: 14px; color: #1A0F08; line-height: 1.5; font-family: monospace; white-space: pre-line;">${escapeHtml(address)}</div>
          <div style="font-size: 13px; color: #78716C; margin-top: 8px;">
            📞 <strong>Customer Phone:</strong> ${escapeHtml(phone)}
          </div>
        </div>

        <!-- Artisan Impact Note -->
        <div style="background-color: #F5EDD9; border-radius: 10px; padding: 14px 18px; text-align: center; border: 1px dashed #C9952A; margin-bottom: 10px;">
          <p style="color: #2C1A0E; font-size: 13px; font-style: italic; margin: 0; line-height: 1.5;">
            "Every thread woven, metal cast, and pot shaped tells the living story of indigenous heritage."
          </p>
        </div>

      </td>
    </tr>

    <!-- Footer -->
    <tr>
      <td style="background-color: #1A0F08; padding: 22px 20px; text-align: center; border-top: 3px solid #C9952A;">
        <p style="color: #FDF0E0; font-size: 13px; font-weight: 700; margin: 0 0 6px 0; letter-spacing: 0.5px;">
          Vanaj Tribal Heritage Marketplace
        </p>
        <p style="color: #A8A29E; font-size: 11px; margin: 0 0 10px 0; line-height: 1.4;">
          This confirmation was sent to ${escapeHtml(buyerEmail)}.<br/>
          Need assistance or changes? Simply reply to this email or write to <a href="mailto:${escapeHtml(receiptEmail)}" style="color: #C9952A; text-decoration: none;">${escapeHtml(receiptEmail)}</a>.
        </p>
        <div style="color: #C9952A; font-size: 11px;">
          ✦ Empowering Tribal Communities • Preserving Indigenous Culture ✦
        </div>
      </td>
    </tr>

  </table>

</body>
</html>`;

  return {
    admin: {
      subject: `New Vanaj Order #${orderId} — ${formattedTotal}`,
      htmlContent: adminHtml,
      textContent: adminText,
    },
    buyer: {
      subject: `Your Vanaj Order #${orderId} is Confirmed`,
      htmlContent: buyerHtml,
      textContent: buyerText,
    },
  };
}

export function buildOrderCompletionEmail(order) {
  const { receiptEmail } = getBrevoConfig();
  const orderId = String(order?.id || 'VNJ-ORDER');
  const customerName = String(order?.customer_name || 'Valued Patron').trim();
  const buyerEmail = String(order?.customer_email || '').trim();
  const items = Array.isArray(order?.items) ? order.items : [];
  const totalNum = Number(order?.total) || 0;
  const formattedTotal = `₹${totalNum.toLocaleString('en-IN')}`;
  const fullAddress = order?.pincode
    ? `${order.address || 'Standard Delivery'} - PIN: ${order.pincode}`
    : order?.address || 'Standard Delivery';
  const plainSummary = formatItemsPlain(items);
  const itemsHtml = formatItemsTableRowsHtml(items);

  const textContent = [
    `Johar ${customerName}!`,
    ``,
    `Your Vanaj order (#${orderId}) has been marked as COMPLETED.`,
    ``,
    `Thank you for supporting indigenous artisans of Jharkhand.`,
    ``,
    `Order Summary:`,
    plainSummary,
    ``,
    `Total: ${formattedTotal}`,
    `Delivery Address: ${fullAddress}`,
  ].join('\n');

  const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Order Completed - Vanaj</title>
</head>
<body style="margin: 0; padding: 24px 10px; background-color: #FDF0E0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 8px 24px rgba(44, 26, 14, 0.12); border: 1px solid #EAD8C0;">
    <tr>
      <td style="background: linear-gradient(135deg, #1A0F08 0%, #2D6A4F 65%, #1B4332 100%); padding: 36px 24px 28px 24px; text-align: center; border-bottom: 5px solid #C9952A;">
        <div style="display: inline-block; background-color: rgba(201, 149, 42, 0.2); border: 1px solid #C9952A; color: #FDF0E0; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; padding: 5px 14px; border-radius: 20px; margin-bottom: 12px;">
          ✦ Order Fulfilled ✦
        </div>
        <h1 style="color: #ffffff; font-size: 26px; font-weight: 800; margin: 0 0 6px 0;">
          वनज • VANAJ
        </h1>
        <p style="color: #E2D9CC; font-size: 14px; margin: 0;">
          Your Order #${escapeHtml(orderId)} is Completed
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding: 28px 24px 20px 24px;">
        <div style="background-color: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 10px; padding: 14px 18px; margin-bottom: 22px; font-size: 14px; color: #166534; line-height: 1.5;">
          <strong style="color: #14532D; font-size: 15px;">Johar, ${escapeHtml(customerName)}!</strong><br/>
          Your Vanaj order <strong>#${escapeHtml(orderId)}</strong> has been marked as <strong>Completed &amp; Fulfilled</strong>. Thank you for supporting indigenous artisans of Jharkhand.
        </div>

        <table width="100%" cellpadding="10" cellspacing="0" style="border-collapse: collapse; margin-bottom: 18px; font-size: 13px;">
          <thead>
            <tr style="background-color: #2D6A4F; color: #ffffff; font-size: 12px; text-transform: uppercase;">
              <th align="left" style="padding: 10px 8px; border-top-left-radius: 8px;">Product &amp; Tribe</th>
              <th align="center" style="padding: 10px 8px;">Qty</th>
              <th align="right" style="padding: 10px 8px;">Unit Price</th>
              <th align="right" style="padding: 10px 8px; border-top-right-radius: 8px;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        <div style="background: linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%); border: 2px solid #C9952A; border-radius: 12px; padding: 14px 20px; margin-bottom: 22px;">
          <table width="100%">
            <tr>
              <td style="font-size: 15px; font-weight: 800; color: #1A0F08;">Order Total:</td>
              <td align="right" style="font-size: 20px; font-weight: 800; color: #8B1A1A;">${escapeHtml(formattedTotal)}</td>
            </tr>
          </table>
        </div>

        <div style="background-color: #FAF6F0; border-left: 5px solid #2D6A4F; border-radius: 6px; padding: 14px 18px; margin-bottom: 16px; border-top: 1px solid #EAD8C0; border-right: 1px solid #EAD8C0; border-bottom: 1px solid #EAD8C0;">
          <strong style="color: #2D6A4F; font-size: 12px; text-transform: uppercase; display: block; margin-bottom: 4px;">📍 Delivery Address:</strong>
          <div style="font-size: 14px; color: #1A0F08; font-family: monospace; white-space: pre-line;">${escapeHtml(fullAddress)}</div>
        </div>
      </td>
    </tr>
    <tr>
      <td style="background-color: #1A0F08; padding: 22px 20px; text-align: center; border-top: 3px solid #C9952A;">
        <p style="color: #FDF0E0; font-size: 13px; font-weight: 700; margin: 0 0 6px 0;">Vanaj Tribal Heritage Marketplace</p>
        <p style="color: #A8A29E; font-size: 11px; margin: 0 0 8px 0;">
          Sent to ${escapeHtml(buyerEmail)}. Reply or write to <a href="mailto:${escapeHtml(receiptEmail)}" style="color: #C9952A; text-decoration: none;">${escapeHtml(receiptEmail)}</a>.
        </p>
        <div style="color: #C9952A; font-size: 11px;">✦ Empowering Tribal Communities • Preserving Indigenous Culture ✦</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `Your Vanaj Order #${orderId} is Completed`,
    htmlContent,
    textContent,
  };
}

export function buildTourismEmails(booking) {
  const { receiptEmail } = getBrevoConfig();
  const bookingId = String(booking?.id || booking?.bookingId || `VNJ-TRM-${Date.now().toString(36).toUpperCase()}`);
  const destinationName = String(booking?.destination_name || booking?.destinationName || 'Jharkhand Heritage Experience');
  const bookingType = String(booking?.booking_type || booking?.bookingType || 'destination');
  const preferredDate = String(booking?.preferred_date || booking?.preferredDate || 'Flexible');
  const guests = Number(booking?.guests) || 1;
  const duration = String(booking?.duration || 'Full Day');
  const customerName = String(booking?.customer_name || booking?.customerName || 'Traveler');
  const customerPhone = String(booking?.customer_phone || booking?.customerPhone || 'Not provided');
  const travelerEmail = String(booking?.customer_email || booking?.customerEmail || '').trim();
  const pickupLocation = String(booking?.pickup_location || booking?.pickupLocation || 'To be confirmed');
  const notes = String(booking?.notes || 'None');

  const adminText = [
    `New Tourism Booking Request (${bookingId})`,
    `Experience: ${destinationName} (${bookingType})`,
    `Preferred Date: ${preferredDate} | Guests: ${guests} | Duration: ${duration}`,
    ``,
    `Traveler Details:`,
    `- Name: ${customerName}`,
    `- Phone / WhatsApp: ${customerPhone}`,
    `- Email: ${travelerEmail || 'Not provided'}`,
    `- City / Pickup: ${pickupLocation}`,
    `- Notes: ${notes}`,
  ].join('\n');

  const adminHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>New Tourism Booking - Vanaj</title></head>
<body style="margin: 0; padding: 24px 10px; background-color: #FDF0E0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 8px 24px rgba(44, 26, 14, 0.12); border: 1px solid #EAD8C0;">
    <tr>
      <td style="background-color: #1A0F08; border-bottom: 5px solid #C9952A; padding: 28px 24px;">
        <span style="background-color: #2D6A4F; color: #ffffff; font-size: 11px; font-weight: 800; text-transform: uppercase; padding: 4px 10px; border-radius: 4px; letter-spacing: 1px; display: inline-block;">
          🧭 Tourism Request
        </span>
        <h1 style="color: #ffffff; font-size: 22px; font-weight: 800; margin: 10px 0 4px 0;">
          ${escapeHtml(destinationName)}
        </h1>
        <p style="color: #C9952A; font-size: 13px; margin: 0;">Booking #${escapeHtml(bookingId)} • ${escapeHtml(bookingType)}</p>
      </td>
    </tr>
    <tr>
      <td style="padding: 24px;">
        <div style="background-color: #FAF6F0; border: 1px solid #EAD8C0; border-radius: 10px; padding: 16px; font-size: 14px; color: #1A0F08; line-height: 1.7;">
          <div><strong>Preferred Date:</strong> ${escapeHtml(preferredDate)}</div>
          <div><strong>Guests:</strong> ${guests}</div>
          <div><strong>Duration:</strong> ${escapeHtml(duration)}</div>
          <div><strong>Traveler Name:</strong> ${escapeHtml(customerName)}</div>
          <div><strong>Phone / WhatsApp:</strong> ${escapeHtml(customerPhone)}</div>
          <div><strong>Email:</strong> ${escapeHtml(travelerEmail || 'Not provided')}</div>
          <div><strong>Pickup Location:</strong> ${escapeHtml(pickupLocation)}</div>
          <div><strong>Notes:</strong> ${escapeHtml(notes)}</div>
        </div>
      </td>
    </tr>
    <tr>
      <td style="background-color: #1A0F08; padding: 18px 20px; text-align: center; border-top: 3px solid #C9952A;">
        <div style="color: #C9952A; font-size: 11px;">✦ Vanaj Tribal Heritage Tourism ✦</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const travelerText = [
    `Johar ${customerName}!`,
    `We have received your tourism booking request (${bookingId}) for ${destinationName}.`,
    `Preferred Date: ${preferredDate} | Guests: ${guests} | Duration: ${duration}`,
    `Our Vanaj coordinator will contact you soon on ${customerPhone} to confirm your itinerary.`,
  ].join('\n');

  const travelerHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Booking Request Received - Vanaj</title></head>
<body style="margin: 0; padding: 24px 10px; background-color: #FDF0E0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 8px 24px rgba(44, 26, 14, 0.12); border: 1px solid #EAD8C0;">
    <tr>
      <td style="background: linear-gradient(135deg, #1A0F08 0%, #2D6A4F 65%, #1B4332 100%); padding: 32px 24px; text-align: center; border-bottom: 5px solid #C9952A;">
        <div style="display: inline-block; background-color: rgba(201, 149, 42, 0.2); border: 1px solid #C9952A; color: #FDF0E0; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; padding: 5px 14px; border-radius: 20px; margin-bottom: 10px;">
          ✦ Jharkhand Heritage Tourism ✦
        </div>
        <h1 style="color: #ffffff; font-size: 24px; font-weight: 800; margin: 0 0 4px 0;">वनज • VANAJ</h1>
        <p style="color: #E2D9CC; font-size: 14px; margin: 0;">Booking Request Received</p>
      </td>
    </tr>
    <tr>
      <td style="padding: 24px;">
        <div style="background-color: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 10px; padding: 14px 18px; margin-bottom: 20px; font-size: 14px; color: #166534;">
          <strong>Johar, ${escapeHtml(customerName)}!</strong><br/>
          We have received your booking request for <strong>${escapeHtml(destinationName)}</strong>.
        </div>
        <div style="background-color: #FAF6F0; border: 1px solid #EAD8C0; border-radius: 10px; padding: 16px; font-size: 14px; color: #1A0F08; line-height: 1.7; margin-bottom: 18px;">
          <div><strong>Reference ID:</strong> #${escapeHtml(bookingId)}</div>
          <div><strong>Preferred Date:</strong> ${escapeHtml(preferredDate)}</div>
          <div><strong>Guests:</strong> ${guests}</div>
          <div><strong>Duration:</strong> ${escapeHtml(duration)}</div>
          <div><strong>Pickup Location:</strong> ${escapeHtml(pickupLocation)}</div>
        </div>
        <p style="font-size: 13px; color: #57534E; margin: 0;">
          Our Vanaj coordinator will contact you on <strong>${escapeHtml(customerPhone)}</strong> shortly to confirm your itinerary.
        </p>
      </td>
    </tr>
    <tr>
      <td style="background-color: #1A0F08; padding: 20px; text-align: center; border-top: 3px solid #C9952A;">
        <p style="color: #A8A29E; font-size: 11px; margin: 0 0 6px 0;">
          Need help? Reply or write to <a href="mailto:${escapeHtml(receiptEmail)}" style="color: #C9952A; text-decoration: none;">${escapeHtml(receiptEmail)}</a>.
        </p>
        <div style="color: #C9952A; font-size: 11px;">✦ Empowering Tribal Communities • Preserving Indigenous Culture ✦</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    admin: {
      subject: `New Vanaj Tourism Booking: ${destinationName} (${bookingId})`,
      htmlContent: adminHtml,
      textContent: adminText,
    },
    traveler: {
      subject: `Vanaj Tourism Request Received — ${destinationName}`,
      htmlContent: travelerHtml,
      textContent: travelerText,
    },
    bookingId,
    travelerEmail,
    customerName,
  };
}
