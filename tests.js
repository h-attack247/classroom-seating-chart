(function () {
  "use strict";
  const U = window.SeatingUtils; const tests = [];
  function test(name, fn) { tests.push({ name: name, fn: fn }); }
  function equal(actual, expected) { if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error("Expected " + JSON.stringify(expected) + ", got " + JSON.stringify(actual)); }
  function ok(value, message) { if (!value) throw new Error(message || "Expected a truthy value"); }

  test("parses newline-separated names", function () { equal(U.parseStudentNames("Carlos Rivera\nSam Lee"), ["Carlos Rivera", "Sam Lee"]); });
  test("parses comma-separated names", function () { equal(U.parseStudentNames("Carlos Rivera, Sam Lee"), ["Carlos Rivera", "Sam Lee"]); });
  test("preserves spaces in full names", function () { equal(U.parseStudentNames("Mary Jane Watson"), ["Mary Jane Watson"]); });
  test("removes blank roster entries", function () { equal(U.parseStudentNames("  Carlos Rivera,\n, Sam Lee  "), ["Carlos Rivera", "Sam Lee"]); });
  test("detects exact duplicate names", function () { equal(U.findDuplicateNames(["Sam Lee", "Ari Kim", "Sam Lee"]), ["Sam Lee"]); });
  test("Fisher–Yates preserves every array member", function () { const result = U.fisherYates([1, 2, 3, 4], function () { return 0.2; }); equal(result.slice().sort(), [1, 2, 3, 4]); ok(result.length === 4); });
  const desks = [{ id: "a", x: 0, y: 0, w: 100, h: 60 }, { id: "b", x: 100, y: 0, w: 100, h: 60 }, { id: "c", x: 500, y: 0, w: 100, h: 60 }];
  test("validates a near rule using desk centers", function () { ok(U.validateRules(desks, { a: "Sam", b: "Ari" }, [{ firstStudent: "Sam", secondStudent: "Ari", type: "near" }], { nearMaximumDistance: 120 }).valid); });
  test("validates a far rule using desk centers", function () { ok(U.validateRules(desks, { a: "Sam", c: "Ari" }, [{ firstStudent: "Sam", secondStudent: "Ari", type: "far" }], { farMinimumDistance: 400 }).valid); });
  test("detects direct near/far rule conflict", function () { const conflicts = U.detectRuleConflicts([{ firstStudent: "Sam", secondStudent: "Ari", type: "near" }, { firstStudent: "Ari", secondStudent: "Sam", type: "far" }]); equal(conflicts.map(function (c) { return c.type; }), ["contradiction"]); });
  test("desk resizing preserves retained assignments and reports removed occupied desks", function () { const result = U.resizeDeskData([{ id: "1" }, { id: "2" }, { id: "3" }], { "1": "Sam", "3": "Ari" }, 2, function () { return "new"; }); equal(result.assignments, { "1": "Sam" }); equal(result.removedOccupied, ["Ari"]); });
  test("desk resizing appends stable empty desks", function () { let id = 2; const result = U.resizeDeskData([{ id: "1" }], { "1": "Sam" }, 3, function () { id += 1; return String(id); }); ok(result.desks.length === 3); equal(result.assignments, { "1": "Sam" }); });
  test("localStorage serialization round-trips and migrates normalized data", function () { const data = { schemaVersion: 1, selectedPeriodId: "p", periods: [{ id: "p", name: "Period 1", deskCount: 2, rosterText: "Sam Lee, Ari Kim", desks: [{ id: "d1" }, { id: "d2" }], assignments: { d1: "Sam Lee" } }] }; const checked = U.migrateAndValidateData(JSON.parse(U.serializeData(data))); ok(checked.valid); equal(checked.data.periods[0].students, ["Sam Lee", "Ari Kim"]); equal(checked.data.periods[0].assignments, { d1: "Sam Lee" }); });
  test("import validation rejects missing schema version", function () { ok(!U.migrateAndValidateData({ periods: [] }).valid); });
  test("import validation rejects a missing periods array", function () { ok(!U.migrateAndValidateData({ schemaVersion: 1 }).valid); });
  test("rule-aware shuffle preserves chart on impossible rule", function () { const period = U.normalizePeriod({ name: "X", deskCount: 2, rosterText: "Sam,Ari", desks: [{ id: "a", x: 0, y: 0 }, { id: "b", x: 20, y: 0 }], assignments: { a: "Sam", b: "Ari" }, rules: [{ firstStudent: "Sam", secondStudent: "Ari", type: "far" }], farMinimumDistance: 1000 }); const before = JSON.stringify(period.assignments); const result = U.findRuleAwareAssignment(period, 10, function () { return .3; }); ok(!result.success); ok(JSON.stringify(period.assignments) === before, "Current assignments changed on failure"); });

  const results = document.getElementById("results"); let passed = 0;
  tests.forEach(function (item) { const row = document.createElement("li"); try { item.fn(); row.textContent = "PASS — " + item.name; row.style.color = "#155446"; passed += 1; } catch (error) { row.textContent = "FAIL — " + item.name + ": " + error.message; row.style.color = "#a13d3d"; } results.appendChild(row); });
  const summary = document.getElementById("summary"); summary.textContent = passed + " of " + tests.length + " tests passed."; summary.style.fontWeight = "800"; summary.style.color = passed === tests.length ? "#155446" : "#a13d3d"; document.title = passed === tests.length ? "PASS — Seating Chart Tests" : "FAIL — Seating Chart Tests";
})();
