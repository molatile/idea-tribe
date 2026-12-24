import { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ConversationProvider, useConversation } from '@elevenlabs/react';
import {
  Phone,
  PhoneOff,
  PhoneCall,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Headphones,
  X,
  AlertCircle,
  Send,
  ThumbsUp,
  ThumbsDown,
  MessageSquare,
  Sparkles,
  KeyRound,
  Bell,
  Copy,
  Check,
  ExternalLink,
  Settings2,
  Trash2
} from 'lucide-react';
import {
  executeVoiceAction,
  getCartSummary,
  matchTranscriptCommand,
  stopCurrentAudio
} from '../../services/voiceNavigationService';
import {
  buildSupportClientTools,
  buildSupportContextSummary,
  createActionDeduplicator,
  ELEVENLABS_AGENT_SYSTEM_PROMPT,
  ELEVENLABS_CLIENT_TOOL_NAMES,
  getActionDedupeKey
} from '../../services/supportVoiceTools';
import {
  buildCartReminderMessage,
  buildOrderConfirmationMessage,
  clearAutomatedMessageLog,
  getAutomatedMessageLog,
  sendAutomatedMessage
} from '../../services/automatedMessageService';

const SUPPORT_TOPICS = [
  'Navigate pages, dances, food, map & tourism',
  'Shop, manage cart & place orders by voice',
  'Translate tribal languages & flashcards',
  '24/7 artisan order & heritage support'
];

const AGENT_ID_STORAGE_KEY = 'vanaj_elevenlabs_agent_id';
const SUPPORT_PHONE_TEL = 'tel:+919429491740';
const SUPPORT_PHONE_DISPLAY = '+91 94294 91740';
const SUPPORT_WHATSAPP_NUMBER = '919341931941';
const SUPPORT_WHATSAPP_DISPLAY = '+91 9341931941';

function formatCallDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getReadableMicError(err) {
  if (!err) return 'Unable to access microphone.';
  if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
    return 'Microphone access was denied. Please allow microphone permission in your browser to start a support call.';
  }
  if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
    return 'No microphone was found on this device. Please connect a microphone and try again.';
  }
  return err.message || 'Could not initialize audio input for the call.';
}

function SupportCallInner() {
  const location = useLocation();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [isRequestingSession, setIsRequestingSession] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [messages, setMessages] = useState([]);
  const [noteInput, setNoteInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [needsAgentSetup, setNeedsAgentSetup] = useState(false);
  const [customAgentId, setCustomAgentId] = useState(() => {
    try {
      return sessionStorage.getItem(AGENT_ID_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [feedbackSent, setFeedbackSent] = useState(null);
  const [lastCallDuration, setLastCallDuration] = useState(0);
  const [activeDeskTab, setActiveDeskTab] = useState('agent'); // 'agent' | 'automations' | 'setup'
  const [sessionMode, setSessionMode] = useState('voice'); // 'voice' | 'text'
  const [autoMessages, setAutoMessages] = useState(() => getAutomatedMessageLog());
  const [autoChannel, setAutoChannel] = useState('in_app');
  const [autoTemplate, setAutoTemplate] = useState('order_confirmation');
  const [autoPhone, setAutoPhone] = useState('');
  const [autoCustomerName, setAutoCustomerName] = useState('');
  const [autoCustomText, setAutoCustomText] = useState('');
  const [isSendingAutoMsg, setIsSendingAutoMsg] = useState(false);
  const [autoMsgNotice, setAutoMsgNotice] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const transcriptEndRef = useRef(null);
  const callSecondsRef = useRef(0);
  const navigateRef = useRef(navigate);
  const pathnameRef = useRef(location.pathname);
  const deduplicatorRef = useRef(createActionDeduplicator(3000));
  const sendContextualUpdateRef = useRef(null);

  useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);

  useEffect(() => {
    pathnameRef.current = location.pathname;
  }, [location.pathname]);

  const appendActionMessage = useCallback((label) => {
    if (!label) return;
    setMessages((prev) => [
      ...prev,
      {
        id: `action-${Date.now()}-${Math.random()}`,
        role: 'action',
        text: label
      }
    ]);
  }, []);

  const pushContextUpdate = useCallback((extraNote) => {
    const updater = sendContextualUpdateRef.current;
    if (!updater) return;
    try {
      const base = buildSupportContextSummary(pathnameRef.current);
      updater(extraNote ? `${extraNote} ${base}` : base);
    } catch {
      // Contextual updates are optional depending on agent configuration
    }
  }, []);

  const runTranscriptCommandBridge = useCallback((text) => {
    const matched = matchTranscriptCommand(text);
    if (!matched) return false;

    const dedupeKey = getActionDedupeKey(matched);
    if (deduplicatorRef.current.shouldSkip(dedupeKey)) {
      return false;
    }

    deduplicatorRef.current.mark(dedupeKey);
    executeVoiceAction(matched, navigateRef.current);
    appendActionMessage(matched.reply || matched.category || 'Executed site command');
    pushContextUpdate(`[Site Action Executed for user command "${text}"]: ${matched.reply || matched.category}.`);
    return true;
  }, [appendActionMessage, pushContextUpdate]);

  const handleConnect = useCallback(({ conversationId }) => {
    setIsRequestingSession(false);
    setErrorMsg('');
    setNeedsAgentSetup(false);
    setFeedbackSent(null);
    setLastCallDuration(0);
    setCallSeconds(0);
    callSecondsRef.current = 0;

    if (conversationId) {
      console.info('[CustomerSupportCall] Connected:', conversationId);
    }
  }, []);

  const handleDisconnect = useCallback((details) => {
    setIsRequestingSession(false);
    if (callSecondsRef.current > 0) {
      setLastCallDuration(callSecondsRef.current);
    }

    if (!details || details.reason === 'user') {
      return;
    }

    const detailReason =
      details.closeReason ||
      details.message ||
      details.context?.reason ||
      '';

    if (details.reason === 'error') {
      setErrorMsg(
        detailReason ||
          'Voice call connection dropped. Please check your ElevenLabs agent status, domain allowlist, or account credits.'
      );
    } else if (details.reason === 'agent' && callSecondsRef.current < 2) {
      setErrorMsg(
        detailReason
          ? `Support agent ended the call (${detailReason}). Check your ElevenLabs agent status, allowlist, or credits.`
          : 'Support agent disconnected right away. Check your ElevenLabs agent status, domain allowlist, or remaining credits in the ElevenLabs dashboard.'
      );
    }
  }, []);

  const handleMessage = useCallback((payload) => {
    if (!payload?.message) return;
    const role = payload.role === 'agent' || payload.source === 'ai' ? 'agent' : 'user';
    setMessages((prev) => [
      ...prev,
      {
        id: payload.event_id ?? `${Date.now()}-${Math.random()}`,
        role,
        text: payload.message
      }
    ]);

    if (role === 'user') {
      runTranscriptCommandBridge(payload.message);
    }
  }, [runTranscriptCommandBridge]);

  const handleError = useCallback((message) => {
    setIsRequestingSession(false);
    setErrorMsg(typeof message === 'string' ? message : 'Support call encountered an error.');
  }, []);

  const handleUnhandledClientTool = useCallback((toolCall) => {
    const name = toolCall?.tool_name;
    const params = toolCall?.parameters || {};
    if (!name) return;
    const fallbackCommand = params.command || params.query || params.path || `${name.replace(/_/g, ' ')} ${Object.values(params).join(' ')}`.trim();
    runTranscriptCommandBridge(fallbackCommand);
  }, [runTranscriptCommandBridge]);

  const conversation = useConversation({
    micMuted,
    volume: speakerMuted ? 0 : 0.9,
    onConnect: handleConnect,
    onDisconnect: handleDisconnect,
    onMessage: handleMessage,
    onError: handleError,
    onUnhandledClientToolCall: handleUnhandledClientTool
  });

  const {
    startSession,
    endSession,
    status,
    message: statusErrorMessage,
    isSpeaking,
    sendUserMessage,
    sendContextualUpdate,
    canSendFeedback,
    sendFeedback
  } = conversation;

  useEffect(() => {
    sendContextualUpdateRef.current = sendContextualUpdate;
  }, [sendContextualUpdate]);

  const isConnected = status === 'connected';
  const isConnecting = isRequestingSession || status === 'connecting';

  // Open support drawer via custom window event (e.g. from Footer link)
  useEffect(() => {
    const onOpenSupport = () => setIsOpen(true);
    window.addEventListener('vanaj:open-support-call', onOpenSupport);
    return () => window.removeEventListener('vanaj:open-support-call', onOpenSupport);
  }, []);

  // Track active call duration
  useEffect(() => {
    if (!isConnected) return undefined;
    const timer = setInterval(() => {
      setCallSeconds((prev) => {
        const next = prev + 1;
        callSecondsRef.current = next;
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isConnected]);

  // Send subtle page & cart context right after connection stabilizes and whenever route or cart changes
  useEffect(() => {
    if (!isConnected) return;
    pushContextUpdate();
  }, [isConnected, location.pathname, pushContextUpdate]);

  useEffect(() => {
    if (!isConnected) return undefined;
    const onCartUpdate = () => pushContextUpdate('[Cart Updated]');
    window.addEventListener('vanaj:cart-action', onCartUpdate);
    return () => window.removeEventListener('vanaj:cart-action', onCartUpdate);
  }, [isConnected, pushContextUpdate]);

  // Listen for automated messages & order completions so the desk and ElevenLabs agent stay synced
  useEffect(() => {
    const refreshAutoMessages = (e) => {
      setAutoMessages(getAutomatedMessageLog());
      const detail = e?.detail;
      if (detail && !detail.cleared && isConnected && detail.message) {
        pushContextUpdate(`[Automated ${detail.channel} Message Logged]: "${detail.message}".`);
      }
    };
    window.addEventListener('vanaj:automated-message', refreshAutoMessages);
    return () => window.removeEventListener('vanaj:automated-message', refreshAutoMessages);
  }, [isConnected, pushContextUpdate]);

  // Auto-scroll transcript to latest message
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleStartCall = async (overrideAgentId, modeOverride) => {
    if (isConnecting || isConnected) return;

    const chosenMode = modeOverride === 'text' || modeOverride === 'voice' ? modeOverride : sessionMode;
    const isTextMode = chosenMode === 'text';

    setSessionMode(chosenMode);
    setActiveDeskTab('agent');
    setErrorMsg('');
    setNeedsAgentSetup(false);
    setMessages([]);
    setFeedbackSent(null);
    setMicMuted(false);
    stopCurrentAudio();
    setIsRequestingSession(true);

    // Verify browser mic access only for voice mode (text chat needs no microphone)
    if (!isTextMode && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const testStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        testStream.getTracks().forEach((track) => track.stop());
      } catch (micErr) {
        setIsRequestingSession(false);
        setErrorMsg(getReadableMicError(micErr));
        return;
      }
    }

    const activeAgentOverride = (typeof overrideAgentId === 'string' ? overrideAgentId : customAgentId).trim();

    try {
      const response = await fetch('/api/elevenlabs-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectionType: isTextMode ? 'websocket' : 'webrtc',
          ...(activeAgentOverride ? { agentId: activeAgentOverride } : {})
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setIsRequestingSession(false);
        if (data.missingAgentId) {
          setNeedsAgentSetup(true);
        }
        setErrorMsg(data.error || 'Could not establish a support call session.');
        return;
      }

      if (activeAgentOverride) {
        try {
          sessionStorage.setItem(AGENT_ID_STORAGE_KEY, activeAgentOverride);
        } catch {
          // Ignore storage errors in restricted environments
        }
      }

      const clientTools = buildSupportClientTools({
        navigate: (...args) => navigateRef.current(...args),
        getPathname: () => pathnameRef.current,
        deduplicator: deduplicatorRef.current,
        onActionExecuted: ({ label }) => {
          appendActionMessage(label);
          pushContextUpdate(`[Tool Executed]: ${label}.`);
        }
      });

      if (isTextMode) {
        if (data.signedUrl) {
          startSession({
            signedUrl: data.signedUrl,
            connectionType: 'websocket',
            textOnly: true,
            clientTools
          });
        } else if (data.agentId) {
          startSession({
            agentId: data.agentId,
            connectionType: 'websocket',
            textOnly: true,
            clientTools
          });
        } else {
          setIsRequestingSession(false);
          setErrorMsg('Server did not return valid ElevenLabs text chat credentials.');
        }
      } else if (data.conversationToken) {
        startSession({
          conversationToken: data.conversationToken,
          connectionType: 'webrtc',
          clientTools
        });
      } else if (data.signedUrl) {
        startSession({
          signedUrl: data.signedUrl,
          connectionType: 'websocket',
          clientTools
        });
      } else {
        setIsRequestingSession(false);
        setErrorMsg('Server did not return valid ElevenLabs session credentials.');
      }
    } catch (err) {
      setIsRequestingSession(false);
      setErrorMsg(err.message || 'Network error while connecting to Vanaj Support.');
    }
  };

  const handleSendAutomatedTest = async (e) => {
    e.preventDefault();
    setAutoMsgNotice('');
    setIsSendingAutoMsg(true);

    const cart = getCartSummary(false);
    const name = autoCustomerName.trim() || 'Ananya Soren';
    const itemsText = cart.items.length
      ? cart.items.map(i => `${i.name} x${i.quantity || 1}`).join(', ')
      : 'Santhali Tribe Clothing x1';

    let bodyText = autoCustomText.trim();
    if (!bodyText) {
      if (autoTemplate === 'cart_reminder') {
        bodyText = buildCartReminderMessage({
          customerName: name,
          itemsSummary: itemsText,
          totalAmount: cart.total ? `₹${cart.total.toLocaleString('en-IN')}` : '₹1,199'
        });
      } else if (autoTemplate === 'workshop_followup') {
        bodyText = `Johar ${name}! Thank you for your interest in Vanaj Jharkhand artisan workshops. Reply here or call ${SUPPORT_PHONE_DISPLAY} to confirm your slot.`;
      } else {
        bodyText = buildOrderConfirmationMessage({
          orderId: 'VNJ-DEMO-1042',
          customerName: name,
          itemsSummary: itemsText,
          totalAmount: cart.total || 1199
        });
      }
    }

    try {
      const entry = await sendAutomatedMessage({
        channel: autoChannel,
        recipientPhone: autoPhone.trim(),
        customerName: name,
        message: bodyText,
        orderId: autoTemplate === 'order_confirmation' ? 'VNJ-DEMO-1042' : '',
        totalAmount: cart.total ? `₹${cart.total.toLocaleString('en-IN')}` : '₹1,199',
        itemsSummary: itemsText,
        triggerType: `manual_${autoTemplate}`
      });

      if (autoChannel === 'in_app' && isConnected) {
        try {
          sendUserMessage(`[Automated Notification]: ${entry.message}`);
        } catch {}
      }

      if (entry.requiresPhoneNumber) {
        setAutoMsgNotice(
          autoChannel === 'whatsapp'
            ? 'Saved preview: To send real WhatsApp order messages via Edesy (+91 94294 91740), connect it in wa-connect.edesy.in and add EDESY_API_KEY + EDESY_WHATSAPP_PHONE_NUMBER_ID in .env (or use ElevenLabs WhatsApp).'
            : 'Saved preview: To send real automated SMS via Twilio, add TWILIO_PHONE_NUMBER and Twilio credentials in .env.'
        );
      } else {
        setAutoMsgNotice(
          autoChannel === 'in_app'
            ? 'In-app automated message dispatched (no phone number required).'
            : `Automated ${autoChannel} message sent to ${entry.recipient}.`
        );
      }
      setAutoCustomText('');
    } finally {
      setIsSendingAutoMsg(false);
    }
  };

  const handleCopyPrompt = async () => {
    const fullGuide = `${ELEVENLABS_AGENT_SYSTEM_PROMPT}\n\nClient Tools to register in ElevenLabs Dashboard:\n${ELEVENLABS_CLIENT_TOOL_NAMES.join(', ')}`;
    try {
      await navigator.clipboard.writeText(fullGuide);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {}
  };

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_PHONE_DISPLAY);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2000);
    } catch {}
  };

  const handleEndCall = () => {
    setIsRequestingSession(false);
    endSession();
  };

  const handleSendNote = (e) => {
    e.preventDefault();
    const clean = noteInput.trim();
    if (!clean || !isConnected) return;
    setNoteInput('');
    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, role: 'user', text: clean }
    ]);
    runTranscriptCommandBridge(clean);
    try {
      sendUserMessage(clean);
    } catch {
      setErrorMsg('Unable to send text note right now.');
    }
  };

  const handleSendFeedback = (isPositive) => {
    try {
      sendFeedback(isPositive);
      setFeedbackSent(isPositive ? 'up' : 'down');
    } catch {
      // Ignore if session already closed feedback window
    }
  };

  const displayError = errorMsg || (status === 'error' ? statusErrorMessage : '');

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            id="customer-support-panel"
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="fixed bottom-24 left-4 sm:left-8 z-[9998] w-[calc(100vw-2rem)] max-w-sm sm:max-w-md rounded-2xl bg-[#0D0D0D]/95 border border-[#C9952A]/35 backdrop-blur-xl shadow-2xl shadow-black/80 text-white overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-white/[0.02]">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors ${
                    isConnected
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                      : 'bg-[#C9952A]/20 border-[#C9952A]/40 text-[#C9952A]'
                  }`}
                >
                  {isConnected ? <PhoneCall size={17} /> : <Headphones size={17} />}
                </div>
                <div>
                  <h3 className="font-heading text-sm font-semibold tracking-wide text-white">
                    Vanaj Customer Support
                  </h3>
                  <p className="text-[11px] text-neutral-400 font-body flex items-center gap-1.5">
                    {isConnecting ? (
                      <span className="text-amber-300 flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-amber-300 animate-ping" />
                        Connecting call...
                      </span>
                    ) : isConnected ? (
                      <span className="text-emerald-400 font-medium flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        Live Call · {formatCallDuration(callSeconds)}
                      </span>
                    ) : (
                      <span>ElevenLabs Voice & Messaging Desk</span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActiveDeskTab((t) => (t === 'setup' ? 'agent' : 'setup'))}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    activeDeskTab === 'setup'
                      ? 'text-[#C9952A] bg-[#C9952A]/15'
                      : 'text-neutral-400 hover:text-white hover:bg-white/10'
                  }`}
                  aria-label="Agent Prompt and Tool Setup"
                  title="ElevenLabs Agent Tools & Setup"
                >
                  <Settings2 size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Minimize Customer Support"
                  title={isConnected ? 'Minimize (session stays active)' : 'Close Support'}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Desk Navigation Tabs */}
            <div className="flex border-b border-white/10 bg-white/[0.01] text-xs font-medium">
              <button
                type="button"
                onClick={() => setActiveDeskTab('agent')}
                className={`flex-1 py-2.5 px-3 flex items-center justify-center gap-1.5 transition-colors cursor-pointer border-b-2 ${
                  activeDeskTab === 'agent'
                    ? 'border-[#C9952A] text-[#C9952A] bg-[#C9952A]/5'
                    : 'border-transparent text-neutral-400 hover:text-white'
                }`}
              >
                <Phone size={13} />
                <span>Call / Chat</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveDeskTab('automations')}
                className={`flex-1 py-2.5 px-3 flex items-center justify-center gap-1.5 transition-colors cursor-pointer border-b-2 ${
                  activeDeskTab === 'automations'
                    ? 'border-[#C9952A] text-[#C9952A] bg-[#C9952A]/5'
                    : 'border-transparent text-neutral-400 hover:text-white'
                }`}
              >
                <Bell size={13} />
                <span>Auto Messages</span>
                {autoMessages.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-[#C9952A]/20 text-[#C9952A]">
                    {autoMessages.length}
                  </span>
                )}
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar">
              {activeDeskTab === 'setup' ? (
                <div className="space-y-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-[#C9952A]/10 border border-[#C9952A]/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#C9952A] uppercase tracking-wider text-[11px]">
                        ElevenLabs Dashboard Setup
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyPrompt}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#C9952A] text-black font-semibold hover:bg-[#d8a43b] cursor-pointer"
                      >
                        {copiedPrompt ? <Check size={12} /> : <Copy size={12} />}
                        <span>{copiedPrompt ? 'Copied' : 'Copy Prompt & Tools'}</span>
                      </button>
                    </div>
                    <p className="text-neutral-300 leading-relaxed">
                      Paste this System Prompt and register the Client Tools in your ElevenLabs Agent dashboard so the agent triggers site actions directly (the browser transcript bridge also auto-handles spoken commands).
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                    <span className="text-[11px] font-semibold text-white block">
                      Do I need a phone number for Automated Messages?
                    </span>
                    <p className="text-neutral-300 leading-relaxed">
                      • <strong className="text-white">In-App Agent & Email:</strong> No phone number needed — works immediately in browser.<br />
                      • <strong className="text-white">Edesy WhatsApp (Order Alerts):</strong> Connect <span className="text-[#C9952A]">+91 94294 91740</span> at <code className="text-[#C9952A]">wa-connect.edesy.in</code> and set <code className="text-[#C9952A]">EDESY_API_KEY</code> + <code className="text-[#C9952A]">EDESY_WHATSAPP_PHONE_NUMBER_ID</code>.<br />
                      • <strong className="text-white">ElevenLabs WhatsApp:</strong> Alternative — requires <code className="text-[#C9952A]">ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID</code>.<br />
                      • <strong className="text-white">Twilio SMS:</strong> Yes — requires a Twilio phone number (<code className="text-[#C9952A]">TWILIO_PHONE_NUMBER</code>).
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                    <span className="text-[11px] font-semibold text-neutral-300 block">
                      Registered Client Tools ({ELEVENLABS_CLIENT_TOOL_NAMES.length})
                    </span>
                    <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto">
                      {ELEVENLABS_CLIENT_TOOL_NAMES.map((toolName) => (
                        <code
                          key={toolName}
                          className="px-1.5 py-0.5 rounded bg-black/50 border border-white/10 text-[10px] text-[#C9952A]"
                        >
                          {toolName}
                        </code>
                      ))}
                    </div>
                  </div>
                </div>
              ) : activeDeskTab === 'automations' ? (
                <div className="space-y-4 text-xs">
                  <form onSubmit={handleSendAutomatedTest} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#C9952A] uppercase tracking-wider text-[11]">
                        Send Automated Message
                      </span>
                      <span className="text-[10px] text-neutral-400">
                        {autoChannel === 'in_app' ? 'No phone needed' : 'Requires business number'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'in_app', label: 'In-App' },
                        { id: 'whatsapp', label: 'WhatsApp' },
                        { id: 'sms', label: 'Twilio SMS' }
                      ].map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setAutoChannel(ch.id)}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                            autoChannel === ch.id
                              ? 'bg-[#C9952A] text-black border-[#C9952A]'
                              : 'bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10'
                          }`}
                        >
                          {ch.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={autoCustomerName}
                        onChange={(e) => setAutoCustomerName(e.target.value)}
                        placeholder="Customer name"
                        className="bg-black/40 border border-white/15 focus:border-[#C9952A] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-neutral-500 outline-none"
                      />
                      <select
                        value={autoTemplate}
                        onChange={(e) => setAutoTemplate(e.target.value)}
                        className="bg-black/60 border border-white/15 focus:border-[#C9952A] rounded-lg px-2 py-1.5 text-xs text-white outline-none"
                      >
                        <option value="order_confirmation">Order Confirmation</option>
                        <option value="cart_reminder">Cart Reminder</option>
                        <option value="workshop_followup">Workshop Follow-Up</option>
                      </select>
                    </div>

                    {autoChannel !== 'in_app' && (
                      <input
                        type="tel"
                        value={autoPhone}
                        onChange={(e) => setAutoPhone(e.target.value)}
                        placeholder="Recipient phone (e.g. +91 9876543210)"
                        className="w-full bg-black/40 border border-white/15 focus:border-[#C9952A] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-neutral-500 outline-none"
                      />
                    )}

                    <textarea
                      rows={2}
                      value={autoCustomText}
                      onChange={(e) => setAutoCustomText(e.target.value)}
                      placeholder="Optional custom message (leave blank to auto-generate from template & cart)..."
                      className="w-full bg-black/40 border border-white/15 focus:border-[#C9952A] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-neutral-500 outline-none resize-none"
                    />

                    <button
                      type="submit"
                      disabled={isSendingAutoMsg}
                      className="w-full py-2 px-3 rounded-lg bg-[#C9952A] hover:bg-[#d8a43b] text-black font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <Send size={13} />
                      <span>{isSendingAutoMsg ? 'Dispatching...' : 'Trigger Automated Message'}</span>
                    </button>

                    {autoMsgNotice && (
                      <p className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-400/25 rounded-lg p-2 leading-relaxed">
                        {autoMsgNotice}
                      </p>
                    )}
                  </form>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
                      <span>Recent Automated Messages</span>
                      {autoMessages.length > 0 && (
                        <button
                          type="button"
                          onClick={clearAutomatedMessageLog}
                          className="text-neutral-400 hover:text-red-300 flex items-center gap-1 normal-case font-normal cursor-pointer"
                        >
                          <Trash2 size={11} /> Clear
                        </button>
                      )}
                    </div>

                    {autoMessages.length === 0 ? (
                      <p className="text-neutral-400 text-center py-4 bg-white/[0.02] rounded-xl border border-white/5">
                        Orders placed via Checkout or the ElevenLabs agent automatically log confirmation messages here.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                        {autoMessages.map((item) => (
                          <div key={item.id} className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="uppercase font-semibold text-[#C9952A]">
                                {item.channel} {item.simulated ? '· Preview' : '· Sent'}
                              </span>
                              <span className="text-neutral-400">{item.recipient}</span>
                            </div>
                            <p className="text-neutral-200 leading-relaxed">{item.message}</p>
                            {item.whatsappDeepLink && item.channel === 'whatsapp' && (
                              <a
                                href={item.whatsappDeepLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] text-emerald-400 hover:underline pt-0.5"
                              >
                                <ExternalLink size={10} /> Open in WhatsApp
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
              {/* Active Call / Chat Visualizer & Controls */}
              {(isConnected || isConnecting) && (
                <div className="flex flex-col items-center justify-center py-5 px-4 rounded-xl bg-gradient-to-b from-[#C9952A]/12 via-emerald-500/5 to-transparent border border-[#C9952A]/25">
                  <div className="relative flex items-center justify-center w-20 h-20 mb-3">
                    {isConnected && (
                      <>
                        <span
                          className={`absolute inset-0 rounded-full border transition-all duration-500 ${
                            isSpeaking
                              ? 'border-[#C9952A] animate-ping opacity-50'
                              : 'border-emerald-400/40 animate-pulse opacity-60'
                          }`}
                        />
                        <span
                          className={`absolute -inset-2 rounded-full border transition-all duration-500 ${
                            isSpeaking ? 'border-[#C9952A]/40' : 'border-white/10'
                          }`}
                        />
                      </>
                    )}
                    <div
                      className={`w-16 h-16 rounded-full flex items-center justify-center border ${
                        isConnecting
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                          : isSpeaking
                          ? 'bg-[#C9952A]/25 border-[#C9952A] text-[#C9952A]'
                          : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                      }`}
                    >
                      {isConnecting ? (
                        <div className="w-6 h-6 border-2 border-amber-300 border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Headphones size={26} />
                      )}
                    </div>
                  </div>

                  <p className="font-heading text-sm font-semibold tracking-wide text-white">
                    {isConnecting
                      ? 'Connecting to Vanaj Care...'
                      : sessionMode === 'text'
                      ? 'Text Control Active'
                      : isSpeaking
                      ? 'Support Agent Speaking'
                      : micMuted
                      ? 'Microphone Muted'
                      : 'Listening to You...'}
                  </p>
                  <p className="text-xs text-neutral-400 mt-1 text-center">
                    {isConnected
                      ? sessionMode === 'text'
                        ? 'Type below — control navigation, cart, orders & automated messages'
                        : 'Speak naturally — navigate, control media, shop, or place orders'
                      : 'Setting up encrypted ElevenLabs channel'}
                  </p>

                  {/* Live Call Action Bar */}
                  <div className="flex items-center gap-3 mt-5">
                    {sessionMode !== 'text' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setMicMuted((m) => !m)}
                          disabled={!isConnected}
                          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium border transition-all cursor-pointer disabled:opacity-40 ${
                            micMuted
                              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                              : 'bg-white/5 border-white/15 text-neutral-200 hover:bg-white/10'
                          }`}
                          aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                        >
                          {micMuted ? <MicOff size={14} /> : <Mic size={14} />}
                          <span>{micMuted ? 'Unmute' : 'Mute'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSpeakerMuted((s) => !s)}
                          disabled={!isConnected}
                          className={`p-2 rounded-full border transition-all cursor-pointer disabled:opacity-40 ${
                            speakerMuted
                              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                              : 'bg-white/5 border-white/15 text-neutral-200 hover:bg-white/10'
                          }`}
                          aria-label={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                          title={speakerMuted ? 'Unmute agent audio' : 'Mute agent audio'}
                        >
                          {speakerMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                        </button>
                      </>
                    )}

                    <button
                      id="support-end-call"
                      type="button"
                      onClick={handleEndCall}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-semibold shadow-lg shadow-red-900/40 transition-all cursor-pointer"
                    >
                      <PhoneOff size={14} />
                      <span>{sessionMode === 'text' ? 'End Chat' : 'End Call'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Idle Pre-Call Card */}
              {!isConnected && !isConnecting && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#C9952A]">
                      <Sparkles size={13} />
                      <span>24/7 Voice Support Desk</span>
                    </div>
                    <p className="text-xs text-neutral-300 leading-relaxed">
                      Call our phone support line directly in Hindi or English, or start a live text chat for instant help with:
                    </p>
                    <ul className="space-y-1.5 text-xs text-neutral-300">
                      {SUPPORT_TOPICS.map((topic) => (
                        <li key={topic} className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C9952A]" />
                          <span>{topic}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {lastCallDuration > 0 && (
                    <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-xs text-neutral-300">
                      <span>Last call ended ({formatCallDuration(lastCallDuration)})</span>
                      {canSendFeedback && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-neutral-400 mr-1">Helpful?</span>
                          <button
                            type="button"
                            onClick={() => handleSendFeedback(true)}
                            className={`p-1 rounded hover:bg-white/10 cursor-pointer ${
                              feedbackSent === 'up' ? 'text-emerald-400' : 'text-neutral-400'
                            }`}
                            aria-label="Thumbs up"
                          >
                            <ThumbsUp size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendFeedback(false)}
                            className={`p-1 rounded hover:bg-white/10 cursor-pointer ${
                              feedbackSent === 'down' ? 'text-red-400' : 'text-neutral-400'
                            }`}
                            aria-label="Thumbs down"
                          >
                            <ThumbsDown size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <a
                      id="support-start-call"
                      href={SUPPORT_PHONE_TEL}
                      className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#C9952A] hover:bg-[#d8a43b] text-black font-semibold text-sm shadow-lg shadow-[#C9952A]/20 transition-all active:scale-[0.99] cursor-pointer"
                    >
                      <Phone size={16} />
                      <span>Call Support</span>
                    </a>

                    <button
                      id="support-start-chat"
                      type="button"
                      onClick={() => handleStartCall(undefined, 'text')}
                      className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-sm transition-all active:scale-[0.99] cursor-pointer"
                    >
                      <MessageSquare size={16} className="text-[#C9952A]" />
                      <span>Start Text Chat</span>
                    </button>
                  </div>

                  <div className="space-y-1.5 text-[11px] text-neutral-400 px-1 pt-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span>Phone helpline (Hindi & English):</span>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={SUPPORT_PHONE_TEL}
                          className="text-[#C9952A] hover:underline font-medium"
                        >
                          {SUPPORT_PHONE_DISPLAY}
                        </a>
                        <button
                          type="button"
                          onClick={handleCopyPhone}
                          className="p-1 rounded hover:bg-white/10 text-neutral-400 hover:text-white transition-colors cursor-pointer"
                          aria-label="Copy support phone number"
                          title="Copy number"
                        >
                          {copiedPhone ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>WhatsApp:</span>
                      <a
                        href={`https://wa.me/${SUPPORT_WHATSAPP_NUMBER}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-emerald-400 hover:underline font-medium"
                      >
                        {SUPPORT_WHATSAPP_DISPLAY}
                      </a>
                    </div>
                  </div>
                </div>
              )}

              {/* Error Banner */}
              {displayError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-red-900/30 border border-red-500/30 text-xs text-red-200">
                  <AlertCircle size={15} className="mt-0.5 text-red-400 flex-shrink-0" />
                  <span>{displayError}</span>
                </div>
              )}

              {/* Setup Prompt if ELEVENLABS_AGENT_ID is not yet configured */}
              {needsAgentSetup && !isConnected && (
                <div className="p-3.5 rounded-xl bg-[#C9952A]/10 border border-[#C9952A]/30 space-y-2.5 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-[#C9952A]">
                    <KeyRound size={14} />
                    <span>Connect Your ElevenLabs Agent</span>
                  </div>
                  <p className="text-neutral-300 leading-relaxed">
                    Add <code className="px-1 py-0.5 rounded bg-black/50 text-[#C9952A]">ELEVENLABS_AGENT_ID</code> to your <code className="px-1 py-0.5 rounded bg-black/50">.env</code> file, or paste an Agent ID below to test immediately:
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customAgentId}
                      onChange={(e) => setCustomAgentId(e.target.value)}
                      placeholder="agent_xxxxxxxxxxxxxxxxxxxx"
                      className="flex-1 bg-black/40 border border-white/15 focus:border-[#C9952A] rounded-lg px-3 py-1.5 text-xs text-white placeholder-neutral-500 outline-none"
                    />
                    <button
                      type="button"
                      disabled={!customAgentId.trim()}
                      onClick={() => handleStartCall(customAgentId)}
                      className="px-3 py-1.5 rounded-lg bg-[#C9952A] text-black font-semibold disabled:opacity-40 hover:bg-[#d8a43b] transition-colors cursor-pointer"
                    >
                      Call
                    </button>
                  </div>
                </div>
              )}

              {/* Live Transcript Feed */}
              {messages.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
                    <MessageSquare size={12} />
                    <span>Live Call Transcript</span>
                  </div>
                  <div className="max-h-44 overflow-y-auto custom-scrollbar space-y-2 pr-1">
                    {messages.map((msg) => (
                      msg.role === 'action' ? (
                        <div
                          key={msg.id}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] bg-emerald-500/10 border border-emerald-400/25 text-emerald-300 flex items-center gap-1.5"
                        >
                          <Sparkles size={11} className="flex-shrink-0" />
                          <span>{msg.text}</span>
                        </div>
                      ) : (
                        <div
                          key={msg.id}
                          className={`p-2.5 rounded-xl text-xs leading-relaxed ${
                            msg.role === 'agent'
                              ? 'bg-white/[0.05] border border-white/10 text-neutral-200 mr-4'
                              : 'bg-[#C9952A]/15 border border-[#C9952A]/30 text-amber-100 ml-4'
                          }`}
                        >
                          <span className="block text-[10px] uppercase tracking-wider font-semibold mb-0.5 text-[#C9952A]">
                            {msg.role === 'agent' ? 'Vanaj Support' : 'You'}
                          </span>
                          {msg.text}
                        </div>
                      )
                    ))}
                    <div ref={transcriptEndRef} />
                  </div>
                </div>
              )}

              {/* Optional Text Input During Active Call */}
              {isConnected && (
                <form onSubmit={handleSendNote} className="relative flex items-center">
                  <input
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Type a command, order detail, or question..."
                    className="w-full bg-white/5 border border-white/15 focus:border-[#C9952A] rounded-xl pl-3.5 pr-11 py-2 text-xs text-white placeholder-neutral-500 outline-none transition-all"
                  />
                  <button
                    type="submit"
                    disabled={!noteInput.trim()}
                    className="absolute right-1.5 p-1.5 rounded-lg bg-[#C9952A] text-black disabled:opacity-40 hover:bg-[#d8a43b] transition-colors cursor-pointer"
                    aria-label="Send message to support agent"
                  >
                    <Send size={13} />
                  </button>
                </form>
              )}
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Bottom-Left Support Call Launcher */}
      <div className="fixed bottom-6 left-6 sm:bottom-8 sm:left-8 z-[9998] flex items-center gap-3">
        <button
          id="customer-support-toggle"
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={`relative group flex items-center gap-2.5 px-4 py-3 rounded-full border shadow-2xl transition-all duration-300 active:scale-95 cursor-pointer ${
            isConnected
              ? 'bg-emerald-600 text-white border-emerald-300/60 shadow-[0_0_24px_rgba(16,185,129,0.55)]'
              : 'bg-[#0D0D0D]/95 text-[#C9952A] border-[#C9952A]/40 hover:border-[#C9952A] hover:shadow-[0_0_24px_rgba(201,149,42,0.35)]'
          }`}
          aria-label={isConnected ? 'Open active support call' : 'Call Vanaj Customer Support'}
          title="Call Customer Support"
        >
          {isConnected && (
            <span className="absolute inset-0 rounded-full border-2 border-emerald-400 animate-ping opacity-50 pointer-events-none" />
          )}
          {isConnected ? (
            <PhoneCall size={18} className="animate-pulse" />
          ) : (
            <Headphones size={18} className="transition-transform group-hover:scale-110" />
          )}
          <span className="text-xs font-semibold tracking-wide text-white hidden sm:inline">
            {isConnected ? `On Call · ${formatCallDuration(callSeconds)}` : 'Call Support'}
          </span>
        </button>
      </div>
    </>
  );
}

export default function CustomerSupportCall() {
  return (
    <ConversationProvider>
      <SupportCallInner />
    </ConversationProvider>
  );
}
