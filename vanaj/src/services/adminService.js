import { supabase, isSupabaseConfigured } from './supabaseClient.js';

/**
 * Checks whether the given userId exists in public.admins.
 */
export async function fetchAdminProfile(userId) {
  if (!isSupabaseConfigured || !supabase || !userId) {
    return { admin: null, error: null };
  }
  const { data, error } = await supabase
    .from('admins')
    .select('user_id, name, email, created_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    return { admin: null, error: error.message };
  }
  return { admin: data || null, error: null };
}

/**
 * Fetches all orders ordered newest first.
 */
export async function fetchAdminOrders() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'Failed to load orders.');
  }
  return data || [];
}

/**
 * Fetches all comments/feedback (including hidden) ordered newest first.
 */
export async function fetchAdminComments() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase
    .from('feedback')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'Failed to load comments.');
  }
  return data || [];
}

/**
 * Fetches a single order by ID from Supabase.
 */
export async function fetchAdminOrderById(orderId) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Failed to load order.');
  }
  if (!data) {
    throw new Error('Order not found.');
  }
  return data;
}

/**
 * Marks an active order as completed in Supabase WITHOUT setting completion_email_sent_at.
 * completion_email_sent_at must only be recorded after Brevo email delivery succeeds.
 */
export async function markOrderCompleted(orderId) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { data, error } = await supabase
    .from('orders')
    .update({ status: 'completed' })
    .eq('id', orderId)
    .in('status', ['pending', 'confirmed'])
    .select('*')
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Failed to mark order as completed.');
  }

  if (data) {
    return data;
  }

  const existing = await fetchAdminOrderById(orderId);
  if (existing.status === 'cancelled') {
    throw new Error('Cancelled orders cannot be completed.');
  }
  return existing;
}

/**
 * Records completion_email_sent_at in Supabase after Brevo confirms delivery.
 * Guarded by `.is('completion_email_sent_at', null)` so it never overwrites an existing timestamp.
 */
export async function saveCompletionEmailSentAt(orderId, sentAtIso = new Date().toISOString()) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { data, error } = await supabase
    .from('orders')
    .update({ completion_email_sent_at: sentAtIso })
    .eq('id', orderId)
    .is('completion_email_sent_at', null)
    .select('*')
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Failed to record completion email timestamp.');
  }

  if (data) {
    return data;
  }

  return fetchAdminOrderById(orderId);
}

/**
 * Cancels an active order in Supabase without sending any email.
 */
export async function cancelAdminOrder(orderId) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }

  const { data, error } = await supabase
    .from('orders')
    .update({ status: 'cancelled' })
    .eq('id', orderId)
    .in('status', ['pending', 'confirmed'])
    .select('*')
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Failed to cancel order.');
  }

  if (data) {
    return data;
  }

  const existing = await fetchAdminOrderById(orderId);
  if (existing.status === 'completed') {
    throw new Error('Completed orders cannot be cancelled.');
  }
  return existing;
}

/**
 * Toggles visibility (is_hidden) of a comment/feedback row.
 */
export async function toggleCommentVisibility(commentId, nextHidden) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase
    .from('feedback')
    .update({ is_hidden: Boolean(nextHidden) })
    .eq('id', commentId)
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message || 'Failed to update comment visibility.');
  }
  return data;
}

/**
 * Permanently deletes a comment/feedback row.
 */
export async function deleteAdminComment(commentId) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { error } = await supabase
    .from('feedback')
    .delete()
    .eq('id', commentId);

  if (error) {
    throw new Error(error.message || 'Failed to delete comment.');
  }
  return true;
}

/**
 * Calls /api/admin-users to list admins (uses service role on server).
 * Falls back to direct SELECT on public.admins if SUPABASE_SERVICE_ROLE_KEY is missing.
 */
export async function fetchAdminUsers(accessToken) {
  const response = await fetch('/api/admin-users', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const payload = await response.json().catch(() => ({}));
  if (response.ok) {
    return { admins: payload.admins || [], missingServiceRoleKey: false };
  }

  if (payload.missingServiceRoleKey && supabase) {
    const { data, error } = await supabase
      .from('admins')
      .select('user_id, name, email, created_at')
      .order('created_at', { ascending: false });
    if (error) {
      throw new Error(error.message);
    }
    return { admins: data || [], missingServiceRoleKey: true, notice: payload.error };
  }

  throw new Error(payload.error || `Failed to fetch admins (${response.status})`);
}

/**
 * Creates/promotes an admin user via /api/admin-users.
 */
export async function createAdminUser({ name, email, password, accessToken }) {
  const response = await fetch('/api/admin-users', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ name, email, password }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to create admin (${response.status})`);
  }
  return payload;
}

/**
 * Removes admin privileges via /api/admin-users.
 */
export async function removeAdminUser({ userId, accessToken }) {
  const response = await fetch('/api/admin-users', {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ userId }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to remove admin (${response.status})`);
  }
  return payload;
}

/**
 * Escapes a single CSV cell per RFC 4180.
 */
function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds and downloads a CSV file of orders.
 */
export function exportOrdersToCsv(orders = []) {
  const headers = [
    'Order ID',
    'Status',
    'Customer Name',
    'Email',
    'Phone',
    'Address',
    'PIN Code',
    'Notes',
    'Items',
    'Total (INR)',
    'Created At',
    'Updated At',
  ];

  const rows = orders.map((o) => {
    const itemsList = Array.isArray(o.items)
      ? o.items.map((it) => `${it.name || 'Item'} x${it.quantity || 1}`).join('; ')
      : '';
    return [
      o.id,
      o.status,
      o.customer_name,
      o.customer_email,
      o.customer_phone,
      o.address,
      o.pincode,
      o.notes,
      itemsList,
      o.total,
      o.created_at,
      o.updated_at,
    ].map(escapeCsvCell).join(',');
  });

  const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.setAttribute('download', `vanaj-orders-${dateTag}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Fetches all tourism booking requests via /api/admin-tourism-bookings.
 */
export async function fetchAdminTourismBookings(accessToken) {
  const response = await fetch('/api/admin-tourism-bookings', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: 'no-store',
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to fetch tourism bookings (${response.status})`);
  }
  return {
    bookings: payload.bookings || [],
    tableMissing: Boolean(payload.tableMissing),
    source: payload.source || 'supabase',
  };
}

/**
 * Updates a tourism booking status or admin notes via /api/admin-tourism-bookings.
 */
export async function updateAdminTourismBooking({ id, status, adminNotes, accessToken }) {
  const response = await fetch('/api/admin-tourism-bookings', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ id, status, adminNotes }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to update tourism booking (${response.status})`);
  }
  return payload;
}

/**
 * Deletes a tourism booking via /api/admin-tourism-bookings.
 */
export async function deleteAdminTourismBooking({ id, accessToken }) {
  const response = await fetch('/api/admin-tourism-bookings', {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ id }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to delete tourism booking (${response.status})`);
  }
  return payload;
}

/**
 * Builds and downloads a CSV file of tourism bookings.
 */
export function exportTourismBookingsToCsv(bookings = []) {
  const headers = [
    'Booking ID',
    'Status',
    'Type',
    'Experience / Destination',
    'Preferred Date',
    'Guests',
    'Duration',
    'Traveler Name',
    'Phone',
    'Email',
    'Pickup Location',
    'Special Requests',
    'Admin Notes',
    'Created At',
  ];

  const rows = bookings.map((b) =>
    [
      b.id,
      b.status,
      b.booking_type,
      b.destination_name,
      b.preferred_date,
      b.guests,
      b.duration,
      b.customer_name,
      b.customer_phone,
      b.customer_email,
      b.pickup_location,
      b.notes,
      b.admin_notes,
      b.created_at,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.setAttribute('download', `vanaj-tourism-bookings-${dateTag}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Fetches all recorded support call issues via /api/automated-message?action=support_issues.
 */
export async function fetchAdminSupportIssues(accessToken) {
  const response = await fetch('/api/automated-message?action=support_issues', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: 'no-store',
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to fetch support issues (${response.status})`);
  }
  return {
    issues: payload.issues || [],
    tableMissing: Boolean(payload.tableMissing),
    source: payload.source || 'supabase',
  };
}

/**
 * Updates a support issue (status, whatsappHalted, adminNotes, category).
 */
export async function updateAdminSupportIssue({
  id,
  status,
  whatsappHalted,
  haltWhatsapp,
  adminNotes,
  category,
  accessToken,
}) {
  const response = await fetch('/api/automated-message', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      action: 'update_support_issue',
      id,
      status,
      whatsappHalted,
      haltWhatsapp,
      adminNotes,
      category,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to update support issue (${response.status})`);
  }
  return payload;
}

/**
 * Creates a support issue record manually or from an integration.
 */
export async function createAdminSupportIssue({
  customerName,
  customerPhone,
  orderId = '',
  category = 'general',
  summary,
  requestedChanges = {},
  source = 'admin_manual',
}) {
  const response = await fetch('/api/automated-message', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'create_support_issue',
      customerName,
      customerPhone,
      orderId,
      category,
      summary,
      requestedChanges,
      source,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to create support issue (${response.status})`);
  }
  return payload;
}

/**
 * Deletes a support issue record.
 */
export async function deleteAdminSupportIssue({ id, accessToken }) {
  const response = await fetch('/api/automated-message', {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      action: 'delete_support_issue',
      id,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to delete support issue (${response.status})`);
  }
  return payload;
}

/**
 * Dispatches latest order details for a phone number / order ID via WhatsApp (Edesy).
 */
export async function sendOrderDetailsOnWhatsApp({
  recipientPhone,
  orderId = '',
  customerName = '',
  bypassHalt = false,
  accessToken = '',
}) {
  const headers = { 'Content-Type': 'application/json' };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const response = await fetch('/api/automated-message', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action: 'order_details_whatsapp',
      recipientPhone,
      orderId,
      customerName,
      bypassHalt,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to send order details on WhatsApp (${response.status})`);
  }
  return payload;
}

/**
 * Builds and downloads a CSV file of recorded support call issues.
 */
export function exportSupportIssuesToCsv(issues = []) {
  const headers = [
    'Issue ID',
    'Status',
    'Category',
    'Customer Name',
    'Phone',
    'Order ID',
    'Summary',
    'Requested Changes',
    'WhatsApp Halted',
    'Source',
    'Admin Notes',
    'Created At',
    'Resolved At',
  ];

  const rows = issues.map((issue) =>
    [
      issue.id,
      issue.status,
      issue.category,
      issue.customer_name,
      issue.customer_phone,
      issue.order_id,
      issue.summary,
      issue.requested_changes && Object.keys(issue.requested_changes).length
        ? JSON.stringify(issue.requested_changes)
        : '',
      issue.whatsapp_halted ? 'Yes' : 'No',
      issue.source,
      issue.admin_notes,
      issue.created_at,
      issue.resolved_at || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.setAttribute('download', `vanaj-support-issues-${dateTag}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Subscribes to realtime postgres_changes on orders, feedback, tourism_bookings, and support_issues tables.
 */
export function subscribeToAdminRealtime({
  onOrderChange,
  onCommentChange,
  onTourismBookingChange,
  onSupportIssueChange,
}) {
  if (!isSupabaseConfigured || !supabase) return () => {};

  const channel = supabase
    .channel(`vanaj-admin-realtime-${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'orders' },
      (payload) => {
        onOrderChange?.(payload);
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'feedback' },
      (payload) => {
        onCommentChange?.(payload);
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'tourism_bookings' },
      (payload) => {
        onTourismBookingChange?.(payload);
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'support_issues' },
      (payload) => {
        onSupportIssueChange?.(payload);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
