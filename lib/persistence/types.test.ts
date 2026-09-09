import { describe, expect, it } from "vitest";

import { CURRENT_VERSION } from "./types";
import { createDefaultState } from "./schema";

describe("persistence types", () => {
  it("CURRENT_VERSION is 1", () => {
    expect(CURRENT_VERSION).toBe(1);
  });

  it("a freshly constructed default state carries CURRENT_VERSION", () => {
    expect(createDefaultState().version).toBe(CURRENT_VERSION);
  });
});
