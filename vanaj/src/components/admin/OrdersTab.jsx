import { useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  Download,
  ChevronDown,
  ChevronUp,
  PackageCheck,
  XCircle,
  Mail,
  Phone,
  MapPin,
  FileText,
  AlertTriangle,
  Send,
} from 'lucide-react';
import { exportOrdersToCsv } from '../../services/adminService';

const STATUS_FILTERS = [
  { value: 'active', label: 'Active Orders' },
  { value: 'all', label: 'All Statuses' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const STATUS_BADGE_MAP = {
  pending: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  confirmed: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  completed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  cancelled: 'bg-red-500/15 text-red-300 border-red-500/35',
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

function getItemsCount(items) {
  if (!Array.isArray(items)) return 0;
  return items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);
}

/**
 * Orders management tab with search, status filter, expandable rows,
 * CSV export, refresh, and idempotent Mark Complete / Cancel actions.
 */
const OrdersTab = ({
  orders = [],
  isLoading = false,
  onRefresh,
  onOrderAction,
  inFlightOrderIds = {},
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [expandedIds, setExpandedIds] = useState({});

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...orders]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .filter((order) => {
        if (statusFilter === 'active') {
          if (order.status !== 'confirmed' && order.status !== 'pending') {
            return false;
          }
        } else if (statusFilter !== 'all' && order.status !== statusFilter) {
          return false;
        }
        if (!q) return true;
        return [
          order.id,
          order.customer_name,
          order.customer_email,
          order.customer_phone,
        ].some((field) => String(field || '').toLowerCase().includes(q));
      });
  }, [orders, searchQuery, statusFilter]);

  const unsentCompletedCount = useMemo(
    () => orders.filter((o) => o.status === 'completed' && !o.completion_email_sent_at).length,
    [orders]
  );

  const toggleExpand = (orderId) => {
    setExpandedIds((prev) => ({ ...prev, [orderId]: !prev[orderId] }));
  };

  const renderOrderActions = (order) => {
    const isBusy = Boolean(inFlightOrderIds[order.id]);
    const canComplete =
      (order.status === 'pending' || order.status === 'confirmed') &&
      !order.completion_email_sent_at;
    const canCancel = order.status === 'pending' || order.status === 'confirmed';
    const needsCompletionEmail =
      order.status === 'completed' && !order.completion_email_sent_at;

    return (
      <div className="flex flex-wrap items-center gap-2">
        {needsCompletionEmail && (
          <>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/35">
              <AlertTriangle size={13} />
              Completion email not sent
            </span>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onOrderAction(order.id, 'resend_completion_email')}
              className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 bg-amber-500/20 text-amber-200 border border-amber-400/40 hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Send size={14} />
              {isBusy ? 'Sending...' : 'Resend completion email'}
            </button>
          </>
        )}
        <button
          type="button"
          disabled={isBusy || !canComplete}
          onClick={() => onOrderAction(order.id, 'complete')}
          className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 hover:bg-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <PackageCheck size={15} />
          {isBusy && canComplete ? 'Sending...' : 'Mark Complete'}
        </button>
        <button
          type="button"
          disabled={isBusy || !canCancel}
          onClick={() => onOrderAction(order.id, 'cancel')}
          className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 bg-red-500/15 text-red-300 border border-red-500/30 hover:bg-red-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <XCircle size={15} />
          Cancel
        </button>
      </div>
    );
  };

  const renderExpandedDetails = (order) => (
    <div className="mt-3 pt-4 border-t border-vanaj-ochre/20 grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs text-[#FDF0E0]/85">
      <div className="space-y-2">
        <div className="font-semibold uppercase tracking-wider text-vanaj-ochre text-[11px]">
          Customer &amp; Delivery Details
        </div>
        <p className="flex items-start gap-2">
          <Mail size={14} className="text-vanaj-ochre shrink-0 mt-0.5" />
          <span className="break-all">{order.customer_email}</span>
        </p>
        <p className="flex items-center gap-2">
          <Phone size={14} className="text-vanaj-ochre shrink-0" />
          <span>{order.customer_phone}</span>
        </p>
        <p className="flex items-start gap-2">
          <MapPin size={14} className="text-vanaj-ochre shrink-0 mt-0.5" />
          <span>
            {order.address}
            {order.pincode ? ` (PIN: ${order.pincode})` : ''}
          </span>
        </p>
        {order.notes && (
          <p className="flex items-start gap-2">
            <FileText size={14} className="text-vanaj-ochre shrink-0 mt-0.5" />
            <span>Notes: {order.notes}</span>
          </p>
        )}
        <div className="pt-1 text-[11px] text-[#FDF0E0]/55 space-y-0.5">
          <div>Created: {formatTimestamp(order.created_at)}</div>
          <div>Updated: {formatTimestamp(order.updated_at)}</div>
          {order.confirmation_email_sent_at && (
            <div className="text-sky-300/80">
              Confirmation email sent: {formatTimestamp(order.confirmation_email_sent_at)}
            </div>
          )}
          {order.completion_email_sent_at ? (
            <div className="text-emerald-300/80">
              Completion email: Sent ({formatTimestamp(order.completion_email_sent_at)})
            </div>
          ) : (
            <div className={order.status === 'completed' ? 'text-amber-300 font-medium' : 'text-[#FDF0E0]/55'}>
              Completion email: Not sent
            </div>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <div className="font-semibold uppercase tracking-wider text-vanaj-ochre text-[11px]">
          Ordered Items ({getItemsCount(order.items)})
        </div>
        <div className="space-y-2">
          {(Array.isArray(order.items) ? order.items : []).map((item, idx) => (
            <div
              key={`${order.id}-item-${idx}`}
              className="flex items-center justify-between gap-3 rounded-xl bg-[#140B05] border border-vanaj-ochre/15 px-3 py-2"
            >
              <div className="min-w-0">
                <div className="font-medium text-[#FDF0E0] truncate">
                  {item.name || item.product_name}
                </div>
                <div className="text-[11px] text-[#FDF0E0]/60">
                  Qty: {item.quantity || 1}
                  {item.tribe ? ` • ${item.tribe}` : ''}
                </div>
              </div>
              <div className="font-semibold text-vanaj-ochre shrink-0">
                ₹{Number(item.lineTotal ?? item.unitPrice ?? 0).toLocaleString('en-IN')}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 min-w-0">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-vanaj-ochre/70" />
            <input
              type="search"
              aria-label="Search orders"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, phone, or order ID..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/40 text-sm focus:outline-none focus:border-vanaj-ochre"
            />
          </div>

          <select
            aria-label="Filter orders by status"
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
            onClick={() => exportOrdersToCsv(filteredOrders)}
            disabled={filteredOrders.length === 0}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-vanaj-ochre hover:bg-[#b58320] text-[#1A0F08] text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Download size={16} />
            Export CSV
          </button>
        </div>
      </div>

      {/* Unsent Completion Emails Alert when viewing Active Orders */}
      {statusFilter === 'active' && unsentCompletedCount > 0 && (
        <div className="rounded-2xl bg-amber-950/40 border border-amber-500/35 px-4 py-3 text-xs sm:text-sm text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-400 shrink-0" />
            <span>
              {unsentCompletedCount} completed {unsentCompletedCount === 1 ? 'order has' : 'orders have'} not had the completion email sent.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('completed')}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 text-xs font-semibold transition-colors"
          >
            View Completed
          </button>
        </div>
      )}

      {/* Empty State */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/20 p-8 text-center text-[#FDF0E0]/70 text-sm">
          {orders.length === 0
            ? 'No orders have been placed yet.'
            : 'No orders match your current search or status filter.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const isExpanded = Boolean(expandedIds[order.id]);
            const badgeClass =
              STATUS_BADGE_MAP[order.status] ||
              'bg-stone-500/20 text-stone-300 border-stone-500/30';

            return (
              <div
                key={order.id}
                data-testid={`order-row-${order.id}`}
                className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/25 p-4 sm:p-5 shadow-md"
              >
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-vanaj-ochre break-all">
                        {order.id}
                      </span>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize border ${badgeClass}`}
                      >
                        {order.status}
                      </span>
                      <span className="text-xs text-[#FDF0E0]/55">
                        {formatTimestamp(order.created_at)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#FDF0E0]">
                      <span className="font-semibold">{order.customer_name}</span>
                      <span className="text-xs text-[#FDF0E0]/70 break-all">
                        {order.customer_email}
                      </span>
                      <span className="text-xs text-[#FDF0E0]/70">
                        {order.customer_phone}
                      </span>
                    </div>

                    <div className="text-sm font-bold text-vanaj-ochre">
                      ₹{Number(order.total || 0).toLocaleString('en-IN')}{' '}
                      <span className="text-xs font-normal text-[#FDF0E0]/60">
                        ({getItemsCount(order.items)} items)
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {renderOrderActions(order)}
                    <button
                      type="button"
                      onClick={() => toggleExpand(order.id)}
                      aria-expanded={isExpanded}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-vanaj-ochre/30 bg-[#140B05] hover:bg-vanaj-ochre/10 text-[#FDF0E0] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      {isExpanded ? 'Hide Details' : 'Details'}
                    </button>
                  </div>
                </div>

                {isExpanded && renderExpandedDetails(order)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default OrdersTab;
