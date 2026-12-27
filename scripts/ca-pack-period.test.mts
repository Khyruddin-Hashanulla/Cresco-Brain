import test from "node:test";
import assert from "node:assert/strict";
import { isCaPackSection, parseCaPackPeriod } from "../src/lib/ca-pack-period.ts";

test("preserves a selected month and custom range", () => {
  assert.deepEqual(parseCaPackPeriod({ mode: "month", from: "2026-10-01", to: "2026-10-31" }), {
    initialMode: "month", initialFrom: "2026-10-01", initialTo: "2026-10-31",
  });
  assert.equal(parseCaPackPeriod({ mode: "custom", from: "2026-10-01", to: "2026-11-30" }).initialMode, "custom");
});

test("rejects invalid or reversed dates and repeated query values", () => {
  const fallback = { initialMode: "month", initialFrom: "", initialTo: "" };
  for (const query of [
    {}, { mode: "month", from: "2026-02-30", to: "2026-03-31" },
    { mode: "custom", from: "2026-11-01", to: "2026-10-31" },
    { mode: ["month"], from: "2026-10-01", to: "2026-10-31" },
  ]) assert.deepEqual(parseCaPackPeriod(query), fallback);
});

test("recognizes only published sections", () => {
  assert.equal(isCaPackSection("gst-summary"), true);
  assert.equal(isCaPackSection("exports"), true);
  assert.equal(isCaPackSection("unknown"), false);
});
