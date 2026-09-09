# Oratio

*Think. Learn. Speak.*

A discussion-practice application: pick a domain, get a generated question with four discussion points, prepare against a countdown, then speak against a second one.

**1,440 prompts** &nbsp;·&nbsp; **12 domains** &nbsp;·&nbsp; **40 / 40 / 40** difficulty split per domain

---

## Product

<table>
<tr>
<td width="50%">
<img src="public/readme/setup.png" alt="Setup screen showing the 12-domain index and difficulty/timing controls" width="100%">
<br><sub>Setup — domain index, difficulty, timing</sub>
</td>
<td width="50%">
<img src="public/readme/topic.png" alt="Topic screen showing a generated question with four discussion points" width="100%">
<br><sub>Topic — generated question and discussion points</sub>
</td>
</tr>
<tr>
<td width="50%">
<img src="public/readme/speaking.png" alt="Speaking screen showing the countdown timer with the question still visible above it" width="100%">
<br><sub>Speaking — countdown, question kept visible</sub>
</td>
<td width="50%">
<img src="public/readme/session-complete.png" alt="Session Complete screen recapping the question, domain, and difficulty, with discussion points expanded" width="100%">
<br><sub>Session Complete — recap with discussion points expanded</sub>
</td>
</tr>
</table>

Screenshots are taken directly from the running app (no mockups).

## The core loop

```mermaid
flowchart LR
    Setup["Setup<br/>domain · difficulty · timing"]
    Topic["Topic<br/>question + 4 points"]
    Prepare["Prepare<br/>countdown"]
    Speak["Speak<br/>countdown"]
    Review["Session Complete<br/>recap + review"]

    Setup -- "Generate Topic" --> Topic
    Topic -- "Start Preparation" --> Prepare
    Prepare -- "Start Speaking" --> Speak
    Speak -- "timer ends / Finish Session" --> Review
    Review -. "Generate Another Topic" .-> Topic
    Review -. "Change Settings" .-> Setup
```

Setup and Topic both offer a direct way back to Setup as well ("Change Settings"), and Prepare/Speak offer "Back to Setup" — omitted above to keep the primary loop legible.

## Content system

The active question bank is merged by `data/prompts/index.ts` from 12 domain files. Every number below was re-verified against the actual dataset, not assumed:

| # | Domain | Easy | Medium | Hard | Total |
|----|---|---|---|---|---|
| 01 | General | 40 | 40 | 40 | 120 |
| 02 | Philosophy | 40 | 40 | 40 | 120 |
| 03 | History | 40 | 40 | 40 | 120 |
| 04 | Science & Technology | 40 | 40 | 40 | 120 |
| 05 | Ethics & Morality | 40 | 40 | 40 | 120 |
| 06 | Psychology & Human Behavior | 40 | 40 | 40 | 120 |
| 07 | Society & Culture | 40 | 40 | 40 | 120 |
| 08 | Economics & Business | 40 | 40 | 40 | 120 |
| 09 | Relationships & Personal Life | 40 | 40 | 40 | 120 |
| 10 | Arts, Media & Creativity | 40 | 40 | 40 | 120 |
| 11 | Environment & Nature | 40 | 40 | 40 | 120 |
| 12 | Future & Speculation | 40 | 40 | 40 | 120 |
| | **12 domains** | **480** | **480** | **480** | **1,440** |

Every prompt has exactly 4 discussion points, enforced by the validation script below. **Random** is not a 13th domain — selecting it draws from every domain at the chosen difficulty rather than being its own content pool.

Prompt selection avoids repeating a question already seen this session, and avoids immediately repeating the last-shown question once the unseen pool for a domain/difficulty is exhausted, before falling back to the full pool. This tracking is in-memory only and resets on page reload.

A handful of legacy single-topic files (`ielts.json`, `interview.json`, `literature.json`, `science.json`, `technology.json`) remain in `data/prompts/` but are not imported by `index.ts` and are not part of the active question bank.

## Features

- 12-domain, 1,440-prompt discussion question bank with difficulty levels
- Domain-catalogue setup screen presented as a numbered index rather than a dropdown or card grid
- Configurable preparation and speaking durations, with presets and a custom-seconds input
- Session-scoped repeat-avoidance so the same question doesn't resurface immediately
- Countdown timers with a synthesized audio chime and a mute toggle
- Session Complete screen that recaps the discussed question, domain, and difficulty, with on-demand review of its discussion points
- Keyboard-accessible throughout (visible focus states, 44px+ interactive targets) with `prefers-reduced-motion` support

## Design / UX

Oratio uses a dark, editorial visual language: Source Serif 4 throughout (no separate UI sans-serif), a warm off-white foreground on a near-black background, and a single muted beige accent reserved for the current selection and focus states. There are no cards, gradients, shadows, or icon-driven UI in the active interface — hierarchy comes from type scale, spacing, and thin rules rather than surfaces or color.

The setup screen presents the 12 domains as a numbered, ruled index (split into two columns on wide viewports) rather than a dropdown, treating domain choice as the primary decision and difficulty/timing as secondary, collapsible controls. Screen transitions use a single restrained fade; the handful of state changes that matter — a timer reaching zero, speaking ending — get a brief, deliberate acknowledgment instead of an instant swap, and everything else is intentionally static.

## Tech stack

Verified directly from `package.json`:

- **Next.js** 16.2.12 (App Router)
- **React** 19.2.4 / **React DOM** 19.2.4
- **TypeScript** `^5` (strict mode)
- **Tailwind CSS** `^3.4.19` with `autoprefixer` and `postcss`
- **Radix UI** (`@radix-ui/react-select`) for accessible select primitives
- **class-variance-authority** for component variants (e.g. the `Button` component)
- **clsx** + **tailwind-merge** for conditional class composition
- **ESLint 9** with `eslint-config-next`
- **Source Serif 4**, loaded via `next/font/google`

No backend, database, or external API — the app is entirely client-rendered state over a static local dataset.

## Architecture

| Piece | Role |
|---|---|
| `data/prompts/index.ts` | Merges the 12 domain JSON files into `ALL_PROMPTS: Prompt[]`; defines the `Mode`, `Difficulty`, and `Prompt` types |
| `lib/prompt-engine.ts` | `selectPrompt()` — pure function filtering by mode/difficulty and applying repeat-avoidance |
| `lib/session-context.tsx` | A single `useReducer` + React Context holding all session state (screen, mode, difficulty, timings, current prompt, shown-prompt history, mute, speaking phase). No external state library. |
| `lib/use-countdown.ts` | Timestamp-based countdown hook — recomputes remaining time from `Date.now()` each tick rather than decrementing a counter, so it stays accurate if the tab is backgrounded |
| `components/shell/AppShell.tsx` | Renders the active screen via a `switch` on session state, wrapped in a keyed container that drives the screen-to-screen fade |
| `components/setup/` | Setup screen and parts: `DomainIndex`, `DifficultySelect`, `DurationSelect`/`CustomTimeInput` |
| `components/topic/` | `TopicScreen` and `DiscussionPointList`, the latter shared with the Session Complete recap |
| `components/timer/` | `PreparingScreen`, `SpeakingScreen` (also renders Session Complete), `CountdownDisplay`, `ChimePlayer` (synthesized Web Audio tone), `MuteToggle` |
| `components/ui/` | Shared primitives: `Button`, `Input`, a Radix-based `Select` wrapper, inline icon components |

## Prompt validation

`scripts/validate-prompts.mjs` reads the import statements in `data/prompts/index.ts` to discover which JSON files are actually registered, then checks every prompt in those files for:

- a non-empty `id`, `mode`, and `title`
- a valid `difficulty` (`Easy`, `Medium`, or `Hard`)
- exactly 4 non-empty `points`
- no duplicate `id` across files

```bash
npm run validate:prompts
```

## Development

Verified against `package.json`:

```bash
npm install              # install dependencies
npm run dev              # start the dev server (http://localhost:3000)
npm run validate:prompts  # check dataset integrity
npm run build             # production build
npm run start             # run the production build
npm run lint               # run ESLint
```

## Project structure

```
app/                   Next.js App Router entry (layout, root page, global styles)
components/
  setup/               Setup screen: domain catalogue, difficulty, timing
  topic/               Generated topic screen and discussion-point list
  timer/               Preparation, speaking, countdown, chime, mute toggle
  shell/               App shell and screen switching
  ui/                  Shared UI primitives (button, input, select)
data/
  prompts/             Domain datasets and the merged prompt registry
lib/
  session-context.tsx  Session state (reducer + context)
  prompt-engine.ts     Prompt selection logic
  use-countdown.ts     Countdown timer hook
  constants.ts         Domains, difficulties, timing presets/bounds
scripts/
  validate-prompts.mjs Dataset integrity check
```

## Current status

Oratio is a functioning, content-complete MVP: the full setup → topic → preparation → speaking → session-complete flow works end to end, the question bank is complete across all 12 domains, and a dedicated script checks the dataset's integrity. There is no backend, no accounts, and no persistence beyond a single browser session.

## Future direction

Potential directions, none of which are implemented:

- Persisting session preferences (domain, difficulty, timing) between visits
- A history of completed sessions
- Additional or expanded domains
- Exporting or sharing a completed session's question and points
