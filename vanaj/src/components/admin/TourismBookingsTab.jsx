import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Download,
  FileText,
  Layers,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  PhoneCall,
  RefreshCw,
  Search,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { exportTourismBookingsToCsv } from '../../services/adminService';

const STATUS_FILTERS = [
  { value: 'active', label: 'Active Requests' },
  { value: 'all', label: 'All Statuses' },
  { value: 'pending', label: 'Pending Callback' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const STATUS_BADGE_MAP = {
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  contacted: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
  confirmed: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  completed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  cancelled: 'bg-red-500/15 text-red-300 border-red-500/35',
};

const TYPE_LABEL_MAP = {
  destination: 'Destination Visit',
  workshop: 'Artisan Workshop',
  custom_tour: 'Custom Tour',
};

function formatTimestamp(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function toWhatsAppUrl(phone, booking) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return null;
  const fullDigits = digits.length === 10 ? `91${digits}` : digits;
  const text = `Johar ${booking.customer_name || ''}! Thank you for your Vanaj tourism booking request (${booking.id}) for ${booking.destination_name} on ${booking.preferred_date}. How can we assist you?`;
  return `https://wa.me/${fullDigits}?text=${encodeURIComponent(text)}`;
}

/**
 * Admin Console tab for incoming Tourism & Workshop booking requests.
 */
const TourismBookingsTab = ({
  bookings = [],
  tableMissing = false,
  isLoading = false,
  onRefresh,
  onUpdateBooking,
  onDeleteBooking,
  busyIds = {},
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [expandedIds, setExpandedIds] = useState({});
  const [noteDrafts, setNoteDrafts] = useState({});

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...bookings]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .filter((b) => {
        if (statusFilter === 'active') {
          if (!['pending', 'contacted', 'confirmed'].includes(b.status)) {
            return false;
          }
        } else if (statusFilter !== 'all' && b.status !== statusFilter) {
          return false;
        }
        if (!q) return true;
        return [
          b.id,
          b.customer_name,
          b.customer_phone,
          b.customer_email,
          b.destination_name,
          b.pickup_location,
        ].some((field) => String(field || '').toLowerCase().includes(q));
      });
  }, [bookings, searchQuery, statusFilter]);

  const toggleExpand = (booking) => {
    setExpandedIds((prev) => ({ ...prev, [booking.id]: !prev[booking.id] }));
    setNoteDrafts((prev) =>
      prev[booking.id] === undefined ? { ...prev, [booking.id]: booking.admin_notes || '' } : prev
    );
  };

  return (
    <div className="space-y-5">
      {tableMissing && (
        <div className="rounded-2xl bg-amber-950/45 border border-amber-500/35 p-4 text-xs text-amber-200 flex items-start gap-3">
          <Layers size={16} className="text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-amber-100">Local server bookings store active:</span>{' '}
            Tourism booking requests are saved persistently on the server. To synchronize them in Supabase with Realtime, run{' '}
            <code className="bg-black/30 px-1.5 py-0.5 rounded">supabase/tourism_bookings_migration.sql</code> in Supabase SQL Editor.
          </div>
        </div>
      )}

      {/* Controls Bar */}
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 min-w-0">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-vanaj-ochre/70" />
            <input
              type="search"
              aria-label="Search tourism bookings"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search traveler name, phone, destination, or booking ID..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/40 text-sm focus:outline-none focus:border-vanaj-ochre"
            />
          </div>

          <select
            aria-label="Filter tourism bookings by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] text-sm focus:outline-none focus:border-vanaj-ochre"
          >
            {STATUS_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-vanaj-ochre/35 bg-[#24150B] hover:bg-vanaj-ochre/15 text-[#FDF0E0] text-sm font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <RefreshCw size={16} className={isLoading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => exportTourismBookingsToCsv(filteredBookings)}
            disabled={filteredBookings.length === 0}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-vanaj-ochre hover:bg-[#b58320] text-[#1A0F08] text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Download size={16} />
            Export CSV
          </button>
        </div>
      </div>

      {/* Empty State */}
      {filteredBookings.length === 0 ? (
        <div className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/20 p-8 text-center text-[#FDF0E0]/70 text-sm">
          {bookings.length === 0
            ? 'No tourism booking requests have been submitted yet.'
            : 'No tourism bookings match your current search or status filter.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBookings.map((booking) => {
            const isExpanded = Boolean(expandedIds[booking.id]);
            const isBusy = Boolean(busyIds[booking.id]);
            const badgeClass =
              STATUS_BADGE_MAP[booking.status] ||
              'bg-stone-500/20 text-stone-300 border-stone-500/30';
            const waUrl = toWhatsAppUrl(booking.customer_phone, booking);
            const canMarkContacted = booking.status === 'pending';
            const canConfirm = ['pending', 'contacted'].includes(booking.status);
            const canComplete = ['pending', 'contacted', 'confirmed'].includes(booking.status);
            const canCancel = ['pending', 'contacted', 'confirmed'].includes(booking.status);

            return (
              <div
                key={booking.id}
                data-testid={`tourism-booking-row-${booking.id}`}
                className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/25 p-4 sm:p-5 shadow-md"
              >
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-vanaj-ochre break-all">
                        {booking.id}
                      </span>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize border ${badgeClass}`}
                      >
                        {booking.status}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#140B05] text-[#FDF0E0]/80 border border-vanaj-ochre/20">
                        <Compass size={12} className="text-vanaj-ochre" />
                        {TYPE_LABEL_MAP[booking.booking_type] || 'Destination Visit'}
                      </span>
                      <span className="text-xs text-[#FDF0E0]/55">
                        {formatTimestamp(booking.created_at)}
                      </span>
                    </div>

                    <div className="text-base font-heading font-bold text-[#FDF0E0]">
                      {booking.destination_name}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-[#FDF0E0]/85">
                      <span className="font-semibold text-[#FDF0E0]">{booking.customer_name}</span>
                      <a
                        href={`tel:${booking.customer_phone}`}
                        className="inline-flex items-center gap-1 text-vanaj-ochre hover:underline font-medium"
                      >
                        <Phone size={13} />
                        {booking.customer_phone}
                      </a>
                      {booking.customer_email && (
                        <span className="text-xs text-[#FDF0E0]/70 break-all">
                          {booking.customer_email}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#FDF0E0]/70">
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={13} className="text-vanaj-ochre" />
                        Date: {booking.preferred_date}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users size={13} className="text-vanaj-ochre" />
                        {booking.guests} {Number(booking.guests) === 1 ? 'Guest' : 'Guests'}
                      </span>
                      {booking.duration && (
                        <span className="inline-flex items-center gap-1">
                          <Clock size={13} className="text-vanaj-ochre" />
                          {booking.duration}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 bg-[#25D366]/15 text-[#7ef0a8] border border-[#25D366]/35 hover:bg-[#25D366]/25 transition-colors"
                      >
                        <MessageCircle size={14} />
                        WhatsApp
                      </a>
                    )}
                    {canMarkContacted && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onUpdateBooking(booking.id, { status: 'contacted' })}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 bg-violet-500/20 text-violet-200 border border-violet-400/35 hover:bg-violet-500/30 disabled:opacity-40 transition-colors"
                      >
                        <PhoneCall size={14} />
                        Mark Contacted
                      </button>
                    )}
                    {canConfirm && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onUpdateBooking(booking.id, { status: 'confirmed' })}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 bg-sky-500/20 text-sky-200 border border-sky-400/35 hover:bg-sky-500/30 disabled:opacity-40 transition-colors"
                      >
                        <CheckCircle2 size={14} />
                        Confirm
                      </button>
                    )}
                    {canComplete && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onUpdateBooking(booking.id, { status: 'completed' })}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 hover:bg-emerald-500/30 disabled:opacity-40 transition-colors"
                      >
                        <CheckCircle2 size={14} />
                        Complete
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onUpdateBooking(booking.id, { status: 'cancelled' })}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 bg-red-500/15 text-red-300 border border-red-500/30 hover:bg-red-500/25 disabled:opacity-40 transition-colors"
                      >
                        <XCircle size={14} />
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleExpand(booking)}
                      aria-expanded={isExpanded}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-vanaj-ochre/30 bg-[#140B05] hover:bg-vanaj-ochre/10 text-[#FDF0E0] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      {isExpanded ? 'Hide Details' : 'Details'}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-4 pt-4 border-t border-vanaj-ochre/20 grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs text-[#FDF0E0]/85">
                    <div className="space-y-2">
                      <div className="font-semibold uppercase tracking-wider text-vanaj-ochre text-[11px]">
                        Traveler &amp; Trip Details
                      </div>
                      <p className="flex items-center gap-2">
                        <Phone size={14} className="text-vanaj-ochre shrink-0" />
                        <span>{booking.customer_phone}</span>
                      </p>
                      <p className="flex items-center gap-2">
                        <Mail size={14} className="text-vanaj-ochre shrink-0" />
                        <span className="break-all">{booking.customer_email || 'Not provided'}</span>
                      </p>
                      <p className="flex items-center gap-2">
                        <MapPin size={14} className="text-vanaj-ochre shrink-0" />
                        <span>Pickup / City: {booking.pickup_location || 'Not specified'}</span>
                      </p>
                      {booking.notes && (
                        <p className="flex items-start gap-2">
                          <FileText size={14} className="text-vanaj-ochre shrink-0 mt-0.5" />
                          <span>Requests: {booking.notes}</span>
                        </p>
                      )}
                      <div className="pt-1 text-[11px] text-[#FDF0E0]/55 space-y-0.5">
                        <div>Created: {formatTimestamp(booking.created_at)}</div>
                        <div>Updated: {formatTimestamp(booking.updated_at)}</div>
                        <div>
                          Email Status (Brevo):{' '}
                          <span className="text-vanaj-ochre">
                            {booking.email_status === 'not_configured'
                              ? 'Not configured yet (Brevo keys pending)'
                              : booking.email_status}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="font-semibold uppercase tracking-wider text-vanaj-ochre text-[11px]">
                        Coordinator Notes &amp; Record
                      </div>
                      <textarea
                        rows={2}
                        value={noteDrafts[booking.id] ?? booking.admin_notes ?? ''}
                        onChange={(e) =>
                          setNoteDrafts((prev) => ({ ...prev, [booking.id]: e.target.value }))
                        }
                        placeholder="Add callback outcome, assigned guide name, or quote details..."
                        className="w-full px-3 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/35 text-xs focus:outline-none focus:border-vanaj-ochre"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onUpdateBooking(booking.id, {
                              adminNotes: noteDrafts[booking.id] ?? booking.admin_notes ?? '',
                            })
                          }
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-vanaj-ochre hover:bg-[#b58320] text-[#1A0F08] font-semibold text-xs transition-colors disabled:opacity-50"
                        >
                          {isBusy ? 'Saving...' : 'Save Note'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onDeleteBooking(booking.id)}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <Trash2 size={13} />
                          Delete Request
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default TourismBookingsTab;
