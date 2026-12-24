import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  CheckCircle2,
  IndianRupee,
  MessageSquare,
  Package,
  Shield,
  LogOut,
  AlertCircle,
  Check,
  Radio,
  LayoutGrid,
  Compass,
  Headphones,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../services/supabaseClient';
import {
  fetchAdminProfile,
  fetchAdminOrders,
  fetchAdminOrderById,
  fetchAdminComments,
  fetchAdminUsers,
  fetchAdminTourismBookings,
  updateAdminTourismBooking,
  deleteAdminTourismBooking,
  fetchAdminSupportIssues,
  updateAdminSupportIssue,
  createAdminSupportIssue,
  deleteAdminSupportIssue,
  sendOrderDetailsOnWhatsApp,
  markOrderCompleted,
  saveCompletionEmailSentAt,
  cancelAdminOrder,
  toggleCommentVisibility,
  deleteAdminComment,
  createAdminUser,
  removeAdminUser,
  subscribeToAdminRealtime,
} from '../services/adminService';
import { sendOrderCompletionEmail } from '../services/emailService';
import AdminLogin from '../components/admin/AdminLogin';
import OrdersTab from '../components/admin/OrdersTab';
import CommentsTab from '../components/admin/CommentsTab';
import AdminsTab from '../components/admin/AdminsTab';
import CatalogTab from '../components/admin/CatalogTab';
import TourismBookingsTab from '../components/admin/TourismBookingsTab';
import SupportIssuesTab from '../components/admin/SupportIssuesTab';
import {
  loadCatalogRows,
  getAllLiveCatalogSections,
  getCatalogMeta,
  adminSaveCatalogItem,
  adminRemoveCatalogItem,
  subscribeToCatalogRealtime,
} from '../services/catalogService';

const TABS = [
  { id: 'orders', label: 'Orders', icon: Package },
  { id: 'support_issues', label: 'Support Issues', icon: Headphones },
  { id: 'tourism_bookings', label: 'Tourism Bookings', icon: Compass },
  { id: 'catalog', label: 'Site Content', icon: LayoutGrid },
  { id: 'comments', label: 'Comments', icon: MessageSquare },
  { id: 'admins', label: 'Admins', icon: Shield },
];

/**
 * Secure Vanaj Admin Console (/admin).
 * Uses Supabase Auth + public.admins membership verification.
 */
const Admin = () => {
  const [session, setSession] = useState(null);
  const [adminProfile, setAdminProfile] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authError, setAuthError] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [tourismBookings, setTourismBookings] = useState([]);
  const [tourismTableMissing, setTourismTableMissing] = useState(false);
  const [busyBookingIds, setBusyBookingIds] = useState({});
  const [supportIssues, setSupportIssues] = useState([]);
  const [supportTableMissing, setSupportTableMissing] = useState(false);
  const [busyIssueIds, setBusyIssueIds] = useState({});
  const [comments, setComments] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [sectionsData, setSectionsData] = useState(() => getAllLiveCatalogSections());
  const [catalogTableMissing, setCatalogTableMissing] = useState(false);
  const [missingServiceRoleKey, setMissingServiceRoleKey] = useState(false);

  const [dataLoading, setDataLoading] = useState(false);
  const [banner, setBanner] = useState(null);
  const [inFlightOrderIds, setInFlightOrderIds] = useState({});
  const [busyCommentIds, setBusyCommentIds] = useState({});
  const [isAdminSubmitting, setIsAdminSubmitting] = useState(false);

  const inFlightRef = useRef(new Set());

  // Enforce noindex meta tag while /admin is active
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Vanaj Admin Console';

    let metaRobots = document.querySelector('meta[name="robots"]');
    const createdMeta = !metaRobots;
    const previousContent = metaRobots ? metaRobots.getAttribute('content') : null;

    if (!metaRobots) {
      metaRobots = document.createElement('meta');
      metaRobots.setAttribute('name', 'robots');
      document.head.appendChild(metaRobots);
    }
    metaRobots.setAttribute('content', 'noindex, nofollow');

    return () => {
      document.title = previousTitle;
      if (createdMeta && metaRobots.parentNode) {
        metaRobots.parentNode.removeChild(metaRobots);
      } else if (metaRobots && previousContent !== null) {
        metaRobots.setAttribute('content', previousContent);
      }
    };
  }, []);

  const verifySessionAdmin = useCallback(async (nextSession) => {
    setSession(nextSession);
    if (!nextSession?.user?.id) {
      setAdminProfile(null);
      setAuthChecking(false);
      return;
    }

    setAuthChecking(true);
    const { admin, error } = await fetchAdminProfile(nextSession.user.id);
    if (error) {
      setAuthError(error);
      setAdminProfile(null);
    } else {
      setAdminProfile(admin);
    }
    setAuthChecking(false);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthChecking(false);
      return;
    }

    let isMounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (isMounted) {
        verifySessionAdmin(data?.session || null);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (isMounted) {
        verifySessionAdmin(nextSession || null);
      }
    });

    return () => {
      isMounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, [verifySessionAdmin]);

  const loadDashboardData = useCallback(async (activeSession) => {
    const token = activeSession?.access_token;
    if (!token) return;

    setDataLoading(true);
    try {
      const [ordersData, commentsData, adminsResult, bookingsResult, issuesResult] = await Promise.all([
        fetchAdminOrders(),
        fetchAdminComments(),
        fetchAdminUsers(token),
        fetchAdminTourismBookings(token).catch(() => ({ bookings: [], tableMissing: true })),
        fetchAdminSupportIssues(token).catch(() => ({ issues: [], tableMissing: true })),
        loadCatalogRows({ force: true }),
      ]);
      setOrders(ordersData);
      setComments(commentsData);
      setAdmins(adminsResult.admins || []);
      setMissingServiceRoleKey(Boolean(adminsResult.missingServiceRoleKey));
      setTourismBookings(bookingsResult.bookings || []);
      setTourismTableMissing(Boolean(bookingsResult.tableMissing));
      setSupportIssues(issuesResult.issues || []);
      setSupportTableMissing(Boolean(issuesResult.tableMissing));
      setSectionsData(getAllLiveCatalogSections());
      setCatalogTableMissing(getCatalogMeta().tableMissing);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to load dashboard data.' });
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!adminProfile || !session) return;

    loadDashboardData(session);

    const unsubscribe = subscribeToAdminRealtime({
      onOrderChange: (payload) => {
        if (payload.eventType === 'INSERT' && payload.new) {
          setOrders((prev) => {
            if (prev.some((o) => o.id === payload.new.id)) return prev;
            return [payload.new, ...prev];
          });
        } else if (payload.eventType === 'UPDATE' && payload.new) {
          setOrders((prev) =>
            prev.map((o) => (o.id === payload.new.id ? payload.new : o))
          );
        } else if (payload.eventType === 'DELETE' && payload.old) {
          setOrders((prev) => prev.filter((o) => o.id !== payload.old.id));
        }
      },
      onCommentChange: (payload) => {
        if (payload.eventType === 'INSERT' && payload.new) {
          setComments((prev) => {
            if (prev.some((c) => c.id === payload.new.id)) return prev;
            return [payload.new, ...prev];
          });
        } else if (payload.eventType === 'UPDATE' && payload.new) {
          setComments((prev) =>
            prev.map((c) => (c.id === payload.new.id ? payload.new : c))
          );
        } else if (payload.eventType === 'DELETE' && payload.old) {
          setComments((prev) => prev.filter((c) => c.id !== payload.old.id));
        }
      },
      onTourismBookingChange: (payload) => {
        if (payload.eventType === 'INSERT' && payload.new) {
          setTourismBookings((prev) => {
            if (prev.some((b) => b.id === payload.new.id)) return prev;
            return [payload.new, ...prev];
          });
        } else if (payload.eventType === 'UPDATE' && payload.new) {
          setTourismBookings((prev) =>
            prev.map((b) => (b.id === payload.new.id ? payload.new : b))
          );
        } else if (payload.eventType === 'DELETE' && payload.old) {
          setTourismBookings((prev) => prev.filter((b) => b.id !== payload.old.id));
        }
      },
      onSupportIssueChange: (payload) => {
        if (payload.eventType === 'INSERT' && payload.new) {
          setSupportIssues((prev) => {
            if (prev.some((i) => i.id === payload.new.id)) return prev;
            return [payload.new, ...prev];
          });
        } else if (payload.eventType === 'UPDATE' && payload.new) {
          setSupportIssues((prev) =>
            prev.map((i) => (i.id === payload.new.id ? payload.new : i))
          );
        } else if (payload.eventType === 'DELETE' && payload.old) {
          setSupportIssues((prev) => prev.filter((i) => i.id !== payload.old.id));
        }
      },
    });

    const unsubscribeCatalog = subscribeToCatalogRealtime(() => {
      setSectionsData(getAllLiveCatalogSections());
      setCatalogTableMissing(getCatalogMeta().tableMissing);
    });

    return () => {
      unsubscribe();
      unsubscribeCatalog();
    };
  }, [adminProfile, session, loadDashboardData]);

  const handleSignIn = async ({ email, password }) => {
    if (!supabase) {
      setAuthError('Supabase is not configured in environment variables.');
      return;
    }
    setIsSigningIn(true);
    setAuthError('');
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setAuthError(error.message || 'Invalid login credentials.');
        return;
      }
      await verifySessionAdmin(data?.session || null);
    } catch (err) {
      setAuthError(err.message || 'Sign in failed.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setAdminProfile(null);
    setOrders([]);
    setTourismBookings([]);
    setSupportIssues([]);
    setComments([]);
    setAdmins([]);
    setAuthError('');
  };

  const upsertOrderInState = useCallback((updatedOrder) => {
    if (!updatedOrder?.id) return;
    setOrders((prev) =>
      prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
    );
  }, []);

  const handleOrderAction = async (orderId, action) => {
    if (inFlightRef.current.has(orderId) || inFlightOrderIds[orderId]) {
      return;
    }

    inFlightRef.current.add(orderId);
    setInFlightOrderIds((prev) => ({ ...prev, [orderId]: true }));

    try {
      if (action === 'cancel') {
        const cancelledOrder = await cancelAdminOrder(orderId);
        upsertOrderInState(cancelledOrder);
        setBanner({
          type: 'success',
          text: `Order ${orderId} marked as cancelled.`,
        });
        return;
      }

      if (action === 'complete') {
        const completedOrder = await markOrderCompleted(orderId);
        upsertOrderInState(completedOrder);

        if (completedOrder.completion_email_sent_at) {
          setBanner({
            type: 'success',
            text: `Order ${orderId} is already completed and its completion email was already sent.`,
          });
          return;
        }

        try {
          await sendOrderCompletionEmail(completedOrder, session?.access_token);
        } catch (emailErr) {
          setBanner({
            type: 'error',
            text: `Order ${orderId} marked completed, but completion email failed: ${emailErr.message || 'Unknown error'}`,
          });
          return;
        }

        const finalizedOrder = await saveCompletionEmailSentAt(
          orderId,
          new Date().toISOString()
        );
        upsertOrderInState(finalizedOrder);
        setBanner({
          type: 'success',
          text: `Order ${orderId} marked completed and completion email sent to ${finalizedOrder.customer_email}.`,
        });
        return;
      }

      if (action === 'resend_completion_email') {
        const latestOrder = await fetchAdminOrderById(orderId);
        upsertOrderInState(latestOrder);

        if (latestOrder.status !== 'completed') {
          throw new Error('Only completed orders can send a completion email.');
        }

        if (latestOrder.completion_email_sent_at) {
          setBanner({
            type: 'success',
            text: `Completion email was already sent for order ${orderId}.`,
          });
          return;
        }

        try {
          await sendOrderCompletionEmail(latestOrder, session?.access_token);
        } catch (emailErr) {
          setBanner({
            type: 'error',
            text: `Failed to send completion email for order ${orderId}: ${emailErr.message || 'Unknown error'}`,
          });
          return;
        }

        const finalizedOrder = await saveCompletionEmailSentAt(
          orderId,
          new Date().toISOString()
        );
        upsertOrderInState(finalizedOrder);
        setBanner({
          type: 'success',
          text: `Completion email sent to ${finalizedOrder.customer_email} for order ${orderId}.`,
        });
      }
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.message || 'Failed to update order status.',
      });
    } finally {
      inFlightRef.current.delete(orderId);
      setInFlightOrderIds((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
    }
  };

  const handleToggleCommentHidden = async (commentId, nextHidden) => {
    setBusyCommentIds((prev) => ({ ...prev, [commentId]: true }));
    try {
      const updated = await toggleCommentVisibility(commentId, nextHidden);
      setComments((prev) => prev.map((c) => (c.id === commentId ? updated : c)));
      setBanner({
        type: 'success',
        text: nextHidden ? 'Comment hidden from public view.' : 'Comment is now visible publicly.',
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to update comment.' });
    } finally {
      setBusyCommentIds((prev) => {
        const next = { ...prev };
        delete next[commentId];
        return next;
      });
    }
  };

  const handleDeleteComment = async (commentId) => {
    setBusyCommentIds((prev) => ({ ...prev, [commentId]: true }));
    try {
      await deleteAdminComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setBanner({ type: 'success', text: 'Comment permanently deleted.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to delete comment.' });
    } finally {
      setBusyCommentIds((prev) => {
        const next = { ...prev };
        delete next[commentId];
        return next;
      });
    }
  };

  const handleCreateAdmin = async ({ name, email, password }) => {
    setIsAdminSubmitting(true);
    try {
      const result = await createAdminUser({
        name,
        email,
        password,
        accessToken: session?.access_token,
      });
      if (result.admin) {
        setAdmins((prev) => {
          const filtered = prev.filter((a) => a.user_id !== result.admin.user_id);
          return [result.admin, ...filtered];
        });
      }
      setBanner({
        type: 'success',
        text: `Administrator ${name} (${email}) added.`,
      });
      return true;
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to add administrator.' });
      return false;
    } finally {
      setIsAdminSubmitting(false);
    }
  };

  const handleRemoveAdmin = async (userId) => {
    setIsAdminSubmitting(true);
    try {
      await removeAdminUser({
        userId,
        accessToken: session?.access_token,
      });
      setAdmins((prev) => prev.filter((a) => a.user_id !== userId));
      setBanner({ type: 'success', text: 'Administrator removed.' });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to remove administrator.' });
    } finally {
      setIsAdminSubmitting(false);
    }
  };

  const handleUpdateTourismBooking = async (bookingId, patch) => {
    setBusyBookingIds((prev) => ({ ...prev, [bookingId]: true }));
    try {
      const result = await updateAdminTourismBooking({
        id: bookingId,
        status: patch.status,
        adminNotes: patch.adminNotes,
        accessToken: session?.access_token,
      });
      if (result.booking) {
        setTourismBookings((prev) =>
          prev.map((b) => (b.id === bookingId ? result.booking : b))
        );
      }
      setTourismTableMissing(Boolean(result.tableMissing));
      setBanner({
        type: 'success',
        text: patch.status
          ? `Tourism booking ${bookingId} marked as ${patch.status}.`
          : `Saved coordinator note for booking ${bookingId}.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to update tourism booking.' });
    } finally {
      setBusyBookingIds((prev) => {
        const next = { ...prev };
        delete next[bookingId];
        return next;
      });
    }
  };

  const handleDeleteTourismBooking = async (bookingId) => {
    setBusyBookingIds((prev) => ({ ...prev, [bookingId]: true }));
    try {
      const result = await deleteAdminTourismBooking({
        id: bookingId,
        accessToken: session?.access_token,
      });
      setTourismBookings((prev) => prev.filter((b) => b.id !== bookingId));
      setTourismTableMissing(Boolean(result.tableMissing));
      setBanner({
        type: 'success',
        text: `Tourism booking ${bookingId} removed.`,
      });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to delete tourism booking.' });
    } finally {
      setBusyBookingIds((prev) => {
        const next = { ...prev };
        delete next[bookingId];
        return next;
      });
    }
  };

  const handleUpdateSupportIssue = async (issueId, patch) => {
    setBusyIssueIds((prev) => ({ ...prev, [issueId]: true }));
    try {
      const result = await updateAdminSupportIssue({
        id: issueId,
        status: patch.status,
        whatsappHalted: patch.whatsappHalted,
        haltWhatsapp: patch.haltWhatsapp,
        adminNotes: patch.adminNotes,
        category: patch.category,
        accessToken: session?.access_token,
      });
      if (result.issue) {
        setSupportIssues((prev) =>
          prev.map((i) => (i.id === issueId ? result.issue : i))
        );
      }
      setSupportTableMissing(Boolean(result.tableMissing));
      let text = `Updated support issue ${issueId}.`;
      if (patch.status === 'resolved' || patch.status === 'closed') {
        text = `Support issue ${issueId} marked ${patch.status}${result.issue?.whatsapp_halted ? ' and automated WhatsApp messages halted.' : '.'}`;
      } else if (patch.whatsappHalted === true) {
        text = `Automated WhatsApp messages halted for ${result.issue?.customer_phone || issueId}.`;
      } else if (patch.whatsappHalted === false) {
        text = `Automated WhatsApp messages resumed for ${result.issue?.customer_phone || issueId}.`;
      } else if (patch.adminNotes !== undefined) {
        text = `Saved admin note for support issue ${issueId}.`;
      }
      setBanner({ type: 'success', text });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to update support issue.' });
    } finally {
      setBusyIssueIds((prev) => {
        const next = { ...prev };
        delete next[issueId];
        return next;
      });
    }
  };

  const handleCreateSupportIssue = async (draft) => {
    try {
      const result = await createAdminSupportIssue(draft);
      setSupportTableMissing(Boolean(result.tableMissing));
      await loadDashboardData(session);
      setBanner({
        type: 'success',
        text: `Logged support issue ${result.issueId || ''} for ${draft.customerName}.`,
      });
      return true;
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to log support issue.' });
      return false;
    }
  };

  const handleDeleteSupportIssue = async (issueId) => {
    setBusyIssueIds((prev) => ({ ...prev, [issueId]: true }));
    try {
      const result = await deleteAdminSupportIssue({
        id: issueId,
        accessToken: session?.access_token,
      });
      setSupportIssues((prev) => prev.filter((i) => i.id !== issueId));
      setSupportTableMissing(Boolean(result.tableMissing));
      setBanner({ type: 'success', text: `Support issue ${issueId} deleted.` });
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to delete support issue.' });
    } finally {
      setBusyIssueIds((prev) => {
        const next = { ...prev };
        delete next[issueId];
        return next;
      });
    }
  };

  const handleSendOrderDetailsWhatsApp = async (issue) => {
    setBusyIssueIds((prev) => ({ ...prev, [issue.id]: true }));
    try {
      const res = await sendOrderDetailsOnWhatsApp({
        recipientPhone: issue.customer_phone,
        orderId: issue.order_id,
        customerName: issue.customer_name,
        bypassHalt: !issue.whatsapp_halted,
        accessToken: session?.access_token,
      });
      if (res.halted) {
        setBanner({
          type: 'error',
          text: `WhatsApp is halted for ${issue.customer_phone}. Click "Resume WA" first if you want to send order details.`,
        });
      } else if (res.sent) {
        setBanner({
          type: 'success',
          text: `Sent ${res.matchedOrders} order detail(s) to ${res.recipient} via WhatsApp.`,
        });
      } else {
        setBanner({
          type: 'success',
          text: `Order details lookup matched ${res.matchedOrders} order(s). ${res.notice || 'WhatsApp preview generated.'}`,
        });
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to send order details on WhatsApp.' });
    } finally {
      setBusyIssueIds((prev) => {
        const next = { ...prev };
        delete next[issue.id];
        return next;
      });
    }
  };

  const handleSaveCatalogItem = async (section, item) => {
    const isEditing = Boolean(item?.id);
    try {
      await adminSaveCatalogItem({
        section,
        item,
        accessToken: session?.access_token,
      });
      setSectionsData(getAllLiveCatalogSections());
      setCatalogTableMissing(getCatalogMeta().tableMissing);
      setBanner({
        type: 'success',
        text: isEditing
          ? `Updated "${item.name || item.word || 'item'}" on the live website.`
          : `Permanently added "${item.name || item.word || 'item'}" to the live website.`,
      });
      return true;
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to save item.' });
      return false;
    }
  };

  const handleRemoveCatalogItem = async (section, id) => {
    try {
      await adminRemoveCatalogItem({
        section,
        id,
        accessToken: session?.access_token,
      });
      setSectionsData(getAllLiveCatalogSections());
      setCatalogTableMissing(getCatalogMeta().tableMissing);
      setBanner({
        type: 'success',
        text: 'Item permanently removed from the live website.',
      });
      return true;
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to remove item.' });
      return false;
    }
  };

  const totalCatalogItems = useMemo(
    () => Object.values(sectionsData).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0),
    [sectionsData]
  );

  const summary = useMemo(() => {
    const activeOrders = orders.filter(
      (o) => o.status === 'confirmed' || o.status === 'pending'
    ).length;
    const completedOrders = orders.filter((o) => o.status === 'completed').length;
    const totalRevenue = orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    return {
      activeOrders,
      completedOrders,
      totalRevenue,
      totalComments: comments.length,
    };
  }, [orders, comments]);

  const summaryCards = [
    {
      label: 'Active Orders',
      value: summary.activeOrders,
      icon: Clock,
      accent: 'text-amber-300',
    },
    {
      label: 'Completed Orders',
      value: summary.completedOrders,
      icon: CheckCircle2,
      accent: 'text-emerald-300',
    },
    {
      label: 'Total Revenue',
      value: `₹${summary.totalRevenue.toLocaleString('en-IN')}`,
      icon: IndianRupee,
      accent: 'text-vanaj-ochre',
    },
    {
      label: 'Total Comments',
      value: summary.totalComments,
      icon: MessageSquare,
      accent: 'text-sky-300',
    },
  ];

  return (
    <div className="min-h-screen bg-[#140B05] text-[#FDF0E0] pt-24 pb-16">
      {!isSupabaseConfigured ? (
        <div className="max-w-lg mx-auto px-4 py-16">
          <div className="rounded-3xl bg-[#24150B] border border-red-500/35 p-6 text-center space-y-3">
            <AlertCircle size={32} className="text-red-400 mx-auto" />
            <h1 className="text-xl font-heading font-bold">Supabase Not Configured</h1>
            <p className="text-sm text-[#FDF0E0]/75">
              Add <code className="text-vanaj-ochre">VITE_SUPABASE_URL</code> and{' '}
              <code className="text-vanaj-ochre">VITE_SUPABASE_ANON_KEY</code> to your environment before using the admin console.
            </p>
          </div>
        </div>
      ) : authChecking ? (
        <div className="min-h-[65vh] flex items-center justify-center px-4">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-2 border-vanaj-ochre/30 border-t-vanaj-ochre rounded-full animate-spin" />
            <p className="text-sm text-[#FDF0E0]/70">Verifying administrator session...</p>
          </div>
        </div>
      ) : !session ? (
        <AdminLogin
          mode="login"
          onSignIn={handleSignIn}
          authError={authError}
          isSubmitting={isSigningIn}
        />
      ) : !adminProfile ? (
        <AdminLogin
          mode="denied"
          userEmail={session.user?.email || ''}
          onSignOut={handleSignOut}
        />
      ) : (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-vanaj-ochre/20 pb-5">
            <div>
              <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-vanaj-ochre font-semibold">
                <Radio size={14} className="text-emerald-400" />
                Vanaj Operations Console
              </div>
              <h1 className="text-2xl sm:text-3xl font-heading font-bold text-[#FDF0E0] mt-1">
                Johar, {adminProfile.name || session.user?.email}
              </h1>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-vanaj-ochre/35 bg-[#24150B] hover:bg-vanaj-ochre/15 text-[#FDF0E0] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors self-start sm:self-auto"
            >
              <LogOut size={16} />
              Sign Out
            </button>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {summaryCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/25 p-5 shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase tracking-wider text-[#FDF0E0]/65 font-semibold">
                      {card.label}
                    </span>
                    <Icon size={18} className={card.accent} />
                  </div>
                  <div className={`text-2xl sm:text-3xl font-bold mt-2 ${card.accent}`}>
                    {card.value}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Feedback Banner */}
          {banner && (
            <div
              role="status"
              className={`rounded-2xl px-4 py-3 text-sm flex items-center justify-between gap-3 border ${
                banner.type === 'error'
                  ? 'bg-red-950/60 border-red-500/40 text-red-200'
                  : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {banner.type === 'error' ? (
                  <AlertCircle size={18} className="text-red-400 shrink-0" />
                ) : (
                  <Check size={18} className="text-emerald-400 shrink-0" />
                )}
                <span className="break-words">{banner.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-xs underline opacity-80 hover:opacity-100 shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Navigation Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-vanaj-ochre/20 pb-3" role="tablist">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const count =
                tab.id === 'orders'
                  ? orders.length
                  : tab.id === 'support_issues'
                  ? supportIssues.filter((i) => i.status === 'open' || i.status === 'in_progress').length
                  : tab.id === 'tourism_bookings'
                  ? tourismBookings.length
                  : tab.id === 'catalog'
                  ? totalCatalogItems
                  : tab.id === 'comments'
                  ? comments.length
                  : admins.length;

              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                    isActive
                      ? 'bg-vanaj-ochre text-[#1A0F08] shadow-md'
                      : 'bg-[#24150B] text-[#FDF0E0]/80 border border-vanaj-ochre/25 hover:bg-vanaj-ochre/15'
                  }`}
                >
                  <Icon size={16} />
                  <span>{tab.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs ${
                      isActive
                        ? 'bg-[#1A0F08]/20 text-[#1A0F08]'
                        : 'bg-[#140B05] text-vanaj-ochre'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Tab Content */}
          {activeTab === 'orders' && (
            <OrdersTab
              orders={orders}
              isLoading={dataLoading}
              onRefresh={() => loadDashboardData(session)}
              onOrderAction={handleOrderAction}
              inFlightOrderIds={inFlightOrderIds}
            />
          )}

          {activeTab === 'support_issues' && (
            <SupportIssuesTab
              issues={supportIssues}
              tableMissing={supportTableMissing}
              isLoading={dataLoading}
              onRefresh={() => loadDashboardData(session)}
              onUpdateIssue={handleUpdateSupportIssue}
              onCreateIssue={handleCreateSupportIssue}
              onDeleteIssue={handleDeleteSupportIssue}
              onSendOrderDetails={handleSendOrderDetailsWhatsApp}
              busyIds={busyIssueIds}
            />
          )}

          {activeTab === 'tourism_bookings' && (
            <TourismBookingsTab
              bookings={tourismBookings}
              tableMissing={tourismTableMissing}
              isLoading={dataLoading}
              onRefresh={() => loadDashboardData(session)}
              onUpdateBooking={handleUpdateTourismBooking}
              onDeleteBooking={handleDeleteTourismBooking}
              busyIds={busyBookingIds}
            />
          )}

          {activeTab === 'catalog' && (
            <CatalogTab
              sectionsData={sectionsData}
              tableMissing={catalogTableMissing}
              onSaveItem={handleSaveCatalogItem}
              onRemoveItem={handleRemoveCatalogItem}
            />
          )}

          {activeTab === 'comments' && (
            <CommentsTab
              comments={comments}
              onToggleHidden={handleToggleCommentHidden}
              onDeleteComment={handleDeleteComment}
              busyCommentIds={busyCommentIds}
            />
          )}

          {activeTab === 'admins' && (
            <AdminsTab
              admins={admins}
              currentUserId={session.user?.id || ''}
              missingServiceRoleKey={missingServiceRoleKey}
              onCreateAdmin={handleCreateAdmin}
              onRemoveAdmin={handleRemoveAdmin}
              isSubmitting={isAdminSubmitting}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default Admin;
