import React from "react";
import { cn } from "@/lib/utils";

/**
 * The page surface, after BitChord: Apple Music's flat dark canvas (#1f1f1f)
 * with only the faintest top light so the large title and composer read cleanly.
 */
export const LampContainer = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => {
  return (
    <div
      className={cn(
        "relative flex w-full flex-col overflow-hidden bg-page z-0",
        className,
      )}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[360px]"
        style={{
          background:
            "radial-gradient(60% 100% at 50% 0%, rgba(255,255,255,0.045) 0%, rgba(255,255,255,0.012) 42%, rgba(255,255,255,0) 74%)",
        }}
      />
      <div className="relative z-10 flex w-full flex-1 flex-col">
        {children}
      </div>
    </div>
  );
};
