import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Mail,
  MapPin,
  Phone,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import { submitTourismBooking } from '../../services/tourismBookingService';

const BOOKING_TYPES = [
  { id: 'destination', label: 'Destination Visit' },
  { id: 'workshop', label: 'Artisan Workshop' },
  { id: 'custom_tour', label: 'Custom Cultural Tour' },
];

const DURATION_OPTIONS = [
  'Half Day (3-4 hrs)',
  'Full Day',
  '2 Days / 1 Night',
  '3+ Days Immersion',
];

function getDefaultDate() {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return d.toISOString().slice(0, 10);
}

function getMinDate() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Multi-step "Book a Tourism Experience" workflow.
 * Collects trip selection, preferred schedule, and traveler phone/email,
 * then sends the request to the backend so Admin Console receives it immediately.
 */
export const BookTourismWorkflow = ({
  tourismPlaces = [],
  workshops = [],
  initialSelection = null,
  variant = 'section', // 'section' | 'modal'
  onClose,
}) => {
  const [step, setStep] = useState(1);
  const [bookingType, setBookingType] = useState(initialSelection?.bookingType || 'destination');
  const [destinationId, setDestinationId] = useState(initialSelection?.destinationId || '');
  const [destinationName, setDestinationName] = useState(initialSelection?.destinationName || '');
  const [preferredDate, setPreferredDate] = useState(getDefaultDate);
  const [guests, setGuests] = useState(2);
  const [duration, setDuration] = useState(
    initialSelection?.bookingType === 'workshop' ? 'Half Day (3-4 hrs)' : 'Full Day'
  );

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [pickupLocation, setPickupLocation] = useState('');
  const [notes, setNotes] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState(null);

  const defaultPool = bookingType === 'workshop' ? workshops : tourismPlaces;
  const effectiveDestinationId =
    bookingType === 'custom_tour'
      ? destinationId
      : destinationId || (defaultPool[0] ? String(defaultPool[0].id || '') : '');
  const effectiveDestinationName =
    bookingType === 'custom_tour'
      ? destinationName
      : destinationName || (defaultPool[0] ? defaultPool[0].name || '' : '');

  const handleTypeChange = (nextType) => {
    setBookingType(nextType);
    setErrorMsg('');
    if (nextType === 'destination') {
      const first = tourismPlaces[0];
      setDestinationId(first ? String(first.id || '') : '');
      setDestinationName(first ? first.name : '');
      setDuration('Full Day');
    } else if (nextType === 'workshop') {
      const first = workshops[0];
      setDestinationId(first ? String(first.id || '') : '');
      setDestinationName(first ? first.name : '');
      setDuration('Half Day (3-4 hrs)');
    } else {
      setDestinationId('custom');
      setDestinationName('');
      setDuration('2 Days / 1 Night');
    }
  };

  const handleSelectOption = (e) => {
    const selectedId = e.target.value;
    const pool = bookingType === 'workshop' ? workshops : tourismPlaces;
    const match = pool.find((item) => String(item.id) === String(selectedId));
    setDestinationId(selectedId);
    setDestinationName(match ? match.name : '');
  };

  const validateStep1 = () => {
    if (!effectiveDestinationName.trim()) {
      setErrorMsg('Please choose or enter a destination, workshop, or tour name.');
      return false;
    }
    if (!preferredDate) {
      setErrorMsg('Please select your preferred visit date.');
      return false;
    }
    if (!guests || Number(guests) < 1) {
      setErrorMsg('Please enter at least 1 traveler.');
      return false;
    }
    setErrorMsg('');
    return true;
  };

  const validateStep2 = () => {
    if (!customerName.trim()) {
      setErrorMsg('Please enter your full name.');
      return false;
    }
    const digits = customerPhone.replace(/[^\d]/g, '');
    if (digits.length < 7) {
      setErrorMsg('Please enter a valid phone or WhatsApp number so our team can contact you.');
      return false;
    }
    if (customerEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      setErrorMsg('Please enter a valid email address (or leave it blank).');
      return false;
    }
    setErrorMsg('');
    return true;
  };

  const handleNext = () => {
    if (step === 1 && validateStep1()) {
      setStep(2);
    } else if (step === 2 && validateStep2()) {
      setStep(3);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateStep1() || !validateStep2()) return;

    setIsSubmitting(true);
    setErrorMsg('');
    try {
      const res = await submitTourismBooking({
        bookingType,
        destinationId: effectiveDestinationId,
        destinationName: effectiveDestinationName.trim(),
        preferredDate,
        guests: Number(guests) || 1,
        duration,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        pickupLocation: pickupLocation.trim(),
        notes: notes.trim(),
      });
      setSubmittedResult(res);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not submit your booking request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetWorkflow = () => {
    setSubmittedResult(null);
    setStep(1);
    setErrorMsg('');
    setNotes('');
  };

  if (submittedResult) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-white rounded-3xl border border-vanaj-dark/10 shadow-xl p-8 md:p-10 text-center space-y-6"
      >
        <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-emerald-100 text-vanaj-green mx-auto">
          <CheckCircle2 className="w-10 h-10" />
        </div>

        <div className="space-y-2">
          <span className="inline-block px-3.5 py-1 rounded-full bg-vanaj-ochre/15 text-vanaj-dark font-mono text-xs font-bold tracking-wider">
            Ref: {submittedResult.bookingId}
          </span>
          <h3 className="text-2xl md:text-3xl font-heading text-vanaj-dark">
            Booking Request Received!
          </h3>
          <p className="text-vanaj-dark/80 max-w-lg mx-auto leading-relaxed">
            Johar <span className="font-semibold text-vanaj-dark">{customerName}</span>! We have received your request for{' '}
            <span className="font-semibold text-vanaj-green">{effectiveDestinationName}</span>. Our Vanaj tourism coordinator will contact you soon on{' '}
            <span className="font-semibold text-vanaj-dark">{customerPhone}</span> to confirm availability and next steps.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left bg-vanaj-cream/70 rounded-2xl p-4 border border-vanaj-dark/10 text-sm">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-vanaj-dark/55 font-semibold">Date</div>
            <div className="font-semibold text-vanaj-dark mt-0.5">{preferredDate}</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-vanaj-dark/55 font-semibold">Travelers</div>
            <div className="font-semibold text-vanaj-dark mt-0.5">{guests} {Number(guests) === 1 ? 'Guest' : 'Guests'} ({duration})</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-vanaj-dark/55 font-semibold">Callback Number</div>
            <div className="font-semibold text-vanaj-dark mt-0.5">{customerPhone}</div>
          </div>
        </div>

        <p className="text-xs text-vanaj-dark/55">
          Your request is live in the Vanaj Admin Console.
          {submittedResult.emailResult?.simulated
            ? ' Automated email alerts are in initial setup mode until EmailJS tourism templates are connected.'
            : ''}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={resetWorkflow}
            className="px-6 py-3 rounded-xl bg-vanaj-green hover:bg-vanaj-dark text-white font-semibold text-sm transition-colors"
          >
            Book Another Experience
          </button>
          {variant === 'modal' && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-3 rounded-xl border border-vanaj-dark/20 text-vanaj-dark hover:bg-vanaj-cream font-semibold text-sm transition-colors"
            >
              Done
            </button>
          )}
        </div>
      </motion.div>
    );
  }

  const stepLabels = ['Choose Experience', 'Contact Details', 'Review & Request'];
  const currentPool = bookingType === 'workshop' ? workshops : tourismPlaces;

  return (
    <div className="bg-white rounded-3xl border border-vanaj-dark/10 shadow-xl p-6 sm:p-8 relative">
      {/* Stepper Header */}
      <div className="flex items-center justify-between gap-2 mb-7 pb-5 border-b border-vanaj-dark/10">
        {stepLabels.map((label, idx) => {
          const num = idx + 1;
          const isDone = step > num;
          const isCurrent = step === num;
          return (
            <div key={label} className="flex items-center flex-1 last:flex-none">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                    isDone
                      ? 'bg-vanaj-green text-white'
                      : isCurrent
                      ? 'bg-vanaj-ochre text-vanaj-dark shadow-sm'
                      : 'bg-vanaj-cream text-vanaj-dark/50 border border-vanaj-dark/15'
                  }`}
                >
                  {isDone ? <Check className="w-4 h-4" /> : num}
                </div>
                <span
                  className={`text-xs sm:text-sm font-semibold hidden sm:inline ${
                    isCurrent ? 'text-vanaj-dark' : isDone ? 'text-vanaj-green' : 'text-vanaj-dark/45'
                  }`}
                >
                  {label}
                </span>
              </div>
              {num < stepLabels.length && (
                <div
                  className={`flex-1 h-0.5 mx-2 sm:mx-3 rounded-full ${
                    step > num ? 'bg-vanaj-green' : 'bg-vanaj-dark/10'
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mb-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 flex items-center gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {step === 1 && (
          <motion.div
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            className="space-y-5"
          >
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-vanaj-dark/70 mb-2">
                1. What would you like to book?
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {BOOKING_TYPES.map((t) => {
                  const active = bookingType === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleTypeChange(t.id)}
                      className={`py-2.5 px-3 rounded-xl text-sm font-semibold border transition-all text-center ${
                        active
                          ? 'bg-vanaj-dark text-white border-vanaj-dark shadow-sm'
                          : 'bg-vanaj-cream/50 text-vanaj-dark border-vanaj-dark/15 hover:border-vanaj-dark/35'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="tourism-dest-input"
                className="block text-xs font-bold uppercase tracking-wider text-vanaj-dark/70 mb-2"
              >
                {bookingType === 'workshop'
                  ? 'Select Artisan Workshop *'
                  : bookingType === 'custom_tour'
                  ? 'Custom Places / Circuit Idea *'
                  : 'Select Destination *'}
              </label>
              {bookingType === 'custom_tour' ? (
                <input
                  id="tourism-dest-input"
                  type="text"
                  value={destinationName}
                  onChange={(e) => setDestinationName(e.target.value)}
                  placeholder="e.g. Netarhat Sunrise + Betla Safari + Tribal Village Trail"
                  className="w-full px-4 py-3 rounded-xl bg-vanaj-cream/40 border border-vanaj-dark/15 text-vanaj-dark focus:outline-none focus:border-vanaj-green"
                />
              ) : (
                <select
                  id="tourism-dest-input"
                  value={effectiveDestinationId}
                  onChange={handleSelectOption}
                  className="w-full px-4 py-3 rounded-xl bg-vanaj-cream/40 border border-vanaj-dark/15 text-vanaj-dark focus:outline-none focus:border-vanaj-green"
                >
                  {currentPool.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.district ? ` — ${item.district}` : item.artisan?.name ? ` — by ${item.artisan.name}` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="tourism-date-input"
                  className="block text-xs font-bold uppercase tracking-wider text-vanaj-dark/70 mb-2"
                >
                  Preferred Date *
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-vanaj-ochre absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="tourism-date-input"
                    type="date"
                    min={getMinDate()}
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="w-full pl-10 pr-3 py-3 rounded-xl bg-vanaj-cream/40 border border-vanaj-dark/15 text-vanaj-dark focus:outline-none focus:border-vanaj-green"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="tourism-guests-input"
                  className="block text-xs font-bold uppercase tracking-wider text-vanaj-dark/70 mb-2"
                >
                  Travelers *
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-vanaj-ochre absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="tourism-guests-input"
                    type="number"
                    min="1"
                    max="100"
                    value={guests}
                    onChange={(e) => setGuests(e.target.value)}
                    className="w-full pl-10 pr-3 py-3 rounded-xl bg-vanaj-cream/40 border border-vanaj-dark/15 text-vanaj-dark focus:outline-none focus:border-vanaj-green"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="tourism-duration-input"
                  className="block text-xs font-bold uppercase tracking-wider text-vanaj-dark/70 mb-2"
                >
                  Duration
                </label>
                <div className="relative">
                  <Clock className="w-4 h-4 text-vanaj-ochre absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    id="tourism-duration-input"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full pl-10 pr-3 py-3 rounded-xl bg-vanaj-cream/40 border border-vanaj-dark/15 text-vanaj-dark focus:outline-none focus:border-vanaj-green"
                  >
                    {DURATION_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleNext}
              className="w-full py-3.5 px-6 rounded-xl bg-vanaj-green hover:bg-vanaj-dark text-white font-semibold transition-colors flex items-center justify-center gap-2"
            >
              Continue to Contact Details <ChevronRight className="w-4 h-4" />
            </button>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="tourism-name-input"
                  className="block text-xs font-bold uppercase tracking-wider text-vanaj-dark/70 mb-2"
                >
                  Full Name *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-vanaj-ochre absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="tourism-name-input"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Aarav Kumar"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-vanaj-cream/40 border border-vanaj-dark/15 text-vanaj-dark focus:outline-none focus:border-vanaj-green"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="tourism-phone-input"
                  className="block text-xs font-bold uppercase tracking-wider text-vanaj-dark/70 mb-2"
                >
                  Phone / WhatsApp Number *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-vanaj-ochre absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="tourism-phone-input"
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-vanaj-cream/40 border border-vanaj-dark/15 text-vanaj-dark focus:outline-none focus:border-vanaj-green"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="tourism-email-input"
                  className="block text-xs font-bold uppercase tracking-wider text-vanaj-dark/70 mb-2"
                >
                  Email Address (Optional)
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-vanaj-ochre absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="tourism-email-input"
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-vanaj-cream/40 border border-vanaj-dark/15 text-vanaj-dark focus:outline-none focus:border-vanaj-green"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="tourism-pickup-input"
                  className="block text-xs font-bold uppercase tracking-wider text-vanaj-dark/70 mb-2"
                >
                  Pickup City / Starting Point
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-vanaj-ochre absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="tourism-pickup-input"
                    type="text"
                    value={pickupLocation}
                    onChange={(e) => setPickupLocation(e.target.value)}
                    placeholder="e.g. Ranchi Station / Airport"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-vanaj-cream/40 border border-vanaj-dark/15 text-vanaj-dark focus:outline-none focus:border-vanaj-green"
                  />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="tourism-notes-input"
                className="block text-xs font-bold uppercase tracking-wider text-vanaj-dark/70 mb-2"
              >
                Special Preferences or Questions
              </label>
              <textarea
                id="tourism-notes-input"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Preferred guide language, elder-friendly transport, homestay request, etc."
                className="w-full px-4 py-3 rounded-xl bg-vanaj-cream/40 border border-vanaj-dark/15 text-vanaj-dark focus:outline-none focus:border-vanaj-green"
              />
            </div>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setStep(1);
                }}
                className="w-1/3 py-3.5 rounded-xl border border-vanaj-dark/20 text-vanaj-dark hover:bg-vanaj-cream font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" /> Back
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="w-2/3 py-3.5 rounded-xl bg-vanaj-green hover:bg-vanaj-dark text-white font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                Review Request <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}

        {step === 3 && (
          <motion.div
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            className="space-y-5"
          >
            <div className="rounded-2xl bg-vanaj-cream/70 border border-vanaj-dark/10 p-5 space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-vanaj-dark/10 pb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-vanaj-dark/60">
                  Booking Summary
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-vanaj-ochre/20 text-vanaj-dark text-xs font-semibold capitalize">
                  {bookingType.replace('_', ' ')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="text-xs text-vanaj-dark/55 block">Experience</span>
                  <span className="font-semibold text-vanaj-dark">{effectiveDestinationName}</span>
                </div>
                <div>
                  <span className="text-xs text-vanaj-dark/55 block">Preferred Date & Duration</span>
                  <span className="font-semibold text-vanaj-dark">
                    {preferredDate} • {duration}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-vanaj-dark/55 block">Travelers</span>
                  <span className="font-semibold text-vanaj-dark">
                    {guests} {Number(guests) === 1 ? 'Guest' : 'Guests'}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-vanaj-dark/55 block">Contact Person</span>
                  <span className="font-semibold text-vanaj-dark">{customerName}</span>
                </div>
                <div>
                  <span className="text-xs text-vanaj-dark/55 block">Phone / WhatsApp</span>
                  <span className="font-semibold text-vanaj-green">{customerPhone}</span>
                </div>
                <div>
                  <span className="text-xs text-vanaj-dark/55 block">Email / Pickup</span>
                  <span className="font-medium text-vanaj-dark">
                    {customerEmail || 'No email'}
                    {pickupLocation ? ` • ${pickupLocation}` : ''}
                  </span>
                </div>
              </div>

              {notes && (
                <div className="pt-2 border-t border-vanaj-dark/10">
                  <span className="text-xs text-vanaj-dark/55 block">Special Requests</span>
                  <span className="text-vanaj-dark/85">{notes}</span>
                </div>
              )}
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs sm:text-sm text-emerald-900 flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-vanaj-green shrink-0 mt-0.5" />
              <span>
                <strong>We will contact you soon:</strong> No online payment is needed right now. Our team will reach out on{' '}
                <strong>{customerPhone}</strong> to confirm local guide availability, route details, and pricing.
              </span>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setErrorMsg('');
                  setStep(2);
                }}
                className="w-1/3 py-3.5 rounded-xl border border-vanaj-dark/20 text-vanaj-dark hover:bg-vanaj-cream font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <ChevronLeft className="w-4 h-4" /> Back
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-2/3 py-3.5 rounded-xl bg-vanaj-ochre hover:bg-[#d6a540] text-vanaj-dark font-bold shadow-md flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {isSubmitting ? 'Submitting Request...' : 'Submit Booking Request'}
                <Check className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </form>
    </div>
  );
};

export const BookTourismModal = ({
  isOpen,
  onClose,
  tourismPlaces = [],
  workshops = [],
  initialSelection = null,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Book a Tourism Experience"
    >
      <div className="relative w-full max-w-2xl my-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close booking modal"
          className="absolute -top-3 -right-3 z-10 w-10 h-10 rounded-full bg-vanaj-dark text-white hover:bg-vanaj-ochre hover:text-vanaj-dark flex items-center justify-center shadow-lg transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-3 flex items-center gap-2 text-vanaj-cream px-1">
          <Compass className="w-5 h-5 text-vanaj-ochre" />
          <h2 className="text-xl font-heading font-bold">
            Book Your Jharkhand Experience
          </h2>
        </div>

        <BookTourismWorkflow
          key={`${initialSelection?.bookingType || 'default'}-${initialSelection?.destinationId || 'none'}`}
          tourismPlaces={tourismPlaces}
          workshops={workshops}
          initialSelection={initialSelection}
          variant="modal"
          onClose={onClose}
        />
      </div>
    </div>
  );
};

export default BookTourismWorkflow;
