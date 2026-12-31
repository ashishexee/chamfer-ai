import { cn } from '@/lib/utils';

/** BitChord-style skeleton shimmer: a quiet fill with a soft sweep across it. */
export function Shimmer({ className }: { className?: string }) {
  return (
    <div
      className={cn('relative overflow-hidden rounded-full bg-white/[0.06]', className)}
      aria-hidden="true"
    >
      <div className="absolute inset-y-0 left-0 w-full animate-shimmer bg-gradient-to-r from-transparent via-white/[0.10] to-transparent" />
    </div>
  );
}
