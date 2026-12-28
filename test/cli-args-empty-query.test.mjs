// Pure unit tests for `search` argument parsing: a blank query must be a
// usage error, not a live request against tesco.ie with an empty term.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSearchArgs } from "../src/cli-args.mjs";

test("an empty query is rejected", () => {
  assert.match(parseSearchArgs([""]).error, /query 1 is empty/);
});

test("a whitespace-only query is rejected", () => {
  assert.match(parseSearchArgs(["   "]).error, /query 1 is empty/);
  assert.match(parseSearchArgs(["\t\n"]).error, /query 1 is empty/);
});

test("the position of the blank query is reported", () => {
  assert.match(parseSearchArgs(["milk", "", "bread"]).error, /query 2 is empty/);
});

test("surrounding whitespace is trimmed, not kept", () => {
  const r = parseSearchArgs(["  milk  "]);
  assert.deepEqual(r.queries, ["milk"]);
});

test("repeated queries are kept as given (no silent dedupe)", () => {
  const r = parseSearchArgs(["milk", "milk"]);
  assert.deepEqual(r.queries, ["milk", "milk"]);
});

test("blank queries are rejected even with valid flags", () => {
  assert.match(parseSearchArgs(["--count", "5", ""]).error, /query 1 is empty/);
  assert.deepEqual(parseSearchArgs(["--count", "5", " milk "]).queries, ["milk"]);
});
