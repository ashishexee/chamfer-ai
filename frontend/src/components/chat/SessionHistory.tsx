import type { SessionListItem } from '@/types';

interface SessionHistoryProps {
  sessions: SessionListItem[];
  activeSessionId: string | null;
  onSelect: (sessionId: string) => void;
  compact?: boolean;
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

export function SessionHistory({ sessions, activeSessionId, onSelect, compact }: SessionHistoryProps) {
  if (sessions.length === 0) return null;

  return (
    <div className="space-y-1">
      {!compact && (
        <div className="px-3 pb-1.5 pt-2 text-[11px] font-medium uppercase tracking-[0.08em] text-white/60">
          Chat History
        </div>
      )}
      <ul className="flex list-none flex-col gap-0.5 px-1.5">
        {sessions.slice(0, compact ? 5 : 20).map(s => (
          <li key={s.id}>
            <button
              onClick={() => onSelect(s.id)}
              className={`block w-full truncate rounded-xl px-2.5 py-2 text-left transition-colors duration-150 ease-out ${
                activeSessionId === s.id
                  ? 'bg-white/[0.14] text-white font-medium'
                  : 'text-white/60 hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <div className="truncate text-ellipsis text-[13px] leading-[18px]">{s.title}</div>
              <div className={`mt-0.5 text-[11px] leading-[14px] ${
                activeSessionId === s.id ? 'text-white/60' : 'text-white/40'
              }`}>{timeAgo(s.updated_at || s.created_at)}</div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
