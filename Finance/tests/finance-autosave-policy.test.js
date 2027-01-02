import test from "node:test";
import assert from "node:assert/strict";
import { countChangedFields } from "../src/finance/profiles.js";
import { autosaveThresholdForCapacity } from "../src/cloud/finance-d1-sync.js";

test("normal Finance capacity batches five modified fields", () => {
  assert.equal(autosaveThresholdForCapacity({
    state: "normal", loadScore: 20, newSessionsAllowed: true
  }), 5);
  assert.equal(autosaveThresholdForCapacity({
    state: "attention", loadScore: 70, newSessionsAllowed: true
  }), 5);
});

test("pressure, recovery and critical capacity batch fifteen modified fields", () => {
  for (const state of ["pressure", "recovering", "critical"]) {
    assert.equal(autosaveThresholdForCapacity({
      state, loadScore: 92, newSessionsAllowed: false
    }), 15);
  }
  assert.equal(autosaveThresholdForCapacity({
    state: "normal", loadScore: 90, newSessionsAllowed: true
  }), 15);
  assert.equal(autosaveThresholdForCapacity({
    state: "normal", loadScore: 55, newSessionsAllowed: false
  }), 15);
});

test("field diff counts only changed leaf fields in existing records", () => {
  const before = {
    expenses: [{ id: "a", amount: 10, note: "old", category: "food" }]
  };
  const after = {
    expenses: [{ id: "a", amount: 15, note: "new", category: "food" }]
  };
  assert.equal(countChangedFields(before, after), 2);
});

test("new and removed records count their data fields, not the whole snapshot", () => {
  const before = { expenses: [{ id: "a", amount: 10, note: "old" }] };
  const after = {
    expenses: [
      { id: "a", amount: 10, note: "old" },
      { id: "b", amount: 20, note: "new", category: "travel" }
    ]
  };
  assert.equal(countChangedFields(before, after), 5);
  assert.equal(countChangedFields(after, before), 5);
});

test("record ordering changes are counted as one modified field", () => {
  const before = { expenses: [{ id: "a" }, { id: "b" }] };
  const after = { expenses: [{ id: "b" }, { id: "a" }] };
  assert.equal(countChangedFields(before, after), 1);
});
