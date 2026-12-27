import assert from "node:assert/strict";
import { test } from "node:test";
import { isDemoMode } from "../src/lib/supabase/config.ts";

const keys = [
  "NEXT_PUBLIC_DEMO_MODE",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
] as const;

function withEnv(values: Partial<Record<(typeof keys)[number], string>>, run: () => void) {
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  for (const [key, value] of Object.entries(values)) process.env[key] = value;
  try {
    run();
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test("explicit live mode fails closed even when Supabase config is missing", () => {
  withEnv({ NEXT_PUBLIC_DEMO_MODE: "false" }, () => {
    assert.equal(isDemoMode(), false);
  });
});

test("explicit demo mode is honored regardless of Supabase config", () => {
  withEnv({
    NEXT_PUBLIC_DEMO_MODE: "true",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable-key",
  }, () => {
    assert.equal(isDemoMode(), true);
  });
});

test("unset mode falls back to demo only when Supabase config is incomplete", () => {
  withEnv({}, () => {
    assert.equal(isDemoMode(), true);
  });
  withEnv({
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable-key",
  }, () => {
    assert.equal(isDemoMode(), false);
  });
});
