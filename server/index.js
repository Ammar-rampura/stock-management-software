import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "db.json");
const PORT = process.env.PORT || 4000;

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */

const SEED_STAFF = [
  { id: "s01", name: "DHANRAJ", role: "INCHARGE" },
  { id: "s02", name: "ASHISH", role: "OPERATOR" },
  { id: "s03", name: "VIJAY", role: "OPERATOR" },
  { id: "s04", name: "SONU", role: "SUPERVISOR" },
  { id: "s05", name: "ANANAD", role: "SUPERVISOR" },
  { id: "s06", name: "JAMEEL", role: "SUPERVISOR" },
  { id: "s07", name: "PANKAJ", role: "SUPERVISOR" },
  { id: "s08", name: "SANJAY", role: "LABOUR" },
  { id: "s09", name: "NANDU", role: "LABOUR" },
  { id: "s10", name: "ANTARSINGH", role: "LABOUR" },
  { id: "s11", name: "RAKESH", role: "LABOUR" },
  { id: "s12", name: "SONU", role: "LABOUR" },
  { id: "s13", name: "NEERAJ", role: "LABOUR" },
  { id: "s14", name: "MANOJ", role: "LABOUR" },
  { id: "s15", name: "JEETU", role: "LABOUR" },
];

let db = {
  fileName: "",
  uploadedAt: null,
  staff: SEED_STAFF,
  items: [], // { id, category, sku, name, expected, counted, remark, extra }
  assignments: [], // { id, staffId, category, status: 'active'|'done', startedAt, finishedAt, remark }
};

if (fs.existsSync(DB_PATH)) {
  try {
    db = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
  } catch (e) {
    console.warn("Could not read db.json — starting fresh.", e.message);
  }
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
    } catch (e) {
      console.error("Failed to save db.json:", e.message);
    }
  }, 150);
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const staffById = (id) => db.staff.find((s) => s.id === id);
const staffLabel = (id) => {
  const s = staffById(id);
  return s ? s.name + " (" + s.role + ")" : "Unknown";
};
const activeOf = (staffId) =>
  db.assignments.find((a) => a.staffId === staffId && a.status === "active");
const assignmentOf = (category) => db.assignments.find((a) => a.category === category);
const categoryExists = (category) => db.items.some((it) => it.category === category);

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

const app = express();
app.use(express.json({ limit: "25mb" }));

app.get("/api/state", (req, res) => res.json(db));

// Admin uploads today's parsed stock file. Replaces items, resets assignments.
app.post("/api/upload", (req, res) => {
  const { fileName, items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "No items received." });
  }
  db.items = items.map((it, i) => ({
    id: "i" + i,
    category: String(it.category || "").trim() || "UNCATEGORIZED",
    sku: String(it.sku || "").trim(),
    name: String(it.name || "").trim(),
    expected: Number(it.expected) || 0,
    counted: null,
    remark: "",
    extra: false,
  }));
  db.assignments = [];
  db.fileName = String(fileName || "stock-file");
  db.uploadedAt = Date.now();
  save();
  res.json({ ok: true, count: db.items.length });
});

// Staff management
app.post("/api/staff", (req, res) => {
  const { name, role } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: "Name is required." });
  const person = {
    id: "s" + Date.now(),
    name: String(name).trim().toUpperCase(),
    role: String(role || "LABOUR").trim().toUpperCase(),
  };
  db.staff.push(person);
  save();
  res.json({ ok: true, person });
});

app.delete("/api/staff/:id", (req, res) => {
  const { id } = req.params;
  if (activeOf(id)) {
    return res.status(409).json({ error: staffLabel(id) + " has an active count — finish or reset it first." });
  }
  db.staff = db.staff.filter((s) => s.id !== id);
  save();
  res.json({ ok: true });
});

// Assign a person to a category (used by both admin panel and user phone)
app.post("/api/assign", (req, res) => {
  const { staffId, category } = req.body || {};
  const person = staffById(staffId);
  if (!person) return res.status(400).json({ error: "Unknown staff member." });
  if (!categoryExists(category)) return res.status(400).json({ error: "Unknown category." });

  const busy = activeOf(staffId);
  if (busy) {
    return res.status(409).json({
      error: staffLabel(staffId) + " is already counting " + busy.category + " — it must be finished first.",
    });
  }
  const taken = assignmentOf(category);
  if (taken) {
    const who = staffLabel(taken.staffId);
    return res.status(409).json({
      error:
        taken.status === "active"
          ? category + " is already being counted by " + who + "."
          : category + " was already completed by " + who + ". Ask admin to reset it if a recount is needed.",
    });
  }
  const a = {
    id: "a" + Date.now(),
    staffId,
    category,
    status: "active",
    startedAt: Date.now(),
    finishedAt: null,
    remark: "",
  };
  db.assignments.push(a);
  save();
  res.json({ ok: true, assignment: a });
});

// Admin: remove an assignment and wipe that category's counts (fresh recount)
app.post("/api/unassign", (req, res) => {
  const { category } = req.body || {};
  db.assignments = db.assignments.filter((a) => a.category !== category);
  db.items = db.items.filter((it) => !(it.category === category && it.extra));
  db.items.forEach((it) => {
    if (it.category === category) {
      it.counted = null;
      it.remark = "";
    }
  });
  save();
  res.json({ ok: true });
});

// Admin: reopen a finished category for the same person (keeps counts)
app.post("/api/reopen", (req, res) => {
  const { category } = req.body || {};
  const a = assignmentOf(category);
  if (!a || a.status !== "done") return res.status(400).json({ error: "Nothing to reopen." });
  a.status = "active";
  a.finishedAt = null;
  save();
  res.json({ ok: true });
});

// Counter updates a line: counted quantity and/or remark
app.post("/api/count", (req, res) => {
  const { itemId, counted, remark } = req.body || {};
  const it = db.items.find((x) => x.id === itemId);
  if (!it) return res.status(400).json({ error: "Unknown item." });
  const a = assignmentOf(it.category);
  if (!a || a.status !== "active") {
    return res.status(409).json({ error: "No active count for " + it.category + "." });
  }
  if (counted !== undefined) {
    if (counted === null || counted === "") it.counted = null;
    else {
      const n = Number(counted);
      if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: "Invalid quantity." });
      it.counted = Math.round(n * 1000) / 1000;
    }
  }
  if (remark !== undefined) it.remark = String(remark).slice(0, 300);
  save();
  res.json({ ok: true, item: it });
});

// Counter logs an item found on the floor that's not in the file
app.post("/api/extra", (req, res) => {
  const { category, sku, name, qty, remark } = req.body || {};
  const a = assignmentOf(category);
  if (!a || a.status !== "active") {
    return res.status(409).json({ error: "No active count for this category." });
  }
  if (!String(sku || "").trim() && !String(name || "").trim()) {
    return res.status(400).json({ error: "Give at least a code or a name." });
  }
  const it = {
    id: "x" + Date.now(),
    category,
    sku: String(sku || "—").trim() || "—",
    name: String(name || "").trim(),
    expected: 0,
    counted: Math.max(0, Math.round((Number(qty) || 0) * 1000) / 1000),
    remark: String(remark || "").slice(0, 300),
    extra: true,
  };
  db.items.push(it);
  save();
  res.json({ ok: true, item: it });
});

// Counter finishes the category
app.post("/api/finish", (req, res) => {
  const { category, remark } = req.body || {};
  const a = assignmentOf(category);
  if (!a || a.status !== "active") return res.status(400).json({ error: "No active count to finish." });
  a.status = "done";
  a.finishedAt = Date.now();
  a.remark = String(remark || "").slice(0, 500);
  save();
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Static frontend (after `npm run build`)                             */
/* ------------------------------------------------------------------ */

const DIST = path.join(__dirname, "..", "dist");
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(DIST, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log("\n  Stock Count server running on port " + PORT);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) {
        console.log("  Phones on the same Wi-Fi can reach it via http://" + net.address);
      }
    }
  }
  console.log("");
});
