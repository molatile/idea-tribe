import emailjs from '@emailjs/browser';

// Helper to safely access environment variables in Vite (import.meta.env) or Node.js (process.env)
const getEnvVar = (key) => {
  if (typeof import.meta !== 'undefined' && import.meta?.env?.[key]) {
    return import.meta.env[key];
  }
  if (typeof process !== 'undefined' && process?.env?.[key]) {
    return process.env[key];
  }
  return '';
};

// EmailJS Configuration
export const EMAILJS_CONFIG = {
  serviceId: getEnvVar('VITE_EMAILJS_SERVICE_ID'),
  publicKey: getEnvVar('VITE_EMAILJS_PUBLIC_KEY'),
  // Template for you (the store owner)
  adminTemplateId: getEnvVar('VITE_EMAILJS_ADMIN_TEMPLATE_ID') || getEnvVar('VITE_EMAILJS_TEMPLATE_ID'),
  // Template for the client (the buyer)
  buyerTemplateId: getEnvVar('VITE_EMAILJS_BUYER_TEMPLATE_ID') || getEnvVar('VITE_EMAILJS_TEMPLATE_ID'),
  // Template for order completion email (uses dedicated template if configured, else buyer template)
  completionTemplateId:
    getEnvVar('VITE_EMAILJS_COMPLETION_TEMPLATE_ID') ||
    getEnvVar('VITE_EMAILJS_BUYER_TEMPLATE_ID') ||
    getEnvVar('VITE_EMAILJS_TEMPLATE_ID'),
  // Fallback single template ID
  templateId: getEnvVar('VITE_EMAILJS_TEMPLATE_ID'),
  // The specific store owner email address where order receipts must go
  receiptEmail: getEnvVar('VITE_EMAILJS_RECEIPT_EMAIL') || 'orders@vanaj.org',
};

/**
 * Checks if EmailJS credentials are configured in the environment
 */
export const isEmailJsConfigured = () => {
  const hasService = Boolean(EMAILJS_CONFIG.serviceId && !EMAILJS_CONFIG.serviceId.includes('your_'));
  const hasKey = Boolean(EMAILJS_CONFIG.publicKey && !EMAILJS_CONFIG.publicKey.includes('your_'));
  const hasTemplate = Boolean(
    (EMAILJS_CONFIG.adminTemplateId && !EMAILJS_CONFIG.adminTemplateId.includes('your_')) ||
    (EMAILJS_CONFIG.buyerTemplateId && !EMAILJS_CONFIG.buyerTemplateId.includes('your_')) ||
    (EMAILJS_CONFIG.templateId && !EMAILJS_CONFIG.templateId.includes('your_'))
  );

  return hasService && hasKey && hasTemplate;
};

export const isCompletionEmailConfigured = () => {
  const hasService = Boolean(EMAILJS_CONFIG.serviceId && !EMAILJS_CONFIG.serviceId.includes('your_'));
  const hasKey = Boolean(EMAILJS_CONFIG.publicKey && !EMAILJS_CONFIG.publicKey.includes('your_'));
  const hasTemplate = Boolean(
    EMAILJS_CONFIG.completionTemplateId && !EMAILJS_CONFIG.completionTemplateId.includes('your_')
  );

  return hasService && hasKey && hasTemplate;
};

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
 * Formats order items into an HTML snippet for HTML-capable email templates
 */
export const formatItemsHtml = (items) => {
  if (!items || items.length === 0) return '<p>No items</p>';
  return items
    .map((item) => {
      const { name, tribe, qty, unitPriceLabel, totalItemPrice } = getNormalizedItemDisplay(item);
      return `
        <tr style="border-bottom: 1px solid #e7e5e4;">
          <td style="padding: 12px 8px; font-size: 14px; color: #1c1917; vertical-align: top;">
            <strong style="color: #1c1917; font-size: 14px;">${name}</strong><br/>
            <span style="font-size: 12px; color: #78716c;">${tribe || 'Indigenous Tribal Craft'}</span>
          </td>
          <td style="padding: 12px 8px; font-size: 14px; text-align: center; color: #44403c; vertical-align: top;">${qty}</td>
          <td style="padding: 12px 8px; font-size: 14px; text-align: right; color: #44403c; vertical-align: top;">${unitPriceLabel}</td>
          <td style="padding: 12px 8px; font-size: 14px; text-align: right; font-weight: 600; color: #C68537; vertical-align: top;">₹${totalItemPrice.toLocaleString('en-IN')}</td>
        </tr>
      `;
    })
    .join('');
};

/**
 * Sends automated receipt emails using EmailJS:
 * 1. An Order Alert receipt sent to the Store Owner (your specific email).
 * 2. A Purchase Confirmation receipt sent to the Buyer (client's email).
 *
 * @param {Object} params
 * @param {Object} params.order - The order details { id, items, total, date }
 * @param {Object} params.customer - Customer details { name, email, phone, address, notes }
 * @param {string} [params.targetEmail] - The specific store owner email destination
 * @returns {Promise<Object>}
 */
export const sendOrderReceipt = async ({ order, customer, targetEmail }) => {
  const storeOwnerEmail = (targetEmail || EMAILJS_CONFIG.receiptEmail || 'orders@vanaj.org').trim();
  const buyerEmail = (customer.email || '').trim();
  const orderId = order.id || `VNJ-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const orderDate = order.date || new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const plainSummary = formatItemsSummary(order.items);
  const htmlSummary = formatItemsHtml(order.items);
  const itemsCount = order.items.reduce((sum, item) => sum + (item.quantity || 1), 0);
  const formattedTotal = `₹${(order.total || 0).toLocaleString('en-IN')}`;

  // Comprehensive aliases so that ANY variable used in EmailJS templates works seamlessly
  const baseParams = {
    // Customer identification
    customer_name: customer.name || 'Valued Customer',
    name: customer.name || 'Valued Customer',
    user_name: customer.name || 'Valued Customer',

    // Customer contact
    customer_email: buyerEmail || 'Not provided',
    email: buyerEmail || 'Not provided',
    user_email: buyerEmail || 'Not provided',
    customer_phone: customer.phone || 'Not provided',
    phone: customer.phone || 'Not provided',
    mobile: customer.phone || 'Not provided',
    contact: customer.phone || 'Not provided',

    // Shipping & delivery
    shipping_address: customer.address || 'Standard Delivery',
    address: customer.address || 'Standard Delivery',
    delivery_address: customer.address || 'Standard Delivery',
    notes: customer.notes || 'None',
    special_instructions: customer.notes || 'None',

    // Order specifics
    order_id: orderId,
    orderId: orderId,
    id: orderId,
    order_date: orderDate,
    date: orderDate,

    // Pricing & items
    total_amount: formattedTotal,
    total: formattedTotal,
    amount: formattedTotal,
    price: formattedTotal,
    items_count: itemsCount,
    quantity: itemsCount,
    items_summary: plainSummary,
    items: plainSummary,
    orders: plainSummary,
    items_html: htmlSummary,

    // Store context
    currency: 'INR',
    store_name: 'Vanaj Tribal Heritage Marketplace',
    admin_email: storeOwnerEmail,
  };

  // If EmailJS is in development / simulated mode
  if (!isEmailJsConfigured()) {
    console.warn(
      '[EmailJS Service] Running in Simulated Demo Mode (Keys not yet added in .env).',
      '\n-> Buyer Confirmation would go to:', buyerEmail,
      '\nOrder details:', baseParams
    );

    await new Promise((resolve) => setTimeout(resolve, 800));

    return {
      success: true,
      simulated: true,
      orderId,
      buyerEmail,
      message: `Simulated receipt sent to buyer (${buyerEmail}).`,
    };
  }

  const results = {
    adminSent: false,
    buyerSent: false,
    errors: [],
  };

  const adminTpl = EMAILJS_CONFIG.adminTemplateId || EMAILJS_CONFIG.templateId;
  const buyerTpl = EMAILJS_CONFIG.buyerTemplateId;

  // Formatted fallback messages for default EmailJS templates (which use {{message}})
  const adminMessage = `New order placed by ${customer.name || 'a customer'}!\n\nOrder ID: ${orderId}\nDate: ${orderDate}\nTotal: ${formattedTotal}\n\nCustomer Details:\n- Name: ${customer.name || 'N/A'}\n- Phone: ${customer.phone || 'N/A'}\n- Email: ${buyerEmail || 'N/A'}\n- Delivery Address: ${customer.address || 'N/A'}\n- Notes: ${customer.notes || 'None'}\n\nItems Ordered:\n${plainSummary}`;

  const buyerMessage = `Dear ${customer.name || 'Valued Customer'},\n\nThank you for your order! Your purchase from Vanaj Tribal Heritage Marketplace has been confirmed.\n\nOrder ID: ${orderId}\nOrder Date: ${orderDate}\nTotal: ${formattedTotal}\nDelivery Address: ${customer.address || 'N/A'}\n\nItems Ordered:\n${plainSummary}`;

  // 1. Send Order Notification to the Store Owner (Your specific email)
  if (adminTpl) {
    try {
      await emailjs.send(
        EMAILJS_CONFIG.serviceId,
        adminTpl,
        {
          ...baseParams,
          to_name: 'Store Owner',
          from_name: customer.name || 'Valued Customer',
          message: adminMessage,
          to_email: storeOwnerEmail,
          target_email: storeOwnerEmail,
          recipient_email: storeOwnerEmail,
          reply_to: buyerEmail || storeOwnerEmail,
        },
        { publicKey: EMAILJS_CONFIG.publicKey }
      );
      results.adminSent = true;
    } catch (err) {
      console.error('[EmailJS] Failed to send admin order notification:', err);
      results.errors.push(`Admin receipt failed: ${err?.text || err?.message || 'Unknown error'}`);
    }
  }

  // 2. Send Purchase Receipt to the Client (Buyer)
  // Only send if a buyer template is configured and buyer has an email
  if (buyerTpl && buyerEmail && buyerTpl !== adminTpl) {
    try {
      await emailjs.send(
        EMAILJS_CONFIG.serviceId,
        buyerTpl,
        {
          ...baseParams,
          to_name: customer.name || 'Valued Customer',
          from_name: 'Vanaj Tribal Heritage Marketplace',
          message: buyerMessage,
          to_email: buyerEmail,
          target_email: buyerEmail,
          recipient_email: buyerEmail,
          reply_to: storeOwnerEmail,
        },
        { publicKey: EMAILJS_CONFIG.publicKey }
      );
      results.buyerSent = true;
    } catch (err) {
      console.error('[EmailJS] Failed to send buyer confirmation receipt:', err);
      results.errors.push(`Buyer receipt failed: ${err?.text || err?.message || 'Unknown error'}`);
    }
  }

  // If admin email failed and nothing was sent, throw so user gets visible alert
  if (!results.adminSent && !results.buyerSent && results.errors.length > 0) {
    throw new Error(results.errors.join('; '));
  }

  return {
    success: true,
    simulated: false,
    orderId,
    storeOwnerEmail,
    buyerEmail,
    results,
  };
};

/**
 * Sends an order completion email to the customer directly from the browser
 * via EmailJS using VITE_EMAILJS_* public configuration.
 * Never simulates success: throws a descriptive error if unconfigured or delivery fails.
 *
 * @param {Object} order - Supabase order row
 * @returns {Promise<{ success: true, templateId: string, status: number }>}
 */
export const sendOrderCompletionEmail = async (order) => {
  const customerEmail = String(order?.customer_email || '').trim();
  if (!customerEmail) {
    throw new Error('Customer email address is missing for this order.');
  }

  if (!isCompletionEmailConfigured()) {
    throw new Error(
      'EmailJS browser configuration is incomplete. Check VITE_EMAILJS_SERVICE_ID, VITE_EMAILJS_PUBLIC_KEY, and template ID.'
    );
  }

  const templateId = EMAILJS_CONFIG.completionTemplateId;
  const storeOwnerEmail = (EMAILJS_CONFIG.receiptEmail || 'orders@vanaj.org').trim();
  const customerName = String(order?.customer_name || '').trim() || 'Valued Patron';
  const items = Array.isArray(order?.items) ? order.items : [];
  const plainSummary = formatItemsSummary(items);
  const htmlSummary = formatItemsHtml(items);
  const itemsCount = items.reduce((sum, item) => sum + (Number(item?.quantity) || 1), 0);
  const formattedTotal = `₹${Number(order?.total || 0).toLocaleString('en-IN')}`;
  const fullAddress = order?.pincode
    ? `${order.address || 'Standard Delivery'} - PIN: ${order.pincode}`
    : order?.address || 'Standard Delivery';
  const orderDate = order?.created_at
    ? new Date(order.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
    : new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

  const message = `Johar ${customerName}!\n\nYour Vanaj order (${order.id}) has been marked as COMPLETED.\n\nThank you for supporting indigenous artisans of Jharkhand.\n\nOrder Summary:\n${plainSummary}\n\nTotal: ${formattedTotal}\nDelivery Address: ${fullAddress}`;

  const templateParams = {
    customer_name: customerName,
    name: customerName,
    user_name: customerName,
    to_name: customerName,
    from_name: 'Vanaj Tribal Heritage Marketplace',
    customer_email: customerEmail,
    email: customerEmail,
    user_email: customerEmail,
    to_email: customerEmail,
    target_email: customerEmail,
    recipient_email: customerEmail,
    reply_to: storeOwnerEmail,
    customer_phone: order?.customer_phone || 'Not provided',
    phone: order?.customer_phone || 'Not provided',
    mobile: order?.customer_phone || 'Not provided',
    contact: order?.customer_phone || 'Not provided',
    shipping_address: fullAddress,
    address: fullAddress,
    delivery_address: fullAddress,
    notes: order?.notes || 'None',
    special_instructions: order?.notes || 'None',
    order_id: order.id,
    orderId: order.id,
    id: order.id,
    order_date: orderDate,
    date: orderDate,
    order_status: 'Completed & Fulfilled',
    status: 'Completed & Fulfilled',
    total_amount: formattedTotal,
    total: formattedTotal,
    amount: formattedTotal,
    price: formattedTotal,
    items_count: itemsCount,
    quantity: itemsCount,
    items_summary: plainSummary,
    items: plainSummary,
    orders: plainSummary,
    items_html: htmlSummary,
    currency: 'INR',
    store_name: 'Vanaj Tribal Heritage Marketplace',
    admin_email: storeOwnerEmail,
    message,
  };

  try {
    const response = await emailjs.send(
      EMAILJS_CONFIG.serviceId,
      templateId,
      templateParams,
      { publicKey: EMAILJS_CONFIG.publicKey }
    );
    return {
      success: true,
      templateId,
      status: response?.status || 200,
    };
  } catch (err) {
    const reason = err?.text || err?.message || 'EmailJS request failed';
    throw new Error(reason);
  }
};
