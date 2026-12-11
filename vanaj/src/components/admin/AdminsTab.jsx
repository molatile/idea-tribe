import { useState } from 'react';
import { UserPlus, Trash2, Shield, AlertCircle, AlertTriangle } from 'lucide-react';

/**
 * Admins management tab backed by /api/admin-users (service role on server).
 */
const AdminsTab = ({
  admins = [],
  currentUserId = '',
  missingServiceRoleKey = false,
  onCreateAdmin,
  onRemoveAdmin,
  isSubmitting = false,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    const ok = await onCreateAdmin({
      name: name.trim(),
      email: email.trim(),
      password,
    });
    if (ok) {
      setName('');
      setEmail('');
      setPassword('');
    }
  };

  return (
    <div className="space-y-6">
      {missingServiceRoleKey && (
        <div className="rounded-2xl bg-amber-950/50 border border-amber-500/40 p-4 text-xs sm:text-sm text-amber-200 flex items-start gap-3">
          <AlertCircle size={18} className="text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-100">
              Server key required to create or remove admins
            </p>
            <p className="mt-1 text-amber-200/80">
              Add <code className="bg-black/30 px-1.5 py-0.5 rounded">SUPABASE_SERVICE_ROLE_KEY</code> (without a <code className="bg-black/30 px-1.5 py-0.5 rounded">VITE_</code> prefix) to your <code className="bg-black/30 px-1.5 py-0.5 rounded">.env</code> file and Vercel project settings so the <code className="bg-black/30 px-1.5 py-0.5 rounded">/api/admin-users</code> serverless function can create Supabase Auth accounts.
            </p>
          </div>
        </div>
      )}

      {/* Add Admin Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/25 p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-base font-heading font-bold text-[#FDF0E0]">
          <UserPlus size={18} className="text-vanaj-ochre" />
          Add New Administrator
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label htmlFor="new-admin-name" className="block text-xs uppercase tracking-wider text-[#FDF0E0]/75 mb-1">
              Name *
            </label>
            <input
              id="new-admin-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rupam"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/35 text-sm focus:outline-none focus:border-vanaj-ochre"
            />
          </div>

          <div>
            <label htmlFor="new-admin-email" className="block text-xs uppercase tracking-wider text-[#FDF0E0]/75 mb-1">
              Email *
            </label>
            <input
              id="new-admin-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@vanaj.org"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/35 text-sm focus:outline-none focus:border-vanaj-ochre"
            />
          </div>

          <div>
            <label htmlFor="new-admin-password" className="block text-xs uppercase tracking-wider text-[#FDF0E0]/75 mb-1">
              Initial Password
            </label>
            <input
              id="new-admin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 chars (new users)"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/35 text-sm focus:outline-none focus:border-vanaj-ochre"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting || missingServiceRoleKey}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-vanaj-ochre hover:bg-[#b58320] text-[#1A0F08] text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <UserPlus size={16} />
          {isSubmitting ? 'Adding Admin...' : 'Add Admin'}
        </button>
      </form>

      {/* Admins List */}
      <div className="space-y-3">
        {admins.map((admin) => {
          const isSelf = admin.user_id === currentUserId;
          const isConfirming = confirmRemoveId === admin.user_id;

          return (
            <div
              key={admin.user_id}
              className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/25 p-4 sm:p-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-vanaj-ochre/15 border border-vanaj-ochre/35 flex items-center justify-center text-vanaj-ochre shrink-0">
                    <Shield size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#FDF0E0] text-sm">
                        {admin.name || 'Admin'}
                      </span>
                      {isSelf && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] bg-vanaj-ochre/20 text-vanaj-ochre border border-vanaj-ochre/35 font-semibold">
                          You
                        </span>
                      )}
                    </div>
                    {admin.email && (
                      <div className="text-xs text-[#FDF0E0]/75 break-all">{admin.email}</div>
                    )}
                    <div className="text-[11px] font-mono text-[#FDF0E0]/45 break-all">
                      {admin.user_id}
                    </div>
                  </div>
                </div>

                {!isSelf && !isConfirming && (
                  <button
                    type="button"
                    disabled={isSubmitting || missingServiceRoleKey}
                    onClick={() => setConfirmRemoveId(admin.user_id)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors self-start sm:self-center"
                  >
                    <Trash2 size={15} />
                    Remove
                  </button>
                )}
              </div>

              {isConfirming && (
                <div className="mt-4 pt-3 border-t border-red-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-red-950/35 rounded-xl p-3">
                  <div className="flex items-center gap-2 text-xs text-red-200">
                    <AlertTriangle size={16} className="text-red-400 shrink-0" />
                    <span>Remove admin privileges for {admin.name || admin.email || 'this user'}?</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={async () => {
                        await onRemoveAdmin(admin.user_id);
                        setConfirmRemoveId(null);
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors"
                    >
                      Confirm Remove
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => setConfirmRemoveId(null)}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-vanaj-ochre/30 bg-[#140B05] text-[#FDF0E0] text-xs font-semibold transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default AdminsTab;
