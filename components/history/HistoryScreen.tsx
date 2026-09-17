"use client";

import { useState } from "react";

import { useSessionState } from "@/lib/session-context";
import { formatMemorySignal } from "@/lib/format-progress";
import { formatRelativeDate } from "@/lib/format-relative-date";

const linkClass =
  "inline-flex min-h-[44px] items-center rounded-sm text-sm text-muted underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function HistoryScreen() {
  const { state, getHistorySnapshot, clearSessionHistory, clearAllLocalData, goToSetup } =
    useSessionState();
  const [confirmingClearAll, setConfirmingClearAll] = useState(false);
  // Captured once, on mount -- relative dates ("2 days ago") don't need
  // per-render freshness, and this keeps Date.now() out of the render body.
  const [now] = useState(() => Date.now());

  const snapshot = getHistorySnapshot();

  const handleClearAll = () => {
    clearAllLocalData();
    // clearAllLocalData() already returns the app to Setup via the
    // reducer's ALL_DATA_CLEARED case, so there's nothing left to do
    // here beyond closing the confirm state.
    setConfirmingClearAll(false);
  };

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-10 px-6 py-16 sm:py-24">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-medium leading-snug sm:text-4xl">History</h1>
        <p className="text-sm text-muted">{formatMemorySignal(state.progress)}</p>
        {snapshot.mostPracticedDomain && (
          <p className="text-sm text-muted">Most practiced · {snapshot.mostPracticedDomain}</p>
        )}
      </header>

      <section className="flex flex-col gap-6">
        <h2 className="text-xs uppercase tracking-wide text-muted">Recently explored</h2>

        {snapshot.recentSessions.length === 0 ? (
          <p className="text-sm text-muted">
            No sessions yet. Your completed practice will appear here.
          </p>
        ) : (
          <ul className="flex flex-col gap-6 border-t border-border pt-6">
            {snapshot.recentSessions.map((session, index) => (
              <li key={session.id} className="flex gap-4">
                <span className="text-sm text-muted tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="flex flex-col gap-1.5">
                  {session.title && (
                    <p className="text-lg leading-snug text-foreground">{session.title}</p>
                  )}
                  <p className="text-xs uppercase tracking-wide text-muted">
                    {session.mode} · {session.difficulty} ·{" "}
                    {formatRelativeDate(now, session.completedAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4 border-t border-border pt-8">
        <h2 className="text-xs uppercase tracking-wide text-muted">Not yet explored</h2>

        {snapshot.unexploredDomains.length === 0 ? (
          <p className="text-sm text-muted">You&rsquo;ve explored every domain.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {snapshot.unexploredDomains.map((domain) => (
              <li key={domain} className="text-base leading-snug text-foreground/80">
                {domain}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4 border-t border-border pt-8">
        <p className="text-sm text-muted">Stored only on this device. Nothing is sent anywhere.</p>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
          <button type="button" onClick={clearSessionHistory} className={linkClass}>
            Clear session history
          </button>

          {!confirmingClearAll && (
            <button
              type="button"
              onClick={() => setConfirmingClearAll(true)}
              className={linkClass}
            >
              Clear all local data
            </button>
          )}
        </div>

        {confirmingClearAll && (
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <p className="text-sm text-muted">Are you sure? This cannot be undone.</p>
            <div className="flex gap-6">
              <button
                type="button"
                onClick={() => setConfirmingClearAll(false)}
                className={linkClass}
              >
                Cancel
              </button>
              <button type="button" onClick={handleClearAll} className={linkClass}>
                Clear everything
              </button>
            </div>
          </div>
        )}
      </section>

      <button type="button" onClick={goToSetup} className={linkClass}>
        Back to Setup
      </button>
    </div>
  );
}
