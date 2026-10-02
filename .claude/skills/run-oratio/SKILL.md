---
name: run-oratio
description: Start Oratio's Next.js dev server and drive it in a headless browser for visual/product QA - screenshots, click-throughs, console-error checks. Use when asked to run Oratio, take a screenshot of it, click through its flow, or verify a change works in the real app rather than just in unit tests.
metadata:
  argument-hint: <optional: a specific screen or flow to check>
---

Oratio is a local-first, static-export Next.js app (`output: 'export'` in
`next.config.js`) with **no backend** - `npm run dev` still runs a normal
dev server for local QA. There is no existing browser-automation CLI
(`chromium-cli`) in this environment, and Playwright is not a dependency of
the app itself (see Architecture note below on why), so this skill ships
its own small, self-contained Playwright driver.

All paths below are relative to the repository root.

## What you're driving

Screen flow (`components/shell/AppShell.tsx` switches on `state.screen`):

```
Setup -> Topic -> Preparation -> Speaking -> Session Complete -> History
```

- **Setup** (`components/setup/`): pick a domain (12 rows) or "surprise me"
  (Random), pick difficulty (Easy/Medium/Hard), "Generate Topic".
- **Topic** (`components/topic/TopicScreen.tsx`): shows the picked prompt,
  a meta line (`MODE · DIFFICULTY[ · REASON]`) - the optional reason is
  Practice Context V1's "New domain" / "Less practiced" signal. Buttons:
  "Start Preparation", "New Topic", "Change Settings".
- **Preparation** (`components/timer/PreparingScreen.tsx`): countdown,
  "Start Speaking", "Back to Setup".
- **Speaking**, running phase: countdown, "Finish Session", "Back to Setup".
- **Speaking**, complete phase ("Session Complete"): recap + memory-context
  line, "Generate Another Topic", "Change Settings".
- **History** (`components/history/HistoryScreen.tsx`): session count,
  "Most practiced · {Domain}" (only once history exists), recently-explored
  list, not-yet-explored domain list, "Clear session history" / "Clear all
  local data", "Back to Setup".

Product facts worth knowing when interpreting what you see:
- 12 domains, 1,440 prompts total (`data/prompts/`), fixed at build time.
- All state is `localStorage`-backed (`lib/persistence/`) - no accounts, no
  network calls. A fresh browser context/profile means fresh Setup.
- Topic selection uses local intelligence (`lib/local-intelligence.ts`) -
  gently favors under-explored domains and unseen prompts; never a hard
  filter. Don't expect deterministic topics between runs.
- Practice Context (the optional reason line, and History's "Most
  practiced" line) is derived, never persisted separately - see
  `lib/local-intelligence.ts`'s `SelectionReason` and
  `lib/persistence/derive.ts`'s `getMostPracticedDomain`.

## Prerequisites (one-time per environment)

The driver needs Playwright, kept **out of the app's own
`package.json`/`package-lock.json`** - it's QA tooling, not an application
dependency:

```bash
cd .claude/skills/run-oratio
npm install
```

This is fast if Chromium is already cached (`~/Library/Caches/ms-playwright`
or the platform equivalent); otherwise Playwright downloads it on first
install. Never run `npx playwright install` against the *app's*
`node_modules` - keep it scoped to this skill directory.

## Run (agent path)

The driver is a line-oriented REPL over stdin - pipe a script, no tmux
required:

```bash
node .claude/skills/run-oratio/driver.mjs <<'EOF'
dev-start
dev-wait
launch
nav
screenshot 01-setup
goto-domain History
generate-topic
screenshot 02-topic
errors
quit
dev-stop
EOF
```

For iterative/interactive debugging, run it under tmux if available
(`send-keys` one command at a time, `capture-pane` to read output) - the
same commands, same session. Tmux was not installed on the machine this
skill was built on, so the piped-heredoc form above is the primary,
verified path; treat tmux as a nice-to-have, not a requirement.

Screenshots land in `/tmp/oratio-shots/<name>.png` (override with
`SCREENSHOT_DIR`). Dev server logs go to `/tmp/oratio-dev.log` (override
with `DEV_LOG`). Port defaults to `3000` (override with `DEV_PORT`).

**Always look at the screenshot file, don't just trust the log line.** A
blank/near-blank image most often means the 180ms screen-fade caught mid
transition (see Gotchas) or a real render failure - `errors` tells you
which.

### One-shot smoke test

To verify the whole flow (and this driver) in one call:

```bash
node .claude/skills/run-oratio/driver.mjs <<'EOF'
dev-start
dev-wait
launch
smoke
quit
dev-stop
EOF
```

`smoke` drives Setup -> History (an explicit-domain topic, a full
Prepare/Speak/Finish cycle, then History), screenshots each landmark
screen, and reports PASS/FAIL based on collected console/page errors.

## Commands

| command | what it does |
|---|---|
| `dev-start` | spawn `npm run dev` in the background, log to `/tmp/oratio-dev.log` |
| `dev-wait [ms]` | poll `http://localhost:3000` until it responds (default 30s timeout) |
| `dev-stop` | kill whatever is listening on the port (not just the spawned PID - see Gotchas) |
| `launch` | launch headless Chromium, open a page, start collecting console/page errors |
| `nav [path]` | go to `http://localhost:3000<path>` (default `/`), wait for the Setup heading |
| `screenshot [name]` | **waits 320ms first** (screen-fade settle), then full-page screenshot |
| `click <css-sel>` | click via CSS selector |
| `click-text <text>` | click a button/link by visible text (substring or regex-safe string) |
| `fill <css-sel> <text>` | fill a form field |
| `type <text>` / `press <key>` | keyboard input |
| `wait-for <text or text=selector>` | wait up to 10s for text to appear |
| `text [css-sel]` | print innerText (whole page if no selector) |
| `eval <js>` | evaluate an expression in the page, print JSON |
| `goto-domain <Name>` | Setup: click the domain row ending in `<Name>` (e.g. `History`) |
| `goto-random` | Setup: click "surprise me" |
| `set-difficulty <Easy\|Medium\|Hard>` | Setup: click the difficulty button |
| `generate-topic` | Setup: click "Generate Topic" |
| `new-topic` | Topic: click "New Topic" |
| `start-preparation` | Topic: click "Start Preparation" |
| `start-speaking` | Preparing: click "Start Speaking" |
| `finish-session` | Speaking: click "Finish Session" |
| `generate-another` | Session Complete: click "Generate Another Topic" |
| `open-history` | Setup/Topic: click the memory-signal link ("... domains ...") |
| `clear-session-history` | History: click "Clear session history" |
| `clear-all-data` | History: click "Clear all local data", then confirm |
| `leave` | click whichever of "Change Settings" / "Back to Setup" is present |
| `screen` | print a best-guess label for the currently active screen |
| `smoke` | run the full Setup -> History smoke flow, report PASS/FAIL |
| `errors` | print all console/page errors observed so far |
| `quit` | close the browser, print an error-count summary |

## Gotchas

- **180ms screen-fade.** `app/globals.css`'s `.screen-fade` animation means
  a screenshot taken immediately after a screen-changing click can be
  blank even though the DOM already has the right content. `screenshot`
  always waits 320ms first for exactly this reason - don't remove that
  wait, and don't trust a manual `page.screenshot` call that skips it.
- **npm doesn't forward SIGTERM to `next dev`.** `dev-stop` kills the
  port's listener (`lsof -ti:PORT | kill`), not the spawned npm PID -
  killing the PID alone leaves the server running and the next `dev-start`
  hits `EADDRINUSE`.
- **Fresh state per Chromium profile.** Each `launch` starts a clean
  in-memory profile - no `localStorage`, so Setup always shows "Start
  anywhere" and History is always empty until you complete a session
  within that same session. This is correct Oratio behavior, not a driver
  bug.
- **Random mode's meta line literally says "RANDOM".** `state.mode` (the
  user's *setting*), not the resolved domain, is what's rendered in the
  Topic screen's meta line - pre-existing behavior, not something this
  skill works around.
- **Topic selection is intentionally non-deterministic.** Don't write
  smoke assertions that expect a specific prompt or domain; assert on
  screen structure (headings, button presence) instead.

## Troubleshooting

- **`dev-wait` times out:** check `/tmp/oratio-dev.log` - most likely a
  stale build cache or a real compile error, not a driver problem.
- **`EADDRINUSE` on `dev-start`:** something is already on port 3000.
  `dev-start` already kills the port before spawning, but if it was
  started outside this driver, run: `lsof -ti:3000 -sTCP:LISTEN | xargs -r kill`.
- **`click-text`/`goto-domain` can't find the target:** run `text` (no
  selector) to dump the whole page's innerText and check the exact label -
  button labels are the source of truth over this document if the app has
  since changed.
- **Screenshot looks blank:** first check `errors` (real crash), then
  re-run with a longer wait before `screenshot` - see the fade gotcha
  above.

## Scope

This skill only runs and observes the app. It does not modify Oratio
source, prompt datasets, or persistence - if you find a real product bug
while using it, fix it separately and re-verify with this same driver.
