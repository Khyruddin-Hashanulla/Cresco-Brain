import assert from "node:assert/strict";
import test from "node:test";
import { parseGstinRegistration, parseOwnerCapital } from "../src/lib/onboarding-validation.ts";

test("GSTIN can be declined without saving a value", () => {
  assert.deepEqual(parseGstinRegistration("no", "19ABCDE1234F1Z5", "19"), { gstin: null, error: null });
});

test("GSTIN is normalized and accepted when it matches the selected state", () => {
  assert.deepEqual(parseGstinRegistration("yes", "19abcde1234f1z5", "19"), { gstin: "19ABCDE1234F1Z5", error: null });
});

test("GSTIN is required for Yes and must match the selected state", () => {
  assert.match(parseGstinRegistration("yes", "", "19").error ?? "", /valid 15-character GSTIN/);
  assert.match(parseGstinRegistration("yes", "27ABCDE1234F1Z5", "19").error ?? "", /must match your selected home state/);
  assert.match(parseGstinRegistration("", "", "19").error ?? "", /Choose whether/);
});

test("owner capital accepts zero and positive amounts but rejects blank or invalid amounts", () => {
  assert.equal(parseOwnerCapital("0"), 0);
  assert.equal(parseOwnerCapital("12500.50"), 12500.5);
  assert.equal(parseOwnerCapital(""), null);
  assert.equal(parseOwnerCapital("-10"), null);
  assert.equal(parseOwnerCapital("not money"), null);
});
