import test from "node:test";
import assert from "node:assert/strict";
import { countChangedFields } from "../src/finance/profiles.js";
import { autosaveThresholdForCapacity, financeIdleFlushMsForCapacity, normalizeFinanceCapacity } from "../src/cloud/finance-d1-sync.js";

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
  }), 5);
  assert.equal(autosaveThresholdForCapacity({
    state: "unknown", loadScore: null, newSessionsAllowed: null
  }), 5);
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


test("Finance idle autosave uses a 30-second flush normally and 60 seconds only under pressure", () => {
  assert.equal(financeIdleFlushMsForCapacity({state:"normal",loadScore:20}),30000);
  assert.equal(financeIdleFlushMsForCapacity({state:"attention",loadScore:70}),30000);
  assert.equal(financeIdleFlushMsForCapacity({state:"unknown",loadScore:null}),30000);
  for(const state of ["pressure","recovering","critical"]) {
    assert.equal(financeIdleFlushMsForCapacity({state,loadScore:80}),60000);
  }
  assert.equal(financeIdleFlushMsForCapacity({state:"normal",loadScore:90}),60000);
});


test("Finance capacity preserves tri-state admission values and never converts a missing load score to zero", () => {
  const normalized=normalizeFinanceCapacity({
    state:"unknown",loadScore:null,
    newSessionsAllowed:null,readsAllowed:true,writesAllowed:false,
    reason:"RESOURCE_STATE_UNAVAILABLE",sampledAt:null
  });
  assert.deepEqual(normalized,{
    state:"unknown",loadScore:null,
    newSessionsAllowed:null,readsAllowed:true,writesAllowed:false,
    reason:"RESOURCE_STATE_UNAVAILABLE",sampledAt:null
  });
  assert.deepEqual(normalizeFinanceCapacity({
    state:"normal",loadScore:37.6,
    newSessionsAllowed:true,readsAllowed:false,writesAllowed:true,
    reason:"ok",sampledAt:"2027-01-02T00:00:00.000Z"
  }),{
    state:"normal",loadScore:38,
    newSessionsAllowed:true,readsAllowed:false,writesAllowed:true,
    reason:"ok",sampledAt:"2027-01-02T00:00:00.000Z"
  });
});

test("Finance capacity normalization clamps invalid states and malformed values without inventing permissions", () => {
  assert.deepEqual(normalizeFinanceCapacity({
    state:"offline",loadScore:"not-a-number",newSessionsAllowed:0,readsAllowed:1,writesAllowed:"yes"
  }),{
    state:"unknown",loadScore:null,
    newSessionsAllowed:null,readsAllowed:null,writesAllowed:null,
    reason:"RESOURCE_STATE_UNAVAILABLE",sampledAt:null
  });
  assert.equal(normalizeFinanceCapacity(null).state,"unknown");
  assert.equal(normalizeFinanceCapacity(null).writesAllowed,null);
});
