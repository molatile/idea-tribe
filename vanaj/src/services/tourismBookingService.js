import { fetchEmailServiceStatus, sendTourismBookingEmails } from './emailService.js';

/**
 * Submits a tourism / workshop booking request to the backend (/api/tourism-bookings)
 * so the Admin Console receives it immediately, and sends email notifications via Brevo.
 */
export async function submitTourismBooking(bookingInput) {
  const emailStatusInfo = await fetchEmailServiceStatus();
  const emailConfigured = emailStatusInfo.configured;
  const payload = {
    bookingType: bookingInput.bookingType || 'destination',
    destinationId: bookingInput.destinationId || '',
    destinationName: String(bookingInput.destinationName || '').trim(),
    preferredDate: String(bookingInput.preferredDate || '').trim(),
    guests: Math.max(1, parseInt(bookingInput.guests, 10) || 1),
    duration: String(bookingInput.duration || 'Full Day').trim(),
    customerName: String(bookingInput.customerName || '').trim(),
    customerPhone: String(bookingInput.customerPhone || '').trim(),
    customerEmail: String(bookingInput.customerEmail || '').trim(),
    pickupLocation: String(bookingInput.pickupLocation || '').trim(),
    notes: String(bookingInput.notes || '').trim(),
    emailStatus: emailConfigured ? 'pending_send' : 'not_configured',
  };

  const response = await fetch('/api/tourism-bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Failed to submit booking request (${response.status})`);
  }

  let emailResult = null;
  try {
    emailResult = await sendTourismBookingEmails(data.booking || { ...payload, id: data.bookingId });
  } catch (err) {
    emailResult = {
      success: false,
      simulated: !emailConfigured,
      emailStatus: 'failed',
      error: err?.message,
    };
  }

  return {
    ok: true,
    bookingId: data.bookingId,
    booking: data.booking,
    source: data.source,
    tableMissing: Boolean(data.tableMissing),
    emailResult,
  };
}
