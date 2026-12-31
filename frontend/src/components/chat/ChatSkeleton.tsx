import { Loader2 } from 'lucide-react';
import { Shimmer } from '@/components/ui/shimmer';
import { cn } from '@/lib/utils';

/**
 * Loading state for a stored conversation: the panel switches immediately on
 * click, then the transcript and composer are covered by a shimmer skeleton
 * until the session finishes hydrating.
 */
export function ChatSkeleton() {
  return (
    <div
      className="flex flex-1 flex-col overflow-hidden"
      role="status"
      aria-live="polite"
      aria-label="Loading conversation"
    >
      <div className="chat-scroll flex-1 overflow-y-auto px-4 pb-5 pt-1">
        <div className="mb-5 flex items-center gap-2 text-white/60">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-key" />
          <span className="type-callout font-medium">Loading conversation…</span>
        </div>

        <div className="space-y-5">
          {/* User bubble */}
          <div className="flex justify-end">
            <Shimmer className="h-[44px] w-[62%] rounded-[18px] rounded-br-[6px]" />
          </div>

          {/* Assistant text */}
          <div className="space-y-2.5">
            <Shimmer className="h-3 w-[92%]" />
            <Shimmer className="h-3 w-[78%]" />
            <Shimmer className="h-3 w-[46%]" />
          </div>

          {/* Workflow card */}
          <div className="rounded-[14px] bg-white/[0.05] p-3.5 ring-1 ring-white/10">
            <div className="flex items-center gap-2.5">
              <Shimmer className="h-5 w-5 rounded-full" />
              <Shimmer className="h-3 w-32" />
              <Shimmer className="ml-auto h-3 w-8" />
            </div>
            <div className="mt-3 space-y-2.5 border-t border-white/10 pt-3">
              {[58, 42, 50].map((width, i) => (
                <div key={i} className="flex items-center gap-2.5">
                  <Shimmer className="h-[18px] w-[18px] rounded-full" />
                  <Shimmer className={cn('h-2.5', i === 0 ? 'w-[58%]' : i === 1 ? 'w-[42%]' : 'w-[50%]')} />
                </div>
              ))}
            </div>
          </div>

          {/* Second turn */}
          <div className="flex justify-end">
            <Shimmer className="h-[36px] w-[48%] rounded-[18px] rounded-br-[6px]" />
          </div>
          <div className="space-y-2.5">
            <Shimmer className="h-3 w-[84%]" />
            <Shimmer className="h-3 w-[60%]" />
          </div>
        </div>
      </div>

      {/* Composer skeleton */}
      <div className="border-t border-white/10 p-3">
        <div className="rounded-[22px] border border-white/[0.12] bg-page p-3">
          <div className="mx-auto mb-3 h-1 w-8 rounded-full bg-white/[0.12]" />
          <Shimmer className="h-4 w-[55%]" />
          <div className="mt-4 flex items-center justify-between gap-2">
            <Shimmer className="h-8 w-8 rounded-full" />
            <div className="flex items-center gap-2">
              <Shimmer className="h-8 w-28 rounded-full" />
              <Shimmer className="h-8 w-16 rounded-full" />
              <Shimmer className="h-8 w-8 rounded-full" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
