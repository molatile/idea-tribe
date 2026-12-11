import { useMemo, useState } from 'react';
import { Search, Eye, EyeOff, Trash2, Star, AlertTriangle } from 'lucide-react';

function formatCommentDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * Comments moderation tab: newest first, search, Hide/Show toggle,
 * and Delete with in-page confirmation (no window.confirm).
 */
const CommentsTab = ({
  comments = [],
  onToggleHidden,
  onDeleteComment,
  busyCommentIds = {},
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const filteredComments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...comments]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .filter((c) => {
        if (!q) return true;
        return [c.name, c.location, c.topic, c.vertical, c.review].some((f) =>
          String(f || '').toLowerCase().includes(q)
        );
      });
  }, [comments, searchQuery]);

  return (
    <div className="space-y-5">
      <div className="relative">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-vanaj-ochre/70" />
        <input
          type="search"
          aria-label="Search comments"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search comments by author, location, vertical, or text..."
          className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#140B05] border border-vanaj-ochre/25 text-[#FDF0E0] placeholder-[#FDF0E0]/40 text-sm focus:outline-none focus:border-vanaj-ochre"
        />
      </div>

      {filteredComments.length === 0 ? (
        <div className="rounded-2xl bg-[#24150B] border border-vanaj-ochre/20 p-8 text-center text-[#FDF0E0]/70 text-sm">
          {comments.length === 0 ? 'No comments found.' : 'No comments match your search.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredComments.map((comment) => {
            const isBusy = Boolean(busyCommentIds[comment.id]);
            const isConfirming = confirmDeleteId === comment.id;
            const isHidden = Boolean(comment.is_hidden);

            return (
              <div
                key={comment.id}
                data-testid={`comment-card-${comment.id}`}
                className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
                  isHidden
                    ? 'bg-[#1B1009] border-amber-500/30 opacity-85'
                    : 'bg-[#24150B] border-vanaj-ochre/25'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#FDF0E0] text-sm">
                        {comment.name}
                      </span>
                      {comment.location && (
                        <span className="text-xs text-[#FDF0E0]/60">
                          • {comment.location}
                        </span>
                      )}
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] uppercase tracking-wider font-semibold bg-vanaj-ochre/15 text-vanaj-ochre border border-vanaj-ochre/30">
                        {comment.vertical || 'general'}
                      </span>
                      {isHidden && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] uppercase tracking-wider font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/35">
                          Hidden
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-xs text-[#FDF0E0]/65">
                      <span className="inline-flex items-center gap-1 text-vanaj-ochre">
                        <Star size={13} className="fill-vanaj-ochre" />
                        {comment.rating || 5}/5
                      </span>
                      {comment.topic && <span>Topic: {comment.topic}</span>}
                      <span>{formatCommentDate(comment.created_at)}</span>
                    </div>

                    <p className="text-sm text-[#FDF0E0]/90 leading-relaxed break-words">
                      {comment.review}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onToggleHidden(comment.id, !isHidden)}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-vanaj-ochre/30 bg-[#140B05] hover:bg-vanaj-ochre/15 text-[#FDF0E0] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                    >
                      {isHidden ? <Eye size={15} /> : <EyeOff size={15} />}
                      {isHidden ? 'Show' : 'Hide'}
                    </button>

                    {!isConfirming && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(comment.id)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                      >
                        <Trash2 size={15} />
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {isConfirming && (
                  <div className="mt-4 pt-3 border-t border-red-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-red-950/35 rounded-xl p-3">
                    <div className="flex items-center gap-2 text-xs text-red-200">
                      <AlertTriangle size={16} className="text-red-400 shrink-0" />
                      <span>Permanently delete this comment? This cannot be undone.</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          await onDeleteComment(comment.id);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-vanaj-ochre/30 bg-[#140B05] hover:bg-white/5 text-[#FDF0E0] text-xs font-semibold transition-colors"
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
      )}
    </div>
  );
};

export default CommentsTab;
