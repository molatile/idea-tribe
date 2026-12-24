import { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Headphones,
  Layers,
  MessageCircle,
  Phone,
  PhoneCall,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { exportSupportIssuesToCsv } from '../../services/adminService';

const STATUS_FILTERS = [
  { value: 'active', label: 'Open / Active' },
  { value: 'all', label: 'All Issues' },
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' },
  { value: 'halted', label: 'WhatsApp Halted' },
];

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'All Categories' },
  { value: 'billing_address', label: 'Billing / Address Update' },
  { value: 'order_details', label: 'Order Details' },
  { value: 'delivery', label: 'Delivery' },
  { value: 'payment_refund', label: 'Payment / Refund' },
  { value: 'product_issue', label: 'Product Issue' },
  { value: 'general', label: 'General Support' },
];

const CATEGORY_LABEL_MAP = {
  billing_address: 'Billing / Address Update',
  order_details: 'Order Details',
  delivery: 'Delivery',
  payment_refund: 'Payment / Refund',
  product_issue: 'Product Issue',
  general: 'General Support',
};

const STATUS_BADGE_MAP = {
  open: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  in_progress: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  resolved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  closed: 'bg-stone-500/20 text-stone-300 border-stone-500/35',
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

function toWhatsAppUrl(phone, issue) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return null;
  const fullDigits = digits.length === 10 ? `91${digits}` : digits;
  const text = `Johar ${issue.customer_name || ''}! Following up on your Vanaj support request (${issue.id}): ${issue.summary}`;
  return `https://wa.me/${fullDigits}?text=${encodeURIComponent(text)}`;
}

function formatFieldLabel(key) {
  return String(key || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Admin Console tab for call-recorded customer support issues, requested detail updates
 * (e.g. billing address), resolving/closing tickets, and halting automated WhatsApp messages.
 */
const SupportIssuesTab = ({
  issues = [],
  tableMissing = false,
  isLoading = false,
  onRefresh,
  onUpdateIssue,
  onCreateIssue,
  onDeleteIssue,
  onSendOrderDetails,
  busyIds = {},
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState({});
  const [noteDrafts, setNoteDrafts] = useState({});
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [draftIssue, setDraftIssue] = useState({
    customerName: '',
    customerPhone: '',
    orderId: '',
    category: 'billing_address',
    summary: '',
    billingAddress: '',
  });

  const webhookUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-domain.vercel.app';
    return `${origin}/api/automated-message?action=edesy_webhook`;
  }, []);

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...issues]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .filter((issue) => {
        if (statusFilter === 'active') {
          if (!['open', 'in_progress'].includes(issue.status)) return false;
        } else if (statusFilter === 'halted') {
          if (!issue.whatsapp_halted) return false;
        } else if (statusFilter !== 'all' && issue.status !== statusFilter) {
          return false;
        }

        if (categoryFilter !== 'all' && issue.category !== categoryFilter) {
          return false;
        }

        if (!q) return true;
        const changesText = issue.requested_changes ? JSON.stringify(issue.requested_changes) : '';
        return [
          issue.id,
          issue.customer_name,
          issue.customer_phone,
          issue.order_id,
          issue.summary,
          issue.category,
          changesText,
        ].some((field) => String(field || '').toLowerCase().includes(q));
      });
  }, [issues, searchQuery, statusFilter, categoryFilter]);

  const toggleExpand = (issue) => {
    setExpandedIds((prev) => ({ ...prev, [issue.id]: !prev[issue.id] }));
    setNoteDrafts((prev) =>
      prev[issue.id] === undefined ? { ...prev, [issue.id]: issue.admin_notes || '' } : prev
    );
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {}
  };

  const handleManualCreate = async (e) => {
    e.preventDefault();
    if (!draftIssue.customerPhone.trim() || !draftIssue.summary.trim()) return;
    setIsCreating(true);
    try {
      const requestedChanges = draftIssue.billingAddress.trim()
        ? { billing_address: draftIssue.billingAddress.trim() }
        : {};
      const ok = await onCreateIssue({
        customerName: draftIssue.customerName.trim() || 'Caller',
        customerPhone: draftIssue.customerPhone.trim(),
        orderId: draftIssue.orderId.trim(),
        category: draftIssue.category,
        summary: draftIssue.summary.trim(),
        requestedChanges,
        source: 'admin_manual',
      });
      if (ok) {
        setDraftIssue({
          customerName: '',
          customerPhone: '',
          orderId: '',
          category: 'billing_address',
          summary: '',
          billingAddress: '',
        });
        setShowAddForm(false);
      }
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      {tableMissing && (
        <div className="rounded-2xl bg-amber-950/45 border border-amber-500/35 p-4 text-xs text-amber-200 flex items-start gap-3">
          <Layers size={16} className="text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-amber-100">Local server issues store active:</span>{' '}
            Recorded call issues are saved locally on the server. To persist them in Supabase with Realtime, run{' '}
            <code className="bg-black/30 px-1.5 py-0.5 rounded">supabase/support_issues_migration.sql</code> in Supabase SQL Editor.
          </div>
        </div>
      )}

      {/* Edesy Webhook Setup Strip */}
      <div className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/25 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wider text-vanaj-ochre flex items-center gap-1.5">
            <Headphones size={14} />
            Edesy Call Webhook Endpoint
          </div>
          <p className="text-xs text-[#FDF0E0]/70 mt-1 break-all">
            Paste this in Edesy Voice Agent → <strong>Settings → Webhooks</strong> (subscribe to <code className="text-vanaj-ochre">call.analyzed</code> / <code className="text-vanaj-ochre">call.ended</code>) so every recorded caller issue &amp; order-detail request flows here automatically:
          </p>
          <code className="inline-block mt-1.5 text-[11px] bg-[#140B05] border border-vanaj-ochre/20 rounded-lg px-2.5 py-1 text-emerald-300 break-all">
            {webhookUrl}
          </code>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyWebhook}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-vanaj-ochre/15 hover:bg-vanaj-ochre/25 border border-vanaj-ochre/35 text-vanaj-ochre text-xs font-semibold inline-flex items-center gap-1.5"
          >
            {copiedWebhook ? <Check size={14} /> : <Copy size={14} />}
            {copiedWebhook ? 'Copied' : 'Copy Webhook URL'}
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#140B05] hover:bg-vanaj-ochre/15 border border-vanaj-ochre/25 text-[#FDF0E0] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus size={14} />
            Log Issue
          </button>
        </div>
      </div>

      {/* Optional Manual Log Form */}
      {showAddForm && (
        <form
          onSubmit={handleManualCreate}
          className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/35 p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs"
        >
          <input
            type="text"
            placeholder="Customer name"
            value={draftIssue.customerName}
            onChange={(e) => setDraftIssue((d) => ({ ...d, customerName: e.target.value }))}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/40 focus:outline-none focus:border-vanaj-ochre"
          />
          <input
            type="tel"
            required
            placeholder="Phone number *"
            value={draftIssue.customerPhone}
            onChange={(e) => setDraftIssue((d) => ({ ...d, customerPhone: e.target.value }))}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/40 focus:outline-none focus:border-vanaj-ochre"
          />
          <select
            value={draftIssue.category}
            onChange={(e) => setDraftIssue((d) => ({ ...d, category: e.target.value }))}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] focus:outline-none focus:border-vanaj-ochre"
          >
            {CATEGORY_OPTIONS.filter((c) => c.value !== 'all').map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Order ID (optional, e.g. VNJ-...)"
            value={draftIssue.orderId}
            onChange={(e) => setDraftIssue((d) => ({ ...d, orderId: e.target.value }))}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/40 focus:outline-none focus:border-vanaj-ochre"
          />
          <input
            type="text"
            placeholder="Updated billing / delivery address (optional)"
            value={draftIssue.billingAddress}
            onChange={(e) => setDraftIssue((d) => ({ ...d, billingAddress: e.target.value }))}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/40 focus:outline-none focus:border-vanaj-ochre md:col-span-2"
          />
          <textarea
            rows={2}
            required
            placeholder="Issue summary recorded from the call *"
            value={draftIssue.summary}
            onChange={(e) => setDraftIssue((d) => ({ ...d, summary: e.target.value }))}
            className="px-3 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/40 focus:outline-none focus:border-vanaj-ochre md:col-span-2"
          />
          <div className="flex items-end justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-vanaj-ochre/25 text-[#FDF0E0]/75 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-vanaj-ochre text-[#1A0F08] font-semibold hover:bg-[#d8a43b] disabled:opacity-60"
            >
              {isCreating ? 'Saving...' : 'Save Issue'}
            </button>
          </div>
        </form>
      )}

      {/* Controls Bar */}
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="flex flex-col sm:flex-row gap-3 flex-1">
          <div className="relative flex-1 min-w-0">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-vanaj-ochre/70" />
            <input
              type="search"
              aria-label="Search support issues"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone, order ID, billing address, or issue..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/40 text-sm focus:outline-none focus:border-vanaj-ochre"
            />
          </div>

          <select
            aria-label="Filter support issues by status"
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

          <select
            aria-label="Filter support issues by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] text-sm focus:outline-none focus:border-vanaj-ochre"
          >
            {CATEGORY_OPTIONS.map((opt) => (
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
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#24150B] border border-vanaj-ochre/30 hover:bg-vanaj-ochre/15 text-[#FDF0E0] text-sm font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-60"
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => exportSupportIssuesToCsv(filteredIssues)}
            disabled={filteredIssues.length === 0}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-vanaj-ochre text-[#1A0F08] hover:bg-[#d8a43b] text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            <Download size={15} />
            Export CSV
          </button>
        </div>
      </div>

      {/* Empty State */}
      {filteredIssues.length === 0 ? (
        <div className="rounded-3xl bg-[#24150B] border border-vanaj-ochre/20 p-10 text-center space-y-2">
          <Headphones size={34} className="text-vanaj-ochre/60 mx-auto" />
          <h3 className="text-lg font-heading font-semibold text-[#FDF0E0]">
            No support call issues found
          </h3>
          <p className="text-sm text-[#FDF0E0]/60 max-w-md mx-auto">
            {issues.length === 0
              ? 'Issues recorded during Vanaj voice support calls (like billing address updates or order questions) will appear here automatically.'
              : 'Try changing the status/category filter or search query.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredIssues.map((issue) => {
            const isExpanded = Boolean(expandedIds[issue.id]);
            const isBusy = Boolean(busyIds[issue.id]);
            const badgeClass = STATUS_BADGE_MAP[issue.status] || STATUS_BADGE_MAP.open;
            const waUrl = toWhatsAppUrl(issue.customer_phone, issue);
            const changesEntries =
              issue.requested_changes && typeof issue.requested_changes === 'object'
                ? Object.entries(issue.requested_changes).filter(([, v]) => String(v || '').trim() !== '')
                : [];
            const isClosedOrResolved = issue.status === 'resolved' || issue.status === 'closed';

            return (
              <div
                key={issue.id}
                className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/25 overflow-hidden transition-colors"
              >
                {/* Header Row */}
                <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-vanaj-ochre">{issue.id}</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${badgeClass}`}>
                        {issue.status.replace('_', ' ')}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0]/85">
                        {CATEGORY_LABEL_MAP[issue.category] || 'General Support'}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1 ${
                          issue.whatsapp_halted
                            ? 'bg-red-500/15 text-red-300 border-red-500/35'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        }`}
                      >
                        {issue.whatsapp_halted ? <Ban size={11} /> : <MessageCircle size={11} />}
                        {issue.whatsapp_halted ? 'WhatsApp Halted' : 'Auto-WhatsApp Active'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <span className="font-semibold text-[#FDF0E0]">{issue.customer_name || 'Caller'}</span>
                      <a
                        href={`tel:${issue.customer_phone}`}
                        className="text-vanaj-ochre hover:underline inline-flex items-center gap-1 font-medium"
                      >
                        <Phone size={13} />
                        {issue.customer_phone}
                      </a>
                      {issue.order_id && (
                        <span className="text-xs font-mono text-sky-300 bg-sky-500/10 border border-sky-500/25 px-2 py-0.5 rounded">
                          Order: {issue.order_id}
                        </span>
                      )}
                      <span className="text-xs text-[#FDF0E0]/50">{formatTimestamp(issue.created_at)}</span>
                    </div>

                    <p className="text-xs sm:text-sm text-[#FDF0E0]/80 leading-relaxed line-clamp-2">
                      {issue.summary}
                    </p>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isClosedOrResolved && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onUpdateIssue(issue.id, { status: 'resolved', haltWhatsapp: true })}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                          title="Resolve issue and halt automated WhatsApp messages"
                        >
                          <CheckCircle2 size={14} />
                          Resolve &amp; Halt WA
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onUpdateIssue(issue.id, { status: 'closed', haltWhatsapp: true })}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-500/20 hover:bg-stone-500/35 border border-stone-400/35 text-stone-200 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                          title="Close issue and halt automated WhatsApp messages"
                        >
                          <XCircle size={14} />
                          Close
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onUpdateIssue(issue.id, { whatsappHalted: !issue.whatsapp_halted })}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 ${
                        issue.whatsapp_halted
                          ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/35 text-emerald-300'
                          : 'bg-red-500/15 hover:bg-red-500/25 border-red-500/35 text-red-300'
                      }`}
                    >
                      {issue.whatsapp_halted ? <Play size={13} /> : <Ban size={13} />}
                      {issue.whatsapp_halted ? 'Resume WA' : 'Halt WA'}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleExpand(issue)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#140B05] hover:bg-vanaj-ochre/15 border border-vanaj-ochre/25 text-[#FDF0E0] text-xs font-medium inline-flex items-center gap-1"
                    >
                      {isExpanded ? 'Hide' : 'Details'}
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                  </div>
                </div>

                {/* Expanded Panel */}
                {isExpanded && (
                  <div className="border-t border-vanaj-ochre/15 bg-[#1A0F08]/80 p-4 sm:p-5 space-y-4 text-xs">
                    {changesEntries.length > 0 && (
                      <div className="rounded-xl bg-[#140B05] border border-vanaj-ochre/25 p-3.5 space-y-2">
                        <div className="font-semibold uppercase tracking-wider text-vanaj-ochre text-[11px] flex items-center gap-1.5">
                          <FileText size={13} />
                          Recorded Details / Requested Updates
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {changesEntries.map(([key, val]) => (
                            <div key={key} className="rounded-lg bg-white/[0.03] border border-white/10 p-2.5">
                              <div className="text-[10px] uppercase tracking-wider text-[#FDF0E0]/55">
                                {formatFieldLabel(key)}
                              </div>
                              <div className="text-[#FDF0E0] font-medium mt-0.5 break-words">{String(val)}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {issue.transcript && (
                      <div className="rounded-xl bg-[#140B05] border border-vanaj-ochre/20 p-3.5 space-y-1.5">
                        <div className="font-semibold uppercase tracking-wider text-[#FDF0E0]/65 text-[11px]">
                          Call Transcript
                        </div>
                        <pre className="whitespace-pre-wrap font-sans text-xs text-[#FDF0E0]/80 max-h-48 overflow-y-auto leading-relaxed">
                          {issue.transcript}
                        </pre>
                      </div>
                    )}

                    {/* Contact & Order Details Dispatch */}
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`tel:${issue.customer_phone}`}
                        className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#24150B] hover:bg-vanaj-ochre/15 border border-vanaj-ochre/30 text-vanaj-ochre font-semibold inline-flex items-center gap-1.5"
                      >
                        <PhoneCall size={14} />
                        Call {issue.customer_phone}
                      </a>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-emerald-200 font-semibold inline-flex items-center gap-1.5"
                        >
                          <MessageCircle size={14} />
                          Open WhatsApp Chat
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onSendOrderDetails(issue)}
                        className="min-h-[38px] px-3.5 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/35 text-sky-200 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Send size={14} />
                        Send Order Details on WhatsApp
                      </button>
                      {isClosedOrResolved && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onUpdateIssue(issue.id, { status: 'open', whatsappHalted: false })}
                          className="min-h-[38px] px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          Reopen Issue
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onDeleteIssue(issue.id)}
                        className="min-h-[38px] px-3 py-2 rounded-xl bg-red-950/50 hover:bg-red-900/60 border border-red-500/35 text-red-300 font-semibold inline-flex items-center gap-1.5 ml-auto disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                        Delete
                      </button>
                    </div>

                    {/* Admin Notes */}
                    <div className="space-y-2">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#FDF0E0]/65">
                        Admin Notes
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <textarea
                          rows={2}
                          value={noteDrafts[issue.id] ?? issue.admin_notes ?? ''}
                          onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [issue.id]: e.target.value }))}
                          placeholder="e.g. Updated billing address in order record and confirmed with caller..."
                          className="flex-1 px-3 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/35 focus:outline-none focus:border-vanaj-ochre"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onUpdateIssue(issue.id, {
                              adminNotes: noteDrafts[issue.id] ?? issue.admin_notes ?? '',
                            })
                          }
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-vanaj-ochre text-[#1A0F08] font-semibold hover:bg-[#d8a43b] self-end disabled:opacity-50"
                        >
                          Save Note
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#FDF0E0]/45">
                      <span>Source: {issue.source || 'edesy_call'}</span>
                      {issue.external_call_id && <span>Call ID: {issue.external_call_id}</span>}
                      {issue.resolved_at && <span>Resolved: {formatTimestamp(issue.resolved_at)}</span>}
                      {issue.whatsapp_halted_at && <span>WA Halted: {formatTimestamp(issue.whatsapp_halted_at)}</span>}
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

export default SupportIssuesTab;
