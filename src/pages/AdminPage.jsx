import React, { useState, useEffect, useRef, useMemo } from "react";
import * as XLSX from "xlsx";
import {
  Upload, Download, RotateCcw, UserPlus, Trash2, RefreshCw, LockOpen,
  FileSpreadsheet, Search, X, ClipboardList, Users, LayoutGrid, CheckCircle2,
  AlertTriangle, ArrowUpCircle, PackageX,
} from "lucide-react";
import { getState, post, del } from "../api.js";
import {
  Shell, Badge, statusOf, diffOf, fmtNum, computeStats, categoriesOf,
  assignmentOf, staffLabel, staffName, FILTERS, matchesFilter, STATUS_META,
} from "../shared.jsx";

/* ---------------- column detection for their file format ---------------- */

const guessColumns = (headers) => {
  const H = headers.map((h) => String(h || "").toLowerCase().trim());
  const find = (patterns, skip = []) => {
    for (let i = 0; i < H.length; i++) {
      if (skip.includes(i)) continue;
      if (patterns.some((p) => p.test(H[i]))) return i;
    }
    return -1;
  };
  const cat = find([/categ/, /brand/, /group/, /section/]);
  const name = find([/desc/, /name/, /product/, /title/]);
  const sku = find([/^material$/, /sku/, /item\s*(no|code|id)/, /\bcode\b/, /article/, /^material\s*code/], [name]);
  const sku2 = sku >= 0 ? sku : find([/material/], [name]);
  const qty = find([/^qty$/, /quantity/, /expected/, /^stock/, /on\s*hand/, /system/], [name, sku2, cat]);
  return { cat, sku: sku2, name, qty };
};

const ROLES = [
  { key: "cat", label: "Category", dot: "dot-cat" },
  { key: "sku", label: "Material / SKU", dot: "dot-sku" },
  { key: "name", label: "Description", dot: "dot-name" },
  { key: "qty", label: "Expected Qty", dot: "dot-qty" },
];

/* ==================================================================== */

export default function AdminPage() {
  const [state, setState] = useState(null);
  const [tab, setTab] = useState("board"); // board | report | staff | upload
  const [notice, setNotice] = useState("");

  // upload stage
  const [rawRows, setRawRows] = useState(null);
  const [upFileName, setUpFileName] = useState("");
  const [mapping, setMapping] = useState({ cat: -1, sku: -1, name: -1, qty: -1 });
  const [parseError, setParseError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef(null);

  // board stage
  const [pick, setPick] = useState({}); // category -> staffId chosen in dropdown

  // report stage
  const [filter, setFilter] = useState("all");
  const [catFilter, setCatFilter] = useState("all");
  const [search, setSearch] = useState("");

  // staff stage
  const [newStaff, setNewStaff] = useState({ name: "", role: "LABOUR" });

  const refresh = () => getState().then(setState).catch(() => {});
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, []);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 5000);
  };

  const act = async (fn) => {
    try {
      await fn();
      await refresh();
    } catch (e) {
      flash(e.message);
    }
  };

  /* ---------------- upload handlers ---------------- */

  const handleFile = async (file) => {
    setParseError("");
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
      const clean = rows.filter((r) => r.some((c) => String(c).trim() !== ""));
      if (clean.length < 2) {
        setParseError("The file needs a header row plus at least one product row.");
        return;
      }
      setUpFileName(file.name);
      setRawRows(clean);
      setMapping(guessColumns(clean[0]));
    } catch (e) {
      setParseError("Couldn't read that file. Use .xlsx, .xls, or .csv.");
    }
  };

  const parsedItems = useMemo(() => {
    if (!rawRows) return [];
    return rawRows
      .slice(1)
      .map((r) => ({
        category: mapping.cat >= 0 ? String(r[mapping.cat]).trim() : "ALL",
        sku: mapping.sku >= 0 ? String(r[mapping.sku]).trim() : "",
        name: mapping.name >= 0 ? String(r[mapping.name]).trim() : "",
        expected: mapping.qty >= 0 ? Number(r[mapping.qty]) || 0 : 0,
      }))
      .filter((it) => it.sku || it.name);
  }, [rawRows, mapping]);

  const parsedCats = useMemo(() => {
    const m = new Map();
    parsedItems.forEach((it) => m.set(it.category || "UNCATEGORIZED", (m.get(it.category || "UNCATEGORIZED") || 0) + 1));
    return [...m.entries()];
  }, [parsedItems]);

  const confirmUpload = () =>
    act(async () => {
      await post("upload", { fileName: upFileName, items: parsedItems });
      setRawRows(null);
      setTab("board");
      flash("File loaded — " + parsedItems.length + " items across " + parsedCats.length + " categories.");
    });

  /* ---------------- derived ---------------- */

  if (!state) {
    return (
      <Shell eyebrow="Admin" title="Stock Count">
        <div className="panel empty-note">Connecting to the server… make sure it is running (npm run dev).</div>
      </Shell>
    );
  }

  const cats = categoriesOf(state.items);
  const overall = computeStats(state.items);
  const freeStaff = state.staff.filter((s) => !state.assignments.some((a) => a.staffId === s.id && a.status === "active"));

  const catStats = (c) => computeStats(state.items.filter((it) => it.category === c));

  const reportRows = state.items
    .filter((it) => (catFilter === "all" ? true : it.category === catFilter))
    .filter((it) => matchesFilter(statusOf(it), filter))
    .filter((it) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        it.sku.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const order = { short: 0, over: 1, extra: 2, uncounted: 3, match: 4 };
      return (
        a.category.localeCompare(b.category) || order[statusOf(a)] - order[statusOf(b)]
      );
    });

  /* ---------------- export ---------------- */

  const exportReport = () => {
    const rows = state.items.map((it) => ({
      Category: it.category,
      Material: it.sku,
      "Material Description": it.name,
      Qty: it.extra ? "" : it.expected,
      found: it.counted === null ? "" : it.counted,
      diffrence: diffOf(it) === null ? "" : diffOf(it),
      REMARKS: it.remark || "",
      Status: STATUS_META[statusOf(it)].label,
      "Counted By": (() => {
        const a = assignmentOf(state, it.category);
        return a ? staffLabel(state, a.staffId) : "";
      })(),
    }));
    const byCat = cats.map((c) => {
      const s = catStats(c);
      const a = assignmentOf(state, c);
      return {
        Category: c,
        "Counted By": a ? staffLabel(state, a.staffId) : "—",
        Status: a ? (a.status === "done" ? "Completed" : "In progress") : "Not started",
        Lines: s.total,
        Counted: s.counted,
        Match: s.match,
        Short: s.short,
        Over: s.over,
        "Not in file": s.extra,
        "Accuracy %": s.accuracy === null ? "" : s.accuracy,
        "Category Remark": a ? a.remark || "" : "",
      };
    });
    const summary = [
      { Metric: "File", Value: state.fileName || "—" },
      { Metric: "Exported", Value: new Date().toLocaleString() },
      { Metric: "Line items", Value: overall.total },
      { Metric: "Lines counted", Value: overall.counted },
      { Metric: "Count accuracy", Value: overall.accuracy === null ? "—" : overall.accuracy + "%" },
      { Metric: "Short lines", Value: overall.short },
      { Metric: "Over lines", Value: overall.over },
      { Metric: "Units missing", Value: overall.missingUnits },
      { Metric: "Surplus units", Value: overall.surplusUnits },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Reconciliation");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(byCat), "By Category");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), "Summary");
    XLSX.writeFile(wb, "stock-reconciliation-" + new Date().toISOString().slice(0, 10) + ".xlsx");
  };

  /* ---------------- tabs ---------------- */

  const TabBtn = ({ id, Icon, label }) => (
    <button className={"tab-btn" + (tab === id ? " active" : "")} onClick={() => setTab(id)}>
      <Icon size={15} /> {label}
    </button>
  );

  /* ---------------- render ---------------- */

  return (
    <Shell
      eyebrow="Admin panel"
      title="Stock Count"
      right={
        <div className="session">
          {state.fileName && (
            <span className="file-chip">
              <FileSpreadsheet size={13} /> {state.fileName}
            </span>
          )}
          <a href="#/user" className="switch-link">Counter view</a>
        </div>
      }
    >
      <div className="tabbar">
        <TabBtn id="board" Icon={LayoutGrid} label="Assignments" />
        <TabBtn id="report" Icon={ClipboardList} label="Live report" />
        <TabBtn id="staff" Icon={Users} label="Staff" />
        <TabBtn id="upload" Icon={Upload} label="Upload file" />
      </div>

      {notice && (
        <div className="notice">
          {notice}
          <button className="icon-btn" onClick={() => setNotice("")} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      {/* ============ ASSIGNMENT BOARD ============ */}
      {tab === "board" && (
        <div>
          {state.items.length === 0 ? (
            <div className="panel empty-note">
              No stock file loaded yet. Go to <strong>Upload file</strong> and load today's Excel.
            </div>
          ) : (
            <>
              <div className="board-summary">
                <span><strong>{cats.length}</strong> categories · <strong>{overall.total}</strong> lines</span>
                <span><strong>{overall.counted}</strong> counted ({overall.pct}%)</span>
                <span>
                  <strong>{state.assignments.filter((a) => a.status === "active").length}</strong> counting now ·{" "}
                  <strong>{state.assignments.filter((a) => a.status === "done").length}</strong> done
                </span>
              </div>
              <div className="cat-grid">
                {cats.map((c) => {
                  const a = assignmentOf(state, c);
                  const s = catStats(c);
                  return (
                    <div key={c} className={"cat-card" + (a ? (a.status === "done" ? " done" : " busy") : "")}>
                      <div className="cat-head">
                        <span className="cat-name">{c}</span>
                        <span className="cat-lines mono">{s.total} lines</span>
                      </div>
                      <div className="progress-bar slim">
                        <div style={{ width: s.pct + "%" }} />
                      </div>
                      {!a && (
                        <div className="assign-row">
                          <select
                            value={pick[c] || ""}
                            onChange={(e) => setPick({ ...pick, [c]: e.target.value })}
                          >
                            <option value="">Assign person…</option>
                            {freeStaff.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} — {p.role}
                              </option>
                            ))}
                          </select>
                          <button
                            className="btn-primary small"
                            disabled={!pick[c]}
                            onClick={() => act(() => post("assign", { staffId: pick[c], category: c }))}
                          >
                            Assign
                          </button>
                        </div>
                      )}
                      {a && a.status === "active" && (
                        <div className="cat-status">
                          <span className="who busy-dot">{staffLabel(state, a.staffId)} is counting…</span>
                          <span className="mono cat-mini">{s.counted}/{s.total}</span>
                        </div>
                      )}
                      {a && a.status === "done" && (
                        <div className="cat-status">
                          <span className="who done-check">
                            <CheckCircle2 size={14} /> {staffLabel(state, a.staffId)}
                          </span>
                          <span className="cat-mini">
                            {s.accuracy === null ? "" : s.accuracy + "% match · "}
                            <span style={{ color: "var(--red)" }}>{s.short} short</span> ·{" "}
                            <span style={{ color: "var(--blue)" }}>{s.over} over</span>
                          </span>
                        </div>
                      )}
                      {a && a.remark && <div className="cat-remark">"{a.remark}"</div>}
                      {a && (
                        <div className="cat-actions">
                          {a.status === "done" && (
                            <button className="btn-ghost small" onClick={() => act(() => post("reopen", { category: c }))}>
                              <LockOpen size={13} /> Reopen
                            </button>
                          )}
                          <button
                            className="btn-ghost small danger"
                            onClick={() => {
                              if (window.confirm("Reset " + c + "? All its counts and remarks will be cleared.")) {
                                act(() => post("unassign", { category: c }));
                              }
                            }}
                          >
                            <RotateCcw size={13} /> Reset
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* ============ LIVE REPORT ============ */}
      {tab === "report" && (
        <div>
          <div className="report-hero">
            <div className="hero-main">
              <span className="hero-num">{overall.accuracy === null ? "—" : overall.accuracy + "%"}</span>
              <span className="hero-cap">
                Count accuracy
                <em>
                  {overall.counted === 0
                    ? "Nothing counted yet"
                    : overall.match + " of " + overall.counted + " counted lines match"}
                </em>
              </span>
            </div>
            <div className="hero-chips">
              {overall.missingUnits > 0 && (
                <span className="chip chip-red"><AlertTriangle size={13} /> {fmtNum(overall.missingUnits)} units missing</span>
              )}
              {overall.surplusUnits > 0 && (
                <span className="chip chip-blue"><ArrowUpCircle size={13} /> {fmtNum(overall.surplusUnits)} surplus units</span>
              )}
              {overall.uncounted > 0 && (
                <span className="chip chip-gray"><PackageX size={13} /> {overall.uncounted} not counted</span>
              )}
              <button className="chip chip-export" onClick={exportReport}>
                <Download size={13} /> Export .xlsx
              </button>
            </div>
          </div>

          <div className="filters-row">
            {FILTERS.map((f) => {
              const n =
                f.key === "all"
                  ? state.items.length
                  : state.items.filter((it) => matchesFilter(statusOf(it), f.key)).length;
              return (
                <button
                  key={f.key}
                  className={"filter-chip" + (filter === f.key ? " active" : "") + (f.key === "diff" ? " diff" : "")}
                  onClick={() => setFilter(f.key)}
                >
                  {f.label} <span className="mono">{n}</span>
                </button>
              );
            })}
            <select className="sort-select" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
              <option value="all">All categories</option>
              {cats.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <div className="search-box slim">
              <Search size={15} style={{ color: "var(--faint)", flexShrink: 0 }} />
              <input placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
              {search && (
                <button onClick={() => setSearch("")} className="icon-btn" aria-label="Clear search">
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="panel report-panel">
            <div className="report-scroll">
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Material</th>
                    <th>Description</th>
                    <th className="num">Qty</th>
                    <th className="num">Found</th>
                    <th className="num">Diff</th>
                    <th>Remark</th>
                    <th>Status</th>
                    <th>Counted by</th>
                  </tr>
                </thead>
                <tbody>
                  {reportRows.map((it) => {
                    const st = statusOf(it);
                    const d = diffOf(it);
                    const a = assignmentOf(state, it.category);
                    return (
                      <tr key={it.id}>
                        <td className="mono cat-cell">{it.category}</td>
                        <td className="sku-cell">{it.sku}</td>
                        <td className="desc-cell" title={it.name}>{it.name}</td>
                        <td className="num">{it.extra ? "—" : fmtNum(it.expected)}</td>
                        <td className="num">{fmtNum(it.counted)}</td>
                        <td
                          className="num mono"
                          style={{
                            fontWeight: 600,
                            color: d > 0 ? "var(--blue)" : d < 0 ? "var(--red)" : "var(--green)",
                          }}
                        >
                          {d === null ? "—" : d > 0 ? "+" + fmtNum(d) : fmtNum(d)}
                        </td>
                        <td className="remark-cell" title={it.remark}>{it.remark}</td>
                        <td><Badge st={st} /></td>
                        <td className="who-cell">{a ? staffName(state, a.staffId) : ""}</td>
                      </tr>
                    );
                  })}
                  {reportRows.length === 0 && (
                    <tr>
                      <td colSpan={9} className="empty-note">Nothing here for this filter.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============ STAFF ============ */}
      {tab === "staff" && (
        <div>
          <div className="panel" style={{ padding: 18, marginBottom: 14 }}>
            <p className="add-title">Add a person</p>
            <div className="staff-add">
              <input
                placeholder="Name"
                value={newStaff.name}
                onChange={(e) => setNewStaff({ ...newStaff, name: e.target.value })}
              />
              <select
                value={newStaff.role}
                onChange={(e) => setNewStaff({ ...newStaff, role: e.target.value })}
              >
                {["INCHARGE", "OPERATOR", "SUPERVISOR", "LABOUR"].map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <button
                className="btn-primary small"
                disabled={!newStaff.name.trim()}
                onClick={() =>
                  act(async () => {
                    await post("staff", newStaff);
                    setNewStaff({ name: "", role: "LABOUR" });
                  })
                }
              >
                <UserPlus size={15} /> Add
              </button>
            </div>
          </div>
          <div className="panel">
            {state.staff.map((p) => {
              const busy = state.assignments.find((a) => a.staffId === p.id && a.status === "active");
              const doneCount = state.assignments.filter((a) => a.staffId === p.id && a.status === "done").length;
              return (
                <div key={p.id} className="staff-row">
                  <span className="staff-name">{p.name}</span>
                  <span className="loc-chip">{p.role}</span>
                  <span className="staff-note">
                    {busy ? "Counting " + busy.category : doneCount > 0 ? doneCount + " categories done" : ""}
                  </span>
                  <button
                    className="icon-btn danger"
                    disabled={!!busy}
                    title={busy ? "Busy counting — cannot remove" : "Remove"}
                    onClick={() => act(() => del("staff/" + p.id))}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ============ UPLOAD ============ */}
      {tab === "upload" && (
        <div>
          {!rawRows ? (
            <div
              className={"dropzone" + (dragOver ? " drag" : "")}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files && e.dataTransfer.files[0];
                if (f) handleFile(f);
              }}
            >
              <div className="drop-icon"><FileSpreadsheet size={30} strokeWidth={1.7} /></div>
              <h2 className="drop-title">Upload today's stock file</h2>
              <p className="drop-sub">
                Excel with Category, Material, Material Description and Qty columns — same format as
                your daily stock sheet. Uploading a new file starts a fresh session (all assignments
                and counts reset).
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                style={{ display: "none" }}
                onChange={(e) => e.target.files && e.target.files[0] && handleFile(e.target.files[0])}
              />
              <button className="btn-primary" onClick={() => fileRef.current && fileRef.current.click()}>
                <Upload size={16} /> Choose Excel / CSV
              </button>
              {parseError && <p className="parse-error">{parseError}</p>}
            </div>
          ) : (
            <div className="panel" style={{ padding: 24 }}>
              <h2 className="map-head">Check the columns</h2>
              <p className="map-sub">
                From <strong>{upFileName}</strong> — {parsedItems.length} items in{" "}
                {parsedCats.length} categories detected.
              </p>
              <div className="map-grid">
                {ROLES.map(({ key, label, dot }) => (
                  <label key={key} className="map-field">
                    <span className="map-field-label"><span className={"dot " + dot} /> {label}</span>
                    <select
                      value={mapping[key]}
                      onChange={(e) => setMapping({ ...mapping, [key]: Number(e.target.value) })}
                    >
                      <option value={-1}>— none —</option>
                      {rawRows[0].map((h, i) => (
                        <option key={i} value={i}>{String(h) || "Column " + (i + 1)}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <div className="cat-preview">
                {parsedCats.map(([c, n]) => (
                  <span key={c} className="cat-pill">
                    {c} <span className="mono">{n}</span>
                  </span>
                ))}
              </div>
              <div className="btn-row">
                <button
                  className="btn-primary"
                  disabled={mapping.qty < 0 || parsedItems.length === 0}
                  onClick={() => {
                    if (
                      state.items.length === 0 ||
                      window.confirm("Replace the current session? All assignments and counts will be cleared.")
                    ) {
                      confirmUpload();
                    }
                  }}
                >
                  <RefreshCw size={15} /> Load file & start session
                </button>
                <button className="btn-ghost" onClick={() => setRawRows(null)}>Choose another file</button>
              </div>
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}
