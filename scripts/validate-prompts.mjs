#!/usr/bin/env node
// Integrity check for the merged prompt dataset (data/prompts/index.ts -> ALL_PROMPTS).
// Discovers the registered JSON files by reading the import statements in index.ts,
// so it stays in sync with whatever is actually merged into ALL_PROMPTS at runtime.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const promptsDir = path.join(__dirname, "..", "data", "prompts");
const indexPath = path.join(promptsDir, "index.ts");

const indexSource = fs.readFileSync(indexPath, "utf8");
const importRegex = /from\s+"\.\/([^"]+\.json)"/g;

const files = [];
let match;
while ((match = importRegex.exec(indexSource))) {
  files.push(match[1]);
}

if (files.length === 0) {
  console.error("No prompt JSON imports found in data/prompts/index.ts");
  process.exit(1);
}

const VALID_DIFFICULTIES = new Set(["Easy", "Medium", "Hard"]);
const errors = [];
const idLocations = new Map();
let total = 0;

for (const file of files) {
  const filePath = path.join(promptsDir, file);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    errors.push(`${file}: failed to parse JSON (${err.message})`);
    continue;
  }

  if (!Array.isArray(data)) {
    errors.push(`${file}: expected top-level array of prompts`);
    continue;
  }

  data.forEach((prompt, i) => {
    total++;
    const label = prompt && typeof prompt.id === "string" && prompt.id
      ? prompt.id
      : `${file}[${i}]`;

    if (!prompt || typeof prompt.id !== "string" || !prompt.id.trim()) {
      errors.push(`${label}: missing or invalid "id"`);
    }
    if (!prompt || typeof prompt.mode !== "string" || !prompt.mode.trim()) {
      errors.push(`${label}: missing or invalid "mode"`);
    }
    if (!prompt || typeof prompt.title !== "string" || !prompt.title.trim()) {
      errors.push(`${label}: missing or invalid "title"`);
    }
    if (!prompt || prompt.difficulty === undefined || prompt.difficulty === null) {
      errors.push(`${label}: missing "difficulty"`);
    } else if (!VALID_DIFFICULTIES.has(prompt.difficulty)) {
      errors.push(`${label}: invalid difficulty "${prompt.difficulty}" (expected Easy/Medium/Hard)`);
    }
    if (!prompt || !Array.isArray(prompt.points)) {
      errors.push(`${label}: missing or invalid "points" array`);
    } else if (prompt.points.length !== 4) {
      errors.push(`${label}: expected exactly 4 points, found ${prompt.points.length}`);
    } else if (prompt.points.some((p) => typeof p !== "string" || !p.trim())) {
      errors.push(`${label}: "points" contains an empty or non-string entry`);
    }

    if (prompt && typeof prompt.id === "string" && prompt.id.trim()) {
      const locs = idLocations.get(prompt.id) ?? [];
      locs.push(file);
      idLocations.set(prompt.id, locs);
    }
  });
}

for (const [id, locs] of idLocations) {
  if (locs.length > 1) {
    errors.push(`Duplicate id "${id}" found in: ${locs.join(", ")}`);
  }
}

console.log(`Checked ${total} prompts across ${files.length} registered files.`);

if (errors.length > 0) {
  console.error(`\n${errors.length} integrity issue(s) found:\n`);
  for (const e of errors) console.error(" - " + e);
  process.exit(1);
}

console.log("All prompts passed integrity checks.");
