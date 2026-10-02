#!/usr/bin/env node
// REPL driver for Oratio (Next.js browser app, static-export architecture,
// no backend). Controls both the dev server lifecycle and a headless
// Chromium session, so one process can start the app, drive it, and clean
// up after itself.
//
// Usage: pipe commands to stdin, one per line (works under a plain Bash
// call, no tmux required):
//
//   node .claude/skills/run-oratio/driver.mjs <<'EOF'
//   dev-start
//   dev-wait
//   launch
//   nav
//   screenshot 01-setup
//   quit
//   EOF
//
// Or run it interactively (`node driver.mjs`) and type commands, optionally
// under tmux for iterative debugging (send-keys / capture-pane).
//
// See SKILL.md in this directory for the full command reference and the
// product context (screen flow, dataset facts) this driver assumes.

import { chromium } from "playwright";
import { spawn, execSync } from "node:child_process";
import * as readline from "node:readline";
import * as fs from "node:fs";
import * as path from "node:path";

const APP_DIR = path.resolve(import.meta.dirname, "../../..");
const PORT = process.env.DEV_PORT || "3000";
const BASE_URL = `http://localhost:${PORT}`;
const SHOT_DIR = process.env.SCREENSHOT_DIR || "/tmp/oratio-shots";
const DEV_LOG = process.env.DEV_LOG || "/tmp/oratio-dev.log";
// Oratio's screen transitions fade in over 180ms (app/globals.css
// .screen-fade). A screenshot taken right after a screen-changing click can
// land mid-fade and look blank even though the DOM is already correct -
// this margin is the fix. Never lower it below ~300ms.
const FADE_SETTLE_MS = 320;

fs.mkdirSync(SHOT_DIR, { recursive: true });

let devProcess = null;
let browser = null;
let page = null;
const runtimeErrors = []; // console "error" messages + uncaught page errors

function killPort() {
  // The npm wrapper's PID ($!) does NOT forward SIGTERM to the `next dev`
  // process it spawns - killing the port's listener is what actually frees
  // it. This mirrors the run skill's documented gotcha exactly.
  try {
    const pids = execSync(`lsof -ti:${PORT} -sTCP:LISTEN`).toString().trim();
    if (pids) {
      execSync(`kill ${pids.split("\n").join(" ")}`);
      return true;
    }
  } catch {
    // lsof exits non-zero when nothing is listening - that's success, not an error.
  }
  return false;
}

async function waitForServer(timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(BASE_URL);
      if (res.ok || res.status < 500) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function attachPageDiagnostics() {
  page.on("console", (msg) => {
    if (msg.type() === "error") runtimeErrors.push(`console.error: ${msg.text()}`);
  });
  page.on("pageerror", (err) => runtimeErrors.push(`pageerror: ${err.message}`));
}

/** Click a button/link by visible text (substring or exact), via Playwright's own accessible-name matching - no DOM coordinate issues here since this is a plain page, not an Electron overlay. */
async function clickByText(text, { exact = false } = {}) {
  const loc = page.getByRole("button", { name: text, exact }).first();
  if (await loc.count()) return loc.click();
  const fallback = page.locator("button, a", { hasText: text }).first();
  await fallback.click();
}

const COMMANDS = {
  // --- dev server lifecycle ---
  async "dev-start"() {
    if (devProcess) return console.log("dev server already started by this driver");
    killPort(); // don't inherit a stale listener from a previous run
    const log = fs.openSync(DEV_LOG, "a");
    devProcess = spawn("npm", ["run", "dev"], { cwd: APP_DIR, stdio: ["ignore", log, log], detached: true });
    console.log(`dev-start: spawned (pid ${devProcess.pid}), logging to ${DEV_LOG}`);
  },

  async "dev-wait"(arg) {
    const ok = await waitForServer(arg ? Number(arg) : 30_000);
    console.log(ok ? `dev-wait: READY at ${BASE_URL}` : "dev-wait: TIMEOUT - check " + DEV_LOG);
  },

  async "dev-stop"() {
    const killed = killPort();
    devProcess = null;
    console.log(killed ? `dev-stop: killed listener on port ${PORT}` : `dev-stop: port ${PORT} was already free`);
  },

  // --- browser lifecycle ---
  async launch() {
    if (browser) return console.log("already launched");
    browser = await chromium.launch({ headless: true });
    page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });
    attachPageDiagnostics();
    console.log("launched headless chromium");
  },

  async nav(urlPath) {
    if (!page) return console.log("ERROR: launch first");
    await page.goto(BASE_URL + (urlPath || "/"), { waitUntil: "load" });
    try {
      await page.waitForSelector("text=What do you want to think about?", { timeout: 15_000 });
      console.log("nav: Setup screen loaded");
    } catch {
      console.log("nav: loaded, but the Setup heading did not appear within 15s - check screen/errors");
    }
  },

  async screenshot(name) {
    if (!page) return console.log("ERROR: launch first");
    await page.waitForTimeout(FADE_SETTLE_MS); // let the 180ms screen-fade settle
    const f = path.join(SHOT_DIR, (name || `ss-${Date.now()}`) + ".png");
    await page.screenshot({ path: f, fullPage: true });
    console.log("screenshot:", f);
  },

  // --- generic interaction primitives ---
  async click(sel) {
    if (!page) return console.log("ERROR: launch first");
    await page.locator(sel).first().click();
    console.log("click", sel, "-> OK");
  },
  async "click-text"(text) {
    if (!page) return console.log("ERROR: launch first");
    try {
      await clickByText(text);
      console.log("click-text", JSON.stringify(text), "-> OK");
    } catch (e) {
      console.log("click-text", JSON.stringify(text), "-> NOT_FOUND:", e.message.split("\n")[0]);
    }
  },
  async fill(argLine) {
    if (!page) return console.log("ERROR: launch first");
    const sep = argLine.indexOf(" ");
    const [sel, value] = sep === -1 ? [argLine, ""] : [argLine.slice(0, sep), argLine.slice(sep + 1)];
    await page.locator(sel).first().fill(value);
    console.log("fill", sel, "-> OK");
  },
  async type(text) { if (page) await page.keyboard.type(text, { delay: 20 }); },
  async press(key) { if (page) await page.keyboard.press(key); },
  async "wait-for"(target) {
    if (!page) return console.log("ERROR: launch first");
    const sel = target.startsWith("text=") ? target : `text=${target}`;
    try {
      await page.waitForSelector(sel, { timeout: 10_000 });
      console.log("found:", target);
    } catch {
      console.log("TIMEOUT:", target);
    }
  },
  async text(sel) {
    if (!page) return console.log("ERROR: launch first");
    console.log(await page.evaluate((s) => (s ? document.querySelector(s) : document.body)?.innerText ?? "(null)", sel || null));
  },
  async eval(expr) {
    if (!page) return console.log("ERROR: launch first");
    try { console.log(JSON.stringify(await page.evaluate(expr))); }
    catch (e) { console.log("ERROR:", e.message); }
  },

  // --- Oratio-specific flow shortcuts (Setup -> Topic -> Preparation -> Speaking -> Session Complete -> History) ---
  async "goto-domain"(name) {
    // Setup screen's domain index rows are accessible as "<index>\n<Domain Name>".
    await clickByText(new RegExp(`${name}$`));
    console.log("goto-domain:", name);
  },
  async "goto-random"() { await clickByText("surprise me"); console.log("goto-random: OK"); },
  async "set-difficulty"(level) {
    await clickByText(new RegExp(`^${(level || "").toUpperCase()}$`));
    console.log("set-difficulty:", level);
  },
  async "generate-topic"() { await clickByText("Generate Topic"); console.log("generate-topic: OK"); },
  async "new-topic"() { await clickByText("New Topic"); console.log("new-topic: OK"); },
  async "start-preparation"() { await clickByText("Start Preparation"); console.log("start-preparation: OK"); },
  async "start-speaking"() { await clickByText("Start Speaking"); console.log("start-speaking: OK"); },
  async "finish-session"() { await clickByText("Finish Session"); console.log("finish-session: OK"); },
  async "generate-another"() { await clickByText("Generate Another Topic"); console.log("generate-another: OK"); },
  async "open-history"() {
    // The Setup/Topic memory-signal link always contains "domains".
    const loc = page.locator("button", { hasText: /domains/ }).first();
    await loc.click();
    console.log("open-history: OK");
  },
  async "clear-session-history"() { await clickByText("Clear session history"); console.log("clear-session-history: OK"); },
  async "clear-all-data"() {
    await clickByText("Clear all local data");
    await page.waitForTimeout(150);
    await clickByText("Clear everything");
    console.log("clear-all-data: OK");
  },
  async leave() {
    // "Change Settings" (Topic / Session Complete) vs "Back to Setup"
    // (Preparing / Speaking-running / History) - the label differs by
    // screen; try both so one command works regardless of which is active.
    try { await clickByText("Change Settings", { exact: true }); console.log("leave: clicked Change Settings"); return; }
    catch { /* fall through */ }
    await clickByText("Back to Setup", { exact: true });
    console.log("leave: clicked Back to Setup");
  },

  async screen() {
    if (!page) return console.log("ERROR: launch first");
    const body = await page.evaluate(() => document.body.innerText);
    const checks = [
      ["session-complete", "Session complete"],
      ["history", "Stored only on this device"],
      ["speaking", "Finish Session"],
      ["preparing", "Start Speaking"],
      ["topic", "Start Preparation"],
      ["setup", "What do you want to think about?"],
    ];
    const match = checks.find(([, marker]) => body.includes(marker));
    console.log("screen:", match ? match[0] : "UNKNOWN");
  },

  // --- one-shot end-to-end smoke test: proves the whole flow + this driver in one call ---
  async smoke() {
    const log = (m) => console.log("[smoke]", m);
    try {
      log("nav Setup");
      await COMMANDS.nav("/");
      await COMMANDS["goto-domain"]("History");
      await COMMANDS["generate-topic"]();
      await page.waitForSelector("h1", { timeout: 15_000 });
      await COMMANDS.screen();
      await COMMANDS.screenshot("smoke-01-topic");

      log("prepare -> speak -> finish");
      await COMMANDS["start-preparation"]();
      await page.waitForSelector("text=Start Speaking", { timeout: 10_000 });
      await COMMANDS["start-speaking"]();
      await page.waitForSelector("text=Finish Session", { timeout: 10_000 });
      await COMMANDS["finish-session"]();
      await page.waitForTimeout(200);
      await COMMANDS.screen();
      await COMMANDS.screenshot("smoke-02-session-complete");

      log("open History");
      await COMMANDS.leave();
      await page.waitForSelector("text=What do you want to think about?", { timeout: 10_000 });
      await COMMANDS["open-history"]();
      await page.waitForSelector("text=History", { timeout: 10_000 });
      await COMMANDS.screen();
      await COMMANDS.screenshot("smoke-03-history");

      const errCount = runtimeErrors.length;
      log(errCount === 0 ? "PASS - no console/page errors" : `FAIL - ${errCount} runtime error(s), see 'errors'`);
    } catch (e) {
      log("FAIL - " + e.message.split("\n")[0]);
    }
  },

  errors() {
    if (runtimeErrors.length === 0) return console.log("errors: none observed");
    console.log(`errors: ${runtimeErrors.length} observed`);
    for (const e of runtimeErrors) console.log(" -", e);
  },

  async quit() {
    quitCalled = true;
    if (browser) await browser.close().catch(() => {});
    browser = null;
    page = null;
    if (runtimeErrors.length > 0) {
      console.log(`quit: WARNING - ${runtimeErrors.length} browser runtime error(s) observed this session:`);
      for (const e of runtimeErrors) console.log(" -", e);
    } else {
      console.log("quit: no browser runtime errors observed");
    }
  },

  help() {
    console.log("commands:", Object.keys(COMMANDS).join(", "));
  },
};

let quitCalled = false;
let devStopCalled = false;
const originalDevStop = COMMANDS["dev-stop"];
COMMANDS["dev-stop"] = async (...args) => {
  devStopCalled = true;
  return originalDevStop(...args);
};

/**
 * Piped/heredoc stdin delivers every line to readline's "line" event
 * essentially at once - an `async` listener does NOT make readline wait
 * for it to resolve before emitting the next line, so without an explicit
 * queue, "dev-wait", "launch", and every command after it would all start
 * concurrently (page still null when "smoke" runs, etc). This queue makes
 * piped scripts behave exactly like typing them one at a time.
 */
const queue = [];
let draining = false;

async function runOne(trimmedLine) {
  const sepIdx = trimmedLine.indexOf(" ");
  const cmd = sepIdx === -1 ? trimmedLine : trimmedLine.slice(0, sepIdx);
  const arg = sepIdx === -1 ? "" : trimmedLine.slice(sepIdx + 1);
  const fn = COMMANDS[cmd];
  if (!fn) {
    console.log("unknown command:", cmd, "- try: help");
    return;
  }
  try {
    await fn(arg);
  } catch (e) {
    console.log("ERROR:", e.message);
  }
}

let rlClosed = false;

async function drainQueue() {
  if (draining) return;
  draining = true;
  while (queue.length > 0) {
    await runOne(queue.shift());
    // For piped/heredoc input, readline closes itself as soon as the
    // underlying stream hits EOF - which usually happens well before the
    // queue finishes draining, since every line arrives at once. Calling
    // .prompt() after that throws ERR_USE_AFTER_CLOSE; it's purely
    // cosmetic for interactive use anyway, so just skip it once closed.
    if (!rlClosed) rl.prompt();
  }
  draining = false;
}

const stdin = fs.createReadStream(null, { fd: fs.openSync("/dev/stdin", "r") });
const rl = readline.createInterface({ input: stdin, output: process.stdout, prompt: "oratio> " });

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (trimmed) queue.push(trimmed);
  drainQueue();
});

rl.on("close", async () => {
  rlClosed = true;
  // EOF (end of the piped heredoc, or interactive Ctrl-D) can arrive
  // before the queued commands finish draining - wait for that first.
  while (draining || queue.length > 0) {
    await new Promise((r) => setTimeout(r, 30));
  }
  if (!quitCalled) await COMMANDS.quit();
  if (!devStopCalled) killPort(); // safety net: never leave a dev server orphaned
  process.exit(0);
});

// Best-effort cleanup if the driver itself is killed (Ctrl-C, timeout, etc).
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    if (!devStopCalled) killPort();
    process.exit(0);
  });
}

console.log("Oratio driver ready - \"help\" for commands, \"dev-start\" to launch the dev server.");
rl.prompt();
