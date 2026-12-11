import { useState } from 'react';
import { Lock, Mail, Eye, EyeOff, ShieldAlert, LogOut, AlertCircle, ShieldCheck } from 'lucide-react';

/**
 * Admin login form and Access Denied screen using Supabase Auth.
 */
const AdminLogin = ({
  mode = 'login',
  userEmail = '',
  onSignIn,
  onSignOut,
  authError = '',
  isSubmitting = false,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    await onSignIn({ email: email.trim(), password });
  };

  if (mode === 'denied') {
    return (
      <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-3xl bg-[#24150B] border border-red-500/35 p-6 sm:p-8 shadow-2xl text-center">
          <div className="w-16 h-16 mx-auto mb-5 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400">
            <ShieldAlert size={32} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-[#FDF0E0] mb-2">
            Access denied
          </h1>
          <p className="text-sm text-[#FDF0E0]/75 leading-relaxed mb-4">
            Your account{userEmail ? ` (${userEmail})` : ''} is signed in, but it does not have administrator privileges in Vanaj.
          </p>
          <p className="text-xs text-[#FDF0E0]/55 mb-6">
            An existing administrator must add your user ID to the <code className="text-vanaj-ochre">admins</code> table before you can access this console.
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-vanaj-ochre hover:bg-[#b58320] text-[#1A0F08] font-semibold transition-colors"
          >
            <LogOut size={18} />
            Sign Out &amp; Switch Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-[#24150B] border border-vanaj-ochre/30 p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-vanaj-ochre/15 border border-vanaj-ochre/40 flex items-center justify-center text-vanaj-ochre shrink-0">
            <ShieldCheck size={24} />
          </div>
          <div>
            <p className="text-xs uppercase tracking-widest text-vanaj-ochre font-semibold">
              Vanaj Administration
            </p>
            <h1 className="text-2xl font-heading font-bold text-[#FDF0E0]">
              Admin Sign In
            </h1>
          </div>
        </div>

        {authError && (
          <div
            role="alert"
            className="mb-5 p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-sm flex items-start gap-2.5"
          >
            <AlertCircle size={18} className="shrink-0 mt-0.5 text-red-400" />
            <span>{authError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="admin-email" className="block text-xs font-semibold uppercase tracking-wider text-[#FDF0E0]/80 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-vanaj-ochre/75" />
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@vanaj.org"
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/35 text-sm focus:outline-none focus:border-vanaj-ochre focus:ring-2 focus:ring-vanaj-ochre/30"
              />
            </div>
          </div>

          <div>
            <label htmlFor="admin-password" className="block text-xs font-semibold uppercase tracking-wider text-[#FDF0E0]/80 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-vanaj-ochre/75" />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full min-h-[44px] pl-10 pr-12 py-2.5 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/35 text-sm focus:outline-none focus:border-vanaj-ochre focus:ring-2 focus:ring-vanaj-ochre/30"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#FDF0E0]/60 hover:text-vanaj-ochre transition-colors"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[44px] mt-2 px-5 py-3 rounded-xl bg-vanaj-ochre hover:bg-[#b58320] text-[#1A0F08] font-semibold text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isSubmitting ? 'Signing in...' : 'Sign In to Admin Console'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default AdminLogin;
