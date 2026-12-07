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
  KeyRound
} from 'lucide-react';
import { getCartSummary, stopCurrentAudio } from '../../services/voiceNavigationService';

const SUPPORT_TOPICS = [
  'Marketplace orders & artisan shipping',
  'Tribal crafts, sizes & materials',
  'Jharkhand tourism & workshop bookings',
  'Language tools & cultural inquiries'
];

const AGENT_ID_STORAGE_KEY = 'vanaj_elevenlabs_agent_id';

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

  const transcriptEndRef = useRef(null);
  const callSecondsRef = useRef(0);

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
  }, []);

  const handleError = useCallback((message) => {
    setIsRequestingSession(false);
    setErrorMsg(typeof message === 'string' ? message : 'Support call encountered an error.');
  }, []);

  const conversation = useConversation({
    micMuted,
    volume: speakerMuted ? 0 : 0.9,
    onConnect: handleConnect,
    onDisconnect: handleDisconnect,
    onMessage: handleMessage,
    onError: handleError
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

  // Send subtle page & cart context right after connection stabilizes
  useEffect(() => {
    if (!isConnected) return;
    try {
      const cart = getCartSummary(false);
      sendContextualUpdate(
        `User is currently viewing "${location.pathname}" on Vanaj (Jharkhand Tribal Heritage & Marketplace). Cart status: ${cart.text}`
      );
    } catch {
      // Contextual updates are optional depending on agent configuration
    }
  }, [isConnected, location.pathname, sendContextualUpdate]);

  // Auto-scroll transcript to latest message
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleStartCall = async (overrideAgentId) => {
    if (isConnecting || isConnected) return;

    setErrorMsg('');
    setNeedsAgentSetup(false);
    setMessages([]);
    setFeedbackSent(null);
    setMicMuted(false);
    stopCurrentAudio();
    setIsRequestingSession(true);

    // Verify browser mic access before acquiring a short-lived session token
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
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
          connectionType: 'webrtc',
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

      const clientTools = {
        get_cart_summary: async () => {
          return getCartSummary(false).text;
        },
        navigate_to_page: async ({ path }) => {
          if (typeof path === 'string' && path.startsWith('/')) {
            navigate(path);
            return `Navigated customer to ${path}`;
          }
          return 'Invalid page path';
        }
      };

      if (data.conversationToken) {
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
                      <span>ElevenLabs Voice Desk</span>
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Minimize Customer Support"
                title={isConnected ? 'Minimize (call stays active)' : 'Close Support'}
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
              {/* Active Call Visualizer & Controls */}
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
                      : isSpeaking
                      ? 'Support Agent Speaking'
                      : micMuted
                      ? 'Microphone Muted'
                      : 'Listening to You...'}
                  </p>
                  <p className="text-xs text-neutral-400 mt-1 text-center">
                    {isConnected
                      ? 'Speak naturally — ask about orders, crafts, or Jharkhand heritage'
                      : 'Setting up encrypted voice channel'}
                  </p>

                  {/* Live Call Action Bar */}
                  <div className="flex items-center gap-3 mt-5">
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

                    <button
                      id="support-end-call"
                      type="button"
                      onClick={handleEndCall}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-semibold shadow-lg shadow-red-900/40 transition-all cursor-pointer"
                    >
                      <PhoneOff size={14} />
                      <span>End Call</span>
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
                      Start a live voice call with our AI customer care specialist for instant help with:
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

                  <button
                    id="support-start-call"
                    type="button"
                    onClick={() => handleStartCall()}
                    className="w-full flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl bg-[#C9952A] hover:bg-[#d8a43b] text-black font-semibold text-sm shadow-lg shadow-[#C9952A]/20 transition-all active:scale-[0.99] cursor-pointer"
                  >
                    <Phone size={17} />
                    <span>{lastCallDuration > 0 ? 'Call Support Again' : 'Start Support Call'}</span>
                  </button>

                  <div className="flex items-center justify-between text-[11px] text-neutral-400 px-1 pt-0.5">
                    <span>Direct helpline / WhatsApp:</span>
                    <a
                      href="tel:+919341931941"
                      className="text-[#C9952A] hover:underline font-medium"
                    >
                      +91 9341931941
                    </a>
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
                    placeholder="Type an order ID, email, or note..."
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
