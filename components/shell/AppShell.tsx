"use client";

import { SessionStateProvider, useSessionState } from "@/lib/session-context";
import { MuteToggle } from "@/components/timer/MuteToggle";
import { SetupScreen } from "@/components/setup/SetupScreen";
import { TopicScreen } from "@/components/topic/TopicScreen";
import { PreparingScreen } from "@/components/timer/PreparingScreen";
import { SpeakingScreen } from "@/components/timer/SpeakingScreen";
import { HistoryScreen } from "@/components/history/HistoryScreen";

function ActiveScreen() {
  const { state } = useSessionState();

  switch (state.screen) {
    case "setup":
      return <SetupScreen />;
    case "topic":
      return <TopicScreen />;
    case "preparing":
      return <PreparingScreen />;
    case "speaking":
      return <SpeakingScreen />;
    case "history":
      return <HistoryScreen />;
    default:
      return null;
  }
}

function Shell() {
  const { state } = useSessionState();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex justify-end border-b border-border px-6 py-4">
        <MuteToggle />
      </header>
      <main className="flex flex-1 flex-col">
        <div key={state.screen} className="screen-fade flex flex-1 flex-col">
          <ActiveScreen />
        </div>
      </main>
    </div>
  );
}

export function AppShell() {
  return (
    <SessionStateProvider>
      <Shell />
    </SessionStateProvider>
  );
}
