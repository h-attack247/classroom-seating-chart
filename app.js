(function () {
  "use strict";

  const STORAGE_KEY = "classroom-seating-chart-v1";
  const SCHEMA_VERSION = 1;
  const DEFAULTS = { deskWidth: 112, deskHeight: 66, gridSize: 20, farMinimumDistance: 180, nearMaximumDistance: 280 };

  function makeId(prefix) {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return prefix + "-" + crypto.randomUUID();
    return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function parseStudentNames(raw) {
    if (typeof raw !== "string") return [];
    return raw.split(/[\n,]/).map(function (name) { return name.trim(); }).filter(Boolean);
  }

  function findDuplicateNames(names) {
    const seen = new Set();
    const duplicates = new Set();
    (Array.isArray(names) ? names : []).forEach(function (name) {
      if (seen.has(name)) duplicates.add(name); else seen.add(name);
    });
    return Array.from(duplicates);
  }

  function fisherYates(array, randomFn) {
    const result = Array.isArray(array) ? array.slice() : [];
    const random = typeof randomFn === "function" ? randomFn : Math.random;
    for (let index = result.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      const temp = result[index]; result[index] = result[swapIndex]; result[swapIndex] = temp;
    }
    return result;
  }

  function deskCenter(desk) {
    return { x: Number(desk.x || 0) + Number(desk.w || DEFAULTS.deskWidth) / 2, y: Number(desk.y || 0) + Number(desk.h || DEFAULTS.deskHeight) / 2 };
  }

  function centerDistance(deskA, deskB) {
    const a = deskCenter(deskA); const b = deskCenter(deskB);
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function canonicalPair(first, second) { return [first, second].sort().join("\u0000"); }

  function detectRuleConflicts(rules) {
    const found = [];
    const byPair = new Map();
    (Array.isArray(rules) ? rules : []).forEach(function (rule) {
      if (!rule || !rule.firstStudent || !rule.secondStudent) return;
      const pair = canonicalPair(rule.firstStudent, rule.secondStudent);
      if (rule.firstStudent === rule.secondStudent) found.push({ type: "self", rule: rule });
      if (byPair.has(pair)) {
        const prior = byPair.get(pair);
        found.push({ type: prior.type === rule.type ? "duplicate" : "contradiction", rule: rule, prior: prior });
      } else byPair.set(pair, rule);
    });
    return found;
  }

  function validateRules(desks, assignments, rules, thresholds) {
    const deskByStudent = new Map();
    (Array.isArray(desks) ? desks : []).forEach(function (desk) {
      const student = assignments && assignments[desk.id];
      if (student) deskByStudent.set(student, desk);
    });
    const limits = Object.assign({}, DEFAULTS, thresholds || {});
    const failures = [];
    (Array.isArray(rules) ? rules : []).forEach(function (rule) {
      const firstDesk = deskByStudent.get(rule.firstStudent); const secondDesk = deskByStudent.get(rule.secondStudent);
      if (!firstDesk || !secondDesk) {
        failures.push({ rule: rule, reason: "one or both students are unassigned" }); return;
      }
      const distance = centerDistance(firstDesk, secondDesk);
      if (rule.type === "near" && distance > limits.nearMaximumDistance) failures.push({ rule: rule, reason: "distance " + Math.round(distance) + " exceeds near limit" });
      if (rule.type === "far" && distance < limits.farMinimumDistance) failures.push({ rule: rule, reason: "distance " + Math.round(distance) + " is below far limit" });
    });
    return { valid: failures.length === 0, failures: failures };
  }

  function resizeDeskData(desks, assignments, requestedCount, idFactory) {
    const count = Math.max(0, Math.min(60, Math.floor(Number(requestedCount) || 0)));
    const nextDesks = (Array.isArray(desks) ? desks : []).slice(0, count).map(function (desk) { return Object.assign({}, desk); });
    const nextAssignments = {};
    nextDesks.forEach(function (desk) { if (assignments && assignments[desk.id]) nextAssignments[desk.id] = assignments[desk.id]; });
    const createId = idFactory || function () { return makeId("desk"); };
    while (nextDesks.length < count) {
      const index = nextDesks.length;
      nextDesks.push({ id: createId(), x: (index % 6) * 130, y: Math.floor(index / 6) * 85, w: DEFAULTS.deskWidth, h: DEFAULTS.deskHeight, podNumber: null });
    }
    const removedOccupied = (Array.isArray(desks) ? desks : []).slice(count).filter(function (desk) { return Boolean(assignments && assignments[desk.id]); }).map(function (desk) { return assignments[desk.id]; });
    return { desks: nextDesks, assignments: nextAssignments, removedOccupied: removedOccupied };
  }

  function normalizePeriod(source) {
    const period = source && typeof source === "object" ? source : {};
    const parsed = parseStudentNames(typeof period.rosterText === "string" ? period.rosterText : "");
    const count = Math.max(1, Math.min(60, Number.isFinite(Number(period.deskCount)) ? Math.floor(Number(period.deskCount)) : Math.max(1, Array.isArray(period.desks) ? period.desks.length : 24)));
    const resize = resizeDeskData(Array.isArray(period.desks) ? period.desks.filter(function (d) { return d && typeof d.id === "string"; }) : [], period.assignments || {}, count);
    return {
      id: typeof period.id === "string" ? period.id : makeId("period"),
      name: typeof period.name === "string" && period.name.trim() ? period.name.trim().slice(0, 80) : "Untitled period",
      deskCount: count, rosterText: typeof period.rosterText === "string" ? period.rosterText : "", students: parsed,
      desks: resize.desks.map(function (desk) { return { id: desk.id, x: Number(desk.x) || 0, y: Number(desk.y) || 0, w: Math.max(48, Number(desk.w) || DEFAULTS.deskWidth), h: Math.max(34, Number(desk.h) || DEFAULTS.deskHeight), podNumber: Number.isInteger(desk.podNumber) ? desk.podNumber : null }; }),
      assignments: resize.assignments, selectedLayout: ["rows", "pairs", "pods", "horseshoe", "manual"].includes(period.selectedLayout) ? period.selectedLayout : "manual",
      orientation: ["top", "bottom", "left", "right"].includes(period.orientation) ? period.orientation : "top",
      snapToGrid: Boolean(period.snapToGrid), gridSize: Math.max(5, Math.min(80, Number(period.gridSize) || DEFAULTS.gridSize)),
      showPodLabels: Boolean(period.showPodLabels), layoutLocked: Boolean(period.layoutLocked),
      rules: Array.isArray(period.rules) ? period.rules.filter(function (r) { return r && typeof r.firstStudent === "string" && typeof r.secondStudent === "string" && (r.type === "near" || r.type === "far"); }).map(function (r) { return { id: typeof r.id === "string" ? r.id : makeId("rule"), firstStudent: r.firstStudent, secondStudent: r.secondStudent, type: r.type }; }) : [],
      farMinimumDistance: Math.max(20, Number(period.farMinimumDistance) || DEFAULTS.farMinimumDistance), nearMaximumDistance: Math.max(20, Number(period.nearMaximumDistance) || DEFAULTS.nearMaximumDistance),
      lastUpdated: typeof period.lastUpdated === "string" ? period.lastUpdated : new Date().toISOString()
    };
  }

  function migrateAndValidateData(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return { valid: false, error: "Backup must be a JSON object." };
    const version = Number(input.schemaVersion || input.version);
    if (version !== SCHEMA_VERSION) return { valid: false, error: "Unsupported schema version: " + (version || "missing") + "." };
    if (!Array.isArray(input.periods)) return { valid: false, error: "Backup is missing its periods list." };
    if (input.periods.length > 200) return { valid: false, error: "Backup contains too many periods." };
    const periods = input.periods.map(normalizePeriod);
    const ids = new Set();
    for (let i = 0; i < periods.length; i += 1) {
      if (ids.has(periods[i].id)) periods[i].id = makeId("period");
      ids.add(periods[i].id);
    }
    const selected = periods.some(function (p) { return p.id === input.selectedPeriodId; }) ? input.selectedPeriodId : (periods[0] ? periods[0].id : null);
    return { valid: true, data: { schemaVersion: SCHEMA_VERSION, periods: periods, selectedPeriodId: selected } };
  }

  function serializeData(data) {
    return JSON.stringify({ schemaVersion: SCHEMA_VERSION, periods: data.periods, selectedPeriodId: data.selectedPeriodId });
  }

  function findRuleAwareAssignment(period, attempts, randomFn) {
    const values = period.students.slice();
    while (values.length < period.desks.length) values.push(null);
    const conflicts = detectRuleConflicts(period.rules);
    if (conflicts.length) return { success: false, reason: "The active rules contain a direct conflict." };
    const activeRules = period.rules.filter(function (rule) { return period.students.includes(rule.firstStudent) && period.students.includes(rule.secondStudent); });
    const tries = Math.max(1, attempts || 2500);
    for (let attempt = 0; attempt < tries; attempt += 1) {
      const candidate = fisherYates(values, randomFn);
      const assignments = {};
      period.desks.forEach(function (desk, index) { if (candidate[index]) assignments[desk.id] = candidate[index]; });
      const check = validateRules(period.desks, assignments, activeRules, period);
      if (check.valid) return { success: true, assignments: assignments, attempts: attempt + 1 };
    }
    return { success: false, reason: "No valid arrangement was found after " + tries + " attempts.", failures: validateRules(period.desks, period.assignments, activeRules, period).failures };
  }

  const Utils = { parseStudentNames, findDuplicateNames, fisherYates, deskCenter, centerDistance, detectRuleConflicts, validateRules, resizeDeskData, normalizePeriod, migrateAndValidateData, serializeData, findRuleAwareAssignment };
  if (typeof window !== "undefined") window.SeatingUtils = Utils;
  if (typeof document === "undefined" || !document.getElementById("workspace")) return;

  const el = {};
  ["saveStatus", "saveBtn", "message", "periodSelect", "addPeriodBtn", "renamePeriodBtn", "deletePeriodBtn", "exportBtn", "importInput", "printBtn", "welcome", "welcomeCreateBtn", "workspace", "rosterInput", "rosterWarning", "deskCount", "applyDeskCountBtn", "assignRosterBtn", "shuffleBtn", "clearPodsBtn", "orientationSelect", "snapToggle", "gridSize", "podLabelsToggle", "lockToggle", "ruleStudentA", "ruleStudentB", "ruleType", "addRuleBtn", "rulesList", "nearThreshold", "farThreshold", "chartTitle", "chartMeta", "lockBadge", "room", "deskLayer", "unassignedList", "printPeriodName", "printOrientation", "nameDialog", "nameDialogForm", "nameDialogTitle", "periodNameInput", "nameDialogConfirm", "nameDialogCancel"].forEach(function (id) { el[id] = document.getElementById(id); });

  let state = { schemaVersion: SCHEMA_VERSION, periods: [], selectedPeriodId: null };
  let storageAvailable = true; let saveTimer = null; let messageTimer = null; let selectedDeskId = null; let selectedStudent = null; let dialogMode = "create";

  function currentPeriod() { return state.periods.find(function (p) { return p.id === state.selectedPeriodId; }) || null; }
  function touch(period) { if (period) period.lastUpdated = new Date().toISOString(); scheduleSave(); }
  function showMessage(text, type, sticky) {
    clearTimeout(messageTimer); el.message.textContent = text; el.message.className = "message" + (type ? " " + type : ""); el.message.hidden = false;
    if (!sticky) messageTimer = setTimeout(function () { el.message.hidden = true; }, 5500);
  }
  function safeLoad() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return;
      const checked = migrateAndValidateData(JSON.parse(raw));
      if (checked.valid) state = checked.data; else showMessage("Saved data could not be used: " + checked.error, "warning", true);
    } catch (error) { storageAvailable = false; showMessage("Browser storage is unavailable or contains damaged data. You can still use the app, but changes may not persist.", "warning", true); }
  }
  function saveNow(confirmVisible) {
    clearTimeout(saveTimer); saveTimer = null;
    if (!storageAvailable) { el.saveStatus.textContent = "Not saved"; if (confirmVisible) showMessage("Browser storage is unavailable. Export a backup to keep your work.", "error"); return false; }
    try { localStorage.setItem(STORAGE_KEY, serializeData(state)); el.saveStatus.textContent = "Saved"; if (confirmVisible) showMessage("All periods saved in this browser."); return true; }
    catch (error) { storageAvailable = false; el.saveStatus.textContent = "Not saved"; showMessage("Could not save in this browser. Export a backup to keep your work.", "error", true); return false; }
  }
  function scheduleSave() { el.saveStatus.textContent = "Saving…"; clearTimeout(saveTimer); saveTimer = setTimeout(function () { saveNow(false); }, 180); }

  function createPeriod(name) {
    const period = normalizePeriod({ id: makeId("period"), name: name, deskCount: 24, rosterText: "", desks: [], assignments: {}, selectedLayout: "rows", orientation: "top" });
    state.periods.push(period); state.selectedPeriodId = period.id; applyLayout(period, "rows", false); touch(period); render(); showMessage("Created “" + period.name + "”.");
  }

  function option(select, value, text) { const item = document.createElement("option"); item.value = value; item.textContent = text; select.appendChild(item); }
  function fillStudentSelect(select, students) { select.replaceChildren(); option(select, "", "Select a student"); students.forEach(function (student) { option(select, student, student); }); }
  function unassignedStudents(period) {
    const assigned = new Set(Object.values(period.assignments));
    return period.students.filter(function (student) { return !assigned.has(student); });
  }

  function render() {
    const period = currentPeriod();
    el.periodSelect.replaceChildren(); state.periods.forEach(function (p) { option(el.periodSelect, p.id, p.name); });
    el.periodSelect.value = state.selectedPeriodId || "";
    const has = Boolean(period); el.welcome.hidden = has; el.workspace.hidden = !has;
    [el.renamePeriodBtn, el.deletePeriodBtn, el.printBtn].forEach(function (button) { button.disabled = !has; });
    if (!period) return;
    el.rosterInput.value = period.rosterText; el.deskCount.value = period.deskCount; el.orientationSelect.value = period.orientation;
    el.snapToggle.checked = period.snapToGrid; el.gridSize.value = period.gridSize; el.podLabelsToggle.checked = period.showPodLabels; el.lockToggle.checked = period.layoutLocked;
    el.nearThreshold.value = period.nearMaximumDistance; el.farThreshold.value = period.farMinimumDistance;
    const duplicates = findDuplicateNames(period.students); el.rosterWarning.hidden = duplicates.length === 0; el.rosterWarning.textContent = duplicates.length ? "Duplicate names must be made unique: " + duplicates.join(", ") : "";
    fillStudentSelect(el.ruleStudentA, period.students); fillStudentSelect(el.ruleStudentB, period.students);
    el.chartTitle.textContent = period.name; el.printPeriodName.textContent = period.name;
    const occupied = Object.keys(period.assignments).length; const unassigned = unassignedStudents(period).length;
    el.chartMeta.textContent = period.deskCount + " desks · " + occupied + " assigned" + (unassigned ? " · " + unassigned + " unassigned" : "");
    el.lockBadge.textContent = period.layoutLocked ? "Layout locked" : "Layout unlocked";
    el.printOrientation.textContent = { top: "Front at top", bottom: "Front at bottom", left: "Front at left", right: "Front at right" }[period.orientation];
    el.room.className = "room orientation-" + period.orientation;
    renderDesks(period); renderUnassigned(period); renderRules(period);
  }

  function renderDesks(period) {
    el.deskLayer.replaceChildren();
    period.desks.forEach(function (desk, index) {
      const student = period.assignments[desk.id]; const node = document.createElement("div");
      node.className = "desk" + (student ? "" : " empty") + (period.layoutLocked ? " locked" : "") + (selectedDeskId === desk.id ? " selected" : "");
      node.style.left = desk.x + "px"; node.style.top = desk.y + "px"; node.style.width = desk.w + "px"; node.style.height = desk.h + "px";
      node.dataset.deskId = desk.id; node.tabIndex = 0; node.setAttribute("role", "button"); node.setAttribute("aria-label", student ? "Desk " + (index + 1) + ", " + student : "Empty desk " + (index + 1));
      const number = document.createElement("span"); number.className = "desk-number"; number.textContent = String(index + 1); node.appendChild(number);
      if (desk.podNumber && period.showPodLabels) { const pod = document.createElement("span"); pod.className = "pod-label"; pod.textContent = "Pod " + desk.podNumber; node.appendChild(pod); }
      const name = document.createElement("span"); name.className = "student-name"; name.textContent = student || "Empty desk"; if (student) name.title = student; node.appendChild(name);
      if (student) { const clear = document.createElement("button"); clear.type = "button"; clear.className = "clear-seat no-print"; clear.textContent = "×"; clear.title = "Clear " + student + " from this desk"; clear.setAttribute("aria-label", "Clear " + student + " from desk"); clear.style.cssText = "position:absolute;bottom:2px;right:3px;padding:0 .25rem;border:0;background:transparent;color:#6b3a3a"; clear.addEventListener("pointerdown", function (event) { event.stopPropagation(); }); clear.addEventListener("click", function (event) { event.stopPropagation(); delete period.assignments[desk.id]; selectedDeskId = null; touch(period); render(); showMessage(student + " moved to the unassigned list."); }); node.appendChild(clear); }
      node.addEventListener("click", function () { handleDeskSelection(period, desk); });
      node.addEventListener("keydown", function (event) { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleDeskSelection(period, desk); } if ((event.key === "Delete" || event.key === "Backspace") && period.assignments[desk.id]) { event.preventDefault(); delete period.assignments[desk.id]; touch(period); render(); } });
      node.addEventListener("pointerdown", function (event) { beginDrag(event, period, desk, node); });
      el.deskLayer.appendChild(node);
    });
    requestAnimationFrame(function () { clampAllDesks(period, false); });
  }

  function handleDeskSelection(period, desk) {
    if (selectedStudent) {
      if (period.assignments[desk.id]) { showMessage("Choose an empty desk for " + selectedStudent + ". To swap occupied desks, select one desk and then another.", "warning"); return; }
      period.assignments[desk.id] = selectedStudent; selectedStudent = null; touch(period); render(); showMessage("Student assigned to the empty desk."); return;
    }
    if (!selectedDeskId) { selectedDeskId = desk.id; renderDesks(period); return; }
    if (selectedDeskId === desk.id) { selectedDeskId = null; renderDesks(period); return; }
    const first = period.assignments[selectedDeskId]; const second = period.assignments[desk.id];
    if (first) period.assignments[desk.id] = first; else delete period.assignments[desk.id];
    if (second) period.assignments[selectedDeskId] = second; else delete period.assignments[selectedDeskId];
    selectedDeskId = null; touch(period); render(); showMessage("Desk assignments updated.");
  }

  function beginDrag(event, period, desk, node) {
    if (period.layoutLocked || event.button > 0 || event.target.tagName === "BUTTON") return;
    event.preventDefault(); node.setPointerCapture(event.pointerId); node.classList.add("dragging");
    const startX = event.clientX; const startY = event.clientY; const originalX = desk.x; const originalY = desk.y; let moved = false;
    function onMove(moveEvent) {
      const dx = moveEvent.clientX - startX; const dy = moveEvent.clientY - startY; if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      const maxX = Math.max(0, el.deskLayer.clientWidth - desk.w); const maxY = Math.max(0, el.deskLayer.clientHeight - desk.h);
      desk.x = Math.max(0, Math.min(maxX, originalX + dx)); desk.y = Math.max(0, Math.min(maxY, originalY + dy));
      node.style.left = desk.x + "px"; node.style.top = desk.y + "px";
    }
    function onEnd() {
      node.removeEventListener("pointermove", onMove); node.removeEventListener("pointerup", onEnd); node.removeEventListener("pointercancel", onEnd); node.classList.remove("dragging");
      if (moved) { if (period.snapToGrid) { desk.x = Math.round(desk.x / period.gridSize) * period.gridSize; desk.y = Math.round(desk.y / period.gridSize) * period.gridSize; clampDesk(desk); } period.selectedLayout = "manual"; touch(period); renderDesks(period); }
    }
    node.addEventListener("pointermove", onMove); node.addEventListener("pointerup", onEnd); node.addEventListener("pointercancel", onEnd);
  }

  function clampDesk(desk) { desk.x = Math.max(0, Math.min(Math.max(0, el.deskLayer.clientWidth - desk.w), desk.x)); desk.y = Math.max(0, Math.min(Math.max(0, el.deskLayer.clientHeight - desk.h), desk.y)); }
  function clampAllDesks(period, save) { if (!period || !el.deskLayer.clientWidth) return; let changed = false; period.desks.forEach(function (desk) { const x = desk.x; const y = desk.y; clampDesk(desk); if (x !== desk.x || y !== desk.y) changed = true; }); if (changed) { renderDesks(period); if (save) touch(period); } }

  function renderUnassigned(period) {
    el.unassignedList.replaceChildren(); const list = unassignedStudents(period);
    if (!list.length) { const note = document.createElement("span"); note.className = "empty-note"; note.textContent = "Everyone is assigned."; el.unassignedList.appendChild(note); return; }
    list.forEach(function (student) { const chip = document.createElement("button"); chip.className = "student-chip" + (selectedStudent === student ? " selected" : ""); chip.textContent = student; chip.title = student; chip.addEventListener("click", function () { selectedStudent = selectedStudent === student ? null : student; selectedDeskId = null; render(); }); el.unassignedList.appendChild(chip); });
  }

  function renderRules(period) {
    el.rulesList.replaceChildren();
    period.rules.forEach(function (rule) { const item = document.createElement("li"); item.className = "rule-item"; const text = document.createElement("span"); text.textContent = rule.firstStudent + (rule.type === "near" ? " near " : " far from ") + rule.secondStudent; const remove = document.createElement("button"); remove.textContent = "Remove"; remove.setAttribute("aria-label", "Remove rule for " + rule.firstStudent + " and " + rule.secondStudent); remove.addEventListener("click", function () { period.rules = period.rules.filter(function (r) { return r.id !== rule.id; }); touch(period); renderRules(period); showMessage("Seating rule removed."); }); item.append(text, remove); el.rulesList.appendChild(item); });
    if (!period.rules.length) { const empty = document.createElement("li"); empty.className = "empty-note"; empty.textContent = "No active rules."; el.rulesList.appendChild(empty); }
  }

  function layoutMetrics(count, width, height, preferredCols) {
    const cols = Math.max(1, Math.min(count, preferredCols || Math.ceil(Math.sqrt(count * width / Math.max(1, height))))); const rows = Math.ceil(count / cols); const gap = 12;
    return { cols: cols, rows: rows, gap: gap, w: Math.max(48, Math.min(DEFAULTS.deskWidth, (width - gap * (cols - 1)) / cols)), h: Math.max(34, Math.min(DEFAULTS.deskHeight, (height - gap * (rows - 1)) / rows)) };
  }
  function applyLayout(period, type, announce) {
    const width = el.deskLayer.clientWidth || 900; const height = el.deskLayer.clientHeight || 620; const count = period.desks.length; if (!count) return;
    if (type === "rows") {
      const m = layoutMetrics(count, width, height); period.desks.forEach(function (desk, i) { const col = i % m.cols; const row = Math.floor(i / m.cols); desk.w = m.w; desk.h = m.h; desk.x = col * ((width - m.w) / Math.max(1, m.cols - 1)); desk.y = row * ((height - m.h) / Math.max(1, m.rows - 1)); desk.podNumber = null; }); period.showPodLabels = false;
    } else if (type === "pairs") {
      let cols = Math.max(2, Math.ceil(Math.sqrt(count * width / height))); if (cols % 2) cols += 1; cols = Math.min(cols, count); const m = layoutMetrics(count, width, height, cols); const baseGap = Math.max(6, Math.min(14, (width - m.w * m.cols) / Math.max(1, m.cols - 1))); const pairGap = baseGap * 2.2; const total = m.w * m.cols + baseGap * Math.floor(m.cols / 2) + pairGap * Math.floor((m.cols - 1) / 2); const scale = Math.min(1, width / total); const w = Math.max(44, m.w * scale); const gapA = baseGap * scale; const gapB = pairGap * scale; period.desks.forEach(function (desk, i) { const col = i % m.cols; const row = Math.floor(i / m.cols); desk.w = w; desk.h = m.h; desk.x = col * w + Math.floor(col / 2) * gapA + Math.floor((col + 1) / 2) * gapB; desk.y = row * ((height - m.h) / Math.max(1, m.rows - 1)); desk.podNumber = null; }); period.showPodLabels = false;
    } else if (type === "pods") {
      const podCount = Math.ceil(count / 4); const podCols = Math.ceil(Math.sqrt(podCount * width / height)); const podRows = Math.ceil(podCount / podCols); const cellW = width / podCols; const cellH = height / podRows; const w = Math.max(42, Math.min(88, (cellW - 16) / 2)); const h = Math.max(32, Math.min(54, (cellH - 16) / 2)); period.desks.forEach(function (desk, i) { const podIndex = Math.floor(i / 4); const inPod = i % 4; const pc = podIndex % podCols; const pr = Math.floor(podIndex / podCols); desk.w = w; desk.h = h; desk.x = pc * cellW + (cellW - 2 * w - 6) / 2 + (inPod % 2) * (w + 6); desk.y = pr * cellH + (cellH - 2 * h - 6) / 2 + Math.floor(inPod / 2) * (h + 6); desk.podNumber = podIndex + 1; }); period.showPodLabels = true;
    } else if (type === "horseshoe") {
      const bottomCount = Math.max(1, Math.round(count * width / (width + 2 * height))); const remaining = count - bottomCount; const leftCount = Math.ceil(remaining / 2); const rightCount = Math.floor(remaining / 2);
      const w = Math.max(26, Math.min(90, width / Math.max(2, bottomCount + 1) * .78)); const h = Math.max(22, Math.min(54, height / Math.max(2, Math.max(leftCount, rightCount) - 1) * .78)); const points = [];
      for (let i = 0; i < leftCount && points.length < count; i += 1) points.push({ x: 0, y: i * (height - h) / Math.max(1, leftCount - 1) });
      for (let i = 1; i <= bottomCount && points.length < count; i += 1) points.push({ x: i * (width - w) / (bottomCount + 1), y: height - h });
      for (let i = rightCount - 1; i >= 0 && points.length < count; i -= 1) points.push({ x: width - w, y: i * (height - h) / Math.max(1, rightCount - 1) });
      period.desks.forEach(function (desk, i) { desk.w = w; desk.h = h; desk.x = points[i].x; desk.y = points[i].y; desk.podNumber = null; }); period.showPodLabels = false;
    }
    period.selectedLayout = type; if (announce !== false) { touch(period); render(); showMessage((type === "horseshoe" ? "Horseshoe" : type.charAt(0).toUpperCase() + type.slice(1)) + " layout applied. Student assignments were preserved."); }
  }

  function openNameDialog(mode) { dialogMode = mode; const period = currentPeriod(); el.nameDialogTitle.textContent = mode === "create" ? "Create class period" : "Rename class period"; el.nameDialogConfirm.textContent = mode === "create" ? "Create" : "Rename"; el.periodNameInput.value = mode === "rename" && period ? period.name : ""; el.nameDialog.showModal(); setTimeout(function () { el.periodNameInput.focus(); }, 0); }

  el.nameDialogForm.addEventListener("submit", function (event) { event.preventDefault(); const name = el.periodNameInput.value.trim(); if (!name) return; if (dialogMode === "create") createPeriod(name); else { const period = currentPeriod(); period.name = name.slice(0, 80); touch(period); render(); showMessage("Period renamed."); } el.nameDialog.close(); });
  el.nameDialogCancel.addEventListener("click", function () { el.nameDialog.close(); });
  el.welcomeCreateBtn.addEventListener("click", function () { openNameDialog("create"); }); el.addPeriodBtn.addEventListener("click", function () { openNameDialog("create"); }); el.renamePeriodBtn.addEventListener("click", function () { openNameDialog("rename"); });
  el.deletePeriodBtn.addEventListener("click", function () { const period = currentPeriod(); if (!period || !confirm("Delete “" + period.name + "”? This cannot be undone unless you exported a backup.")) return; state.periods = state.periods.filter(function (p) { return p.id !== period.id; }); state.selectedPeriodId = state.periods[0] ? state.periods[0].id : null; saveNow(false); render(); showMessage("Period deleted."); });
  el.periodSelect.addEventListener("change", function () { state.selectedPeriodId = el.periodSelect.value; selectedDeskId = null; selectedStudent = null; scheduleSave(); render(); }); el.saveBtn.addEventListener("click", function () { saveNow(true); });

  el.rosterInput.addEventListener("input", function () { const period = currentPeriod(); period.rosterText = el.rosterInput.value; period.students = parseStudentNames(period.rosterText); touch(period); const duplicates = findDuplicateNames(period.students); el.rosterWarning.hidden = !duplicates.length; el.rosterWarning.textContent = duplicates.length ? "Duplicate names must be made unique: " + duplicates.join(", ") : ""; });
  el.rosterInput.addEventListener("change", render);
  el.applyDeskCountBtn.addEventListener("click", function () { const period = currentPeriod(); const count = Math.floor(Number(el.deskCount.value)); if (!Number.isInteger(count) || count < 1 || count > 60) { showMessage("Enter a desk count from 1 to 60.", "error"); return; } if (count < period.students.length && !confirm("There are " + period.students.length + " roster names but only " + count + " desks. Some students will remain unassigned. Continue?")) { el.deskCount.value = period.deskCount; return; } const preview = resizeDeskData(period.desks, period.assignments, count); if (preview.removedOccupied.length && !confirm("Removing these desks will unassign: " + preview.removedOccupied.join(", ") + ". Continue?")) { el.deskCount.value = period.deskCount; return; } period.deskCount = count; period.desks = preview.desks; period.assignments = preview.assignments; applyLayout(period, period.selectedLayout === "manual" ? "rows" : period.selectedLayout, false); touch(period); render(); showMessage("Desk count updated. Empty desks remain visible."); });
  el.assignRosterBtn.addEventListener("click", function () { const period = currentPeriod(); const duplicates = findDuplicateNames(period.students); if (duplicates.length) { showMessage("Make duplicate student names unique before assigning: " + duplicates.join(", "), "error"); return; } if (period.students.length > period.desks.length) { showMessage("This roster has " + period.students.length + " students but only " + period.desks.length + " desks. Add desks before assigning everyone.", "error", true); return; } const valid = new Set(period.students); const kept = {}; const already = new Set(); period.desks.forEach(function (desk) { const student = period.assignments[desk.id]; if (valid.has(student) && !already.has(student)) { kept[desk.id] = student; already.add(student); } }); const remaining = period.students.filter(function (student) { return !already.has(student); }); period.desks.forEach(function (desk) { if (!kept[desk.id] && remaining.length) kept[desk.id] = remaining.shift(); }); period.assignments = kept; touch(period); render(); showMessage("Roster assigned. Extra physical desks are still shown as empty."); });
  el.shuffleBtn.addEventListener("click", function () { const period = currentPeriod(); if (findDuplicateNames(period.students).length) { showMessage("Make duplicate student names unique before shuffling.", "error"); return; } if (period.students.length > period.desks.length) { showMessage("There are not enough desks to assign every student.", "error"); return; } const result = findRuleAwareAssignment(period, 4000); if (!result.success) { const details = result.failures && result.failures.length ? " Current failures: " + result.failures.map(function (f) { return f.rule.firstStudent + " / " + f.rule.secondStudent; }).join(", ") + "." : ""; showMessage(result.reason + details + " The current seating chart was preserved.", "error", true); return; } period.assignments = result.assignments; touch(period); saveNow(false); render(); showMessage("Assignments shuffled and saved after satisfying all active rules."); });

  document.querySelectorAll("[data-layout]").forEach(function (button) { button.addEventListener("click", function () { applyLayout(currentPeriod(), button.dataset.layout, true); }); });
  el.clearPodsBtn.addEventListener("click", function () { const period = currentPeriod(); period.desks.forEach(function (desk) { desk.podNumber = null; }); period.showPodLabels = false; touch(period); render(); showMessage("Pod groups cleared. Desk positions did not change."); });
  el.orientationSelect.addEventListener("change", function () { const period = currentPeriod(); period.orientation = el.orientationSelect.value; touch(period); render(); });
  el.snapToggle.addEventListener("change", function () { const period = currentPeriod(); period.snapToGrid = el.snapToggle.checked; touch(period); }); el.gridSize.addEventListener("change", function () { const period = currentPeriod(); period.gridSize = Math.max(5, Math.min(80, Number(el.gridSize.value) || 20)); touch(period); render(); });
  el.podLabelsToggle.addEventListener("change", function () { const period = currentPeriod(); period.showPodLabels = el.podLabelsToggle.checked; touch(period); renderDesks(period); }); el.lockToggle.addEventListener("change", function () { const period = currentPeriod(); period.layoutLocked = el.lockToggle.checked; touch(period); render(); });
  el.nearThreshold.addEventListener("change", function () { const p = currentPeriod(); p.nearMaximumDistance = Math.max(20, Number(el.nearThreshold.value) || DEFAULTS.nearMaximumDistance); touch(p); render(); }); el.farThreshold.addEventListener("change", function () { const p = currentPeriod(); p.farMinimumDistance = Math.max(20, Number(el.farThreshold.value) || DEFAULTS.farMinimumDistance); touch(p); render(); });
  el.addRuleBtn.addEventListener("click", function () { const period = currentPeriod(); const first = el.ruleStudentA.value; const second = el.ruleStudentB.value; const type = el.ruleType.value; if (!first || !second) { showMessage("Select two students for the rule.", "error"); return; } if (first === second) { showMessage("A student cannot be paired with themselves.", "error"); return; } const pair = canonicalPair(first, second); const existing = period.rules.find(function (r) { return canonicalPair(r.firstStudent, r.secondStudent) === pair; }); if (existing) { showMessage(existing.type === type ? "That rule already exists." : "Rule conflict: this pair already has the opposite rule.", "error"); return; } period.rules.push({ id: makeId("rule"), firstStudent: first, secondStudent: second, type: type }); touch(period); renderRules(period); showMessage("Seating rule added."); });

  el.exportBtn.addEventListener("click", function () { saveNow(false); const blob = new Blob([serializeData(state)], { type: "application/json" }); const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "classroom-seating-backup-" + new Date().toISOString().slice(0, 10) + ".json"; document.body.appendChild(link); link.click(); link.remove(); setTimeout(function () { URL.revokeObjectURL(link.href); }, 0); showMessage("Backup exported."); });
  el.importInput.addEventListener("change", function () { const file = el.importInput.files && el.importInput.files[0]; el.importInput.value = ""; if (!file) return; const reader = new FileReader(); reader.onerror = function () { showMessage("The backup file could not be read.", "error"); }; reader.onload = function () { try { const checked = migrateAndValidateData(JSON.parse(String(reader.result))); if (!checked.valid) { showMessage("Import rejected: " + checked.error, "error", true); return; } if (state.periods.length && !confirm("Importing will replace all current periods in this browser. Continue?")) return; state = checked.data; saveNow(false); render(); showMessage("Backup imported and saved."); } catch (error) { showMessage("Import rejected: the file is not valid JSON.", "error", true); } }; reader.readAsText(file); });
  el.printBtn.addEventListener("click", function () { window.print(); });
  window.addEventListener("resize", function () { const period = currentPeriod(); if (period) clampAllDesks(period, true); });
  window.addEventListener("beforeunload", function () { if (saveTimer) saveNow(false); });

  safeLoad(); render();
})();
