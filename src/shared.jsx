import React from "react";
import {
  CheckCircle2, AlertTriangle, ArrowUpCircle, PackageX, PackagePlus, Boxes,
} from "lucide-react";

/* ---------------- status ---------------- */

export const round3 = (n) => Math.round(Number(n) * 1000) / 1000;

export const statusOf = (it) => {
  if (it.extra) return "extra";
  if (it.counted === null || it.counted === undefined) return "uncounted";
  const d = it.counted - it.expected;
  if (Math.abs(d) < 0.0005) return "match";
  return d < 0 ? "short" : "over";
};

export const diffOf = (it) =>
  it.counted === null || it.counted === undefined
    ? null
    : round3(it.counted - (it.extra ? 0 : it.expected));

export const STATUS_META = {
  match:     { label: "Match",       color: "#1E9E4F", bg: "#E4F5EB", Icon: CheckCircle2 },
  short:     { label: "Short",       color: "#D64545", bg: "#FBEAEA", Icon: AlertTriangle },
  over:      { label: "Over",        color: "#2F6FB2", bg: "#E8F1FA", Icon: ArrowUpCircle },
  uncounted: { label: "Not counted", color: "#6B7280", bg: "#EFF0F2", Icon: PackageX },
  extra:     { label: "Not in file", color: "#A97A12", bg: "#FAF2DE", Icon: PackagePlus },
};

export const FILTERS = [
  { key: "all", label: "All" },
  { key: "match", label: "Match" },
  { key: "short", label: "Short" },
  { key: "over", label: "Over" },
  { key: "diff", label: "Short + Over" },
  { key: "uncounted", label: "Not counted" },
  { key: "extra", label: "Not in file" },
];

export const matchesFilter = (st, key) => {
  if (key === "all") return true;
  if (key === "diff") return st === "short" || st === "over";
  return st === key;
};

/* ---------------- numbers & stats ---------------- */

export const fmtNum = (v) =>
  v === null || v === undefined || v === "" ? "—" : String(round3(v));

export const computeStats = (items) => {
  const s = {
    total: 0, counted: 0, match: 0, short: 0, over: 0,
    uncounted: 0, extra: 0, missingUnits: 0, surplusUnits: 0,
  };
  for (const it of items) {
    const st = statusOf(it);
    s[st]++;
    if (!it.extra) {
      s.total++;
      if (it.counted !== null && it.counted !== undefined) s.counted++;
    }
    if (st === "short") s.missingUnits += it.expected - it.counted;
    if (st === "over") s.surplusUnits += it.counted - it.expected;
    if (st === "extra") s.surplusUnits += it.counted || 0;
  }
  s.missingUnits = round3(s.missingUnits);
  s.surplusUnits = round3(s.surplusUnits);
  s.accuracy = s.counted ? Math.round((s.match / s.counted) * 100) : null;
  s.pct = s.total ? Math.round((s.counted / s.total) * 100) : 0;
  return s;
};

/* ---------------- state helpers ---------------- */

export const categoriesOf = (items) => {
  const seen = [];
  for (const it of items) {
    if (!it.extra && !seen.includes(it.category)) seen.push(it.category);
  }
  return seen;
};

export const assignmentOf = (state, category) =>
  state.assignments.find((a) => a.category === category);

export const staffLabel = (state, staffId) => {
  const s = state.staff.find((x) => x.id === staffId);
  return s ? s.name + " (" + s.role + ")" : "Unknown";
};

export const staffName = (state, staffId) => {
  const s = state.staff.find((x) => x.id === staffId);
  return s ? s.name : "Unknown";
};

export const countedByOf = (state, category) => {
  const a = assignmentOf(state, category);
  return a ? staffName(state, a.staffId) : "";
};

/* ---------------- shared UI ---------------- */

export const Badge = ({ st }) => {
  const m = STATUS_META[st];
  const I = m.Icon;
  return (
    <span className="badge" style={{ color: m.color, background: m.bg }}>
      <I size={13} strokeWidth={2.5} /> {m.label}
    </span>
  );
};

export const Shell = ({ eyebrow, title, right, children, footer }) => (
  <div className="app-root">
    <div className="hazard" />
    <header className="topbar">
      <div className="topbar-inner">
        <a href="#/" className="brand" style={{ textDecoration: "none" }}>
          <div className="brand-mark">
            <Boxes size={22} strokeWidth={2} />
          </div>
          <div>
            <span className="eyebrow">{eyebrow || "Warehouse ops"}</span>
            <h1 className="brand-title">{title || "Stock Count"}</h1>
          </div>
        </a>
        {right}
      </div>
    </header>
    <div className="shell">{children}</div>
    <footer className="foot">{footer || "Live over your local network — data stays on the admin computer."}</footer>
  </div>
);
