import React, { useState, useEffect, useRef } from "react";
import {
  Search, Plus, Minus, X, Eye, EyeOff, MessageSquarePlus, PackagePlus,
  CheckCircle2, ClipboardList, ChevronRight, UserRound, Lock,
} from "lucide-react";
import { getState, post } from "../api.js";
import {
  Shell, Badge, statusOf, diffOf, fmtNum, computeStats, categoriesOf,
  assignmentOf, staffName, staffLabel, round3, STATUS_META,
} from "../shared.jsx";

const ME_KEY = "wh-count:me";
const QTY_RE = /^\d*\.?\d{0,3}$/;

export default function UserPage() {
  const [state, setState] = useState(null);
  const [me, setMe] = useState(() => window.localStorage.getItem(ME_KEY) || "");
  const [pickMe, setPickMe] = useState("");
  const [pickCat, setPickCat] = useState("");
  const [notice, setNotice] = useState("");

  // counting
  const [search, setSearch] = useState("");
  const [blind, setBlind] = useState(true);
  const [drafts, setDrafts] = useState({});
  const [remarkOpen, setRemarkOpen] = useState({});
  const [showAdd, setShowAdd] = useState(false);
  const [extraForm, setExtraForm] = useState({ sku: "", name: "", qty: "", remark: "" });

  // finish flow
  const [reviewing, setReviewing] = useState(false);
  const [catRemark, setCatRemark] = useState("");
  const [finishedCat, setFinishedCat] = useState("");

  const timers = useRef({});

  const myActive = state && me ? state.assignments.find((a) => a.staffId === me && a.status === "active") : null;
  const myCat = myActive ? myActive.category : null;

  /* ---------------- polling with local-edit protection ---------------- */

  const refresh = async () => {
    try {
      const fresh = await getState();
      setState((prev) => {
        if (!prev) return fresh;
        const activeCat = (() => {
          const a = prev.assignments.find((x) => x.staffId === me && x.status === "active");
          return a ? a.category : null;
        })();
        if (!activeCat) return fresh;
        // Keep local (possibly mid-typing) values for the category I'm counting.
        const prevMap = new Map(prev.items.map((it) => [it.id, it]));
        const freshIds = new Set(fresh.items.map((it) => it.id));
        const items = fresh.items.map((fi) => {
          const local = prevMap.get(fi.id);
          return local && local.category === activeCat ? local : fi;
        });
        prev.items.forEach((p) => {
          if (p.category === activeCat && !freshIds.has(p.id)) items.push(p);
        });
        return { ...fresh, items };
      });
    } catch (e) {
      /* server briefly unreachable — keep last state */
    }
  };

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 5000);
  };

  const patchItem = (id, patch) =>
    setState((s) => ({ ...s, items: s.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }));

  /* ---------------- counting actions ---------------- */

  const scheduleCount = (id, body, delay) => {
    clearTimeout(timers.current[id + JSON.stringify(Object.keys(body))]);
    const key = id + Object.keys(body).join(",");
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(async () => {
      try {
        await post("count", { itemId: id, ...body });
      } catch (e) {
        flash(e.message);
        refresh();
      }
    }, delay);
  };

  const onQtyType = (it, str) => {
    if (!QTY_RE.test(str)) return;
    setDrafts((d) => ({ ...d, [it.id]: str }));
    if (str === "" ) {
      patchItem(it.id, { counted: null });
      scheduleCount(it.id, { counted: null }, 400);
    } else if (!str.endsWith(".")) {
      const n = Number(str);
      if (Number.isFinite(n)) {
        patchItem(it.id, { counted: round3(Math.max(0, n)) });
        scheduleCount(it.id, { counted: round3(Math.max(0, n)) }, 400);
      }
    }
  };

  const onQtyBlur = (it) => {
    setDrafts((d) => {
      const nd = { ...d };
      delete nd[it.id];
      return nd;
    });
  };

  const adjust = (it, delta) => {
    const cur = drafts[it.id] !== undefined && drafts[it.id] !== "" ? Number(drafts[it.id]) : it.counted;
    const base = cur === null || cur === undefined || !Number.isFinite(cur) ? 0 : cur;
    const v = round3(Math.max(0, base + delta));
    setDrafts((d) => {
      const nd = { ...d };
      delete nd[it.id];
      return nd;
    });
    patchItem(it.id, { counted: v });
    scheduleCount(it.id, { counted: v }, 150);
  };

  const onRemarkType = (it, str) => {
    patchItem(it.id, { remark: str });
    scheduleCount(it.id, { remark: str }, 600);
  };

  const addExtra = async () => {
    if (!extraForm.sku.trim() && !extraForm.name.trim()) return;
    try {
      const res = await post("extra", { category: myCat, ...extraForm, qty: extraForm.qty || 0 });
      setState((s) => ({ ...s, items: [...s.items, res.item] }));
      setExtraForm({ sku: "", name: "", qty: "", remark: "" });
      setShowAdd(false);
    } catch (e) {
      flash(e.message);
    }
  };

  const takeCategory = async () => {
    if (!pickCat) return;
    try {
      await post("assign", { staffId: me, category: pickCat });
      setPickCat("");
      setSearch("");
      setReviewing(false);
      setCatRemark("");
      setFinishedCat("");
      await refresh();
    } catch (e) {
      flash(e.message);
      refresh();
    }
  };

  const submitFinish = async () => {
    try {
      await post("finish", { category: myCat, remark: catRemark });
      setFinishedCat(myCat);
      setReviewing(false);
      setCatRemark("");
      await refresh();
    } catch (e) {
      flash(e.message);
    }
  };

  /* ---------------- guards ---------------- */

  if (!state) {
    return (
      <Shell eyebrow="Counter" title="Stock Count">
        <div className="panel empty-note">Connecting to the server…</div>
      </Shell>
    );
  }

  const meObj = state.staff.find((s) => s.id === me);
  const cats = categoriesOf(state.items);
  const freeCats = cats.filter((c) => !assignmentOf(state, c));

  const noticeBar = notice && (
    <div className="notice">
      {notice}
      <button className="icon-btn" onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button>
    </div>
  );

  /* ============ 1. IDENTITY ============ */

  if (!meObj) {
    return (
      <Shell eyebrow="Counter panel" title="Stock Count">
        {noticeBar}
        <div className="identity-card panel">
          <div className="drop-icon"><UserRound size={30} strokeWidth={1.7} /></div>
          <h2 className="drop-title">Who is counting?</h2>
          <p className="drop-sub">Pick your name. Your counts will be recorded under it.</p>
          <select className="big-select" value={pickMe} onChange={(e) => setPickMe(e.target.value)}>
            <option value="">Select your name…</option>
            {state.staff.map((p) => (
              <option key={p.id} value={p.id}>{p.name} — {p.role}</option>
            ))}
          </select>
          <button
            className="btn-primary"
            style={{ marginTop: 14 }}
            disabled={!pickMe}
            onClick={() => {
              window.localStorage.setItem(ME_KEY, pickMe);
              setMe(pickMe);
            }}
          >
            Continue <ChevronRight size={16} />
          </button>
        </div>
      </Shell>
    );
  }

  const identityChip = (
    <div className="session">
      <span className="file-chip"><UserRound size={13} /> {meObj.name} — {meObj.role}</span>
    </div>
  );

  /* ============ 4. JUST FINISHED — summary visible to the counter ============ */

  if (finishedCat && !myActive) {
    const items = state.items.filter((it) => it.category === finishedCat);
    const s = computeStats(items);
    const diffs = items.filter((it) => ["short", "over", "extra"].includes(statusOf(it)));
    return (
      <Shell eyebrow="Counter panel" title="Stock Count" right={identityChip}>
        {noticeBar}
        <div className="done-panel panel">
          <CheckCircle2 size={42} strokeWidth={1.6} style={{ color: "var(--green)" }} />
          <h2 className="drop-title">{finishedCat} submitted</h2>
          <p className="drop-sub">
            Counted by <strong>{meObj.name}</strong> · {s.counted}/{s.total} lines ·{" "}
            {s.accuracy === null ? "—" : s.accuracy + "% match"}
          </p>
          <div className="mini-stats">
            {["match", "short", "over", "uncounted", "extra"].map((st) => (
              <span key={st} className="badge" style={{ color: STATUS_META[st].color, background: STATUS_META[st].bg }}>
                {STATUS_META[st].label}: {s[st]}
              </span>
            ))}
          </div>
        </div>
        {diffs.length > 0 && (
          <div className="panel report-panel" style={{ marginTop: 14 }}>
            <div className="mini-table-title">Differences found</div>
            <div className="report-scroll">
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Material</th><th>Description</th>
                    <th className="num">Qty</th><th className="num">Found</th><th className="num">Diff</th>
                  </tr>
                </thead>
                <tbody>
                  {diffs.map((it) => {
                    const d = diffOf(it);
                    return (
                      <tr key={it.id}>
                        <td className="sku-cell">{it.sku}</td>
                        <td className="desc-cell">{it.name}</td>
                        <td className="num">{it.extra ? "—" : fmtNum(it.expected)}</td>
                        <td className="num">{fmtNum(it.counted)}</td>
                        <td className="num mono" style={{ fontWeight: 600, color: d > 0 ? "var(--blue)" : "var(--red)" }}>
                          {d > 0 ? "+" + fmtNum(d) : fmtNum(d)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="btn-row" style={{ marginTop: 16, justifyContent: "center" }}>
          <button className="btn-primary" onClick={() => setFinishedCat("")}>
            Count another category <ChevronRight size={16} />
          </button>
        </div>
      </Shell>
    );
  }

  /* ============ 2. PICK A CATEGORY ============ */

  if (!myActive) {
    const myDone = state.assignments.filter((a) => a.staffId === me && a.status === "done");
    return (
      <Shell eyebrow="Counter panel" title="Stock Count" right={identityChip}>
        {noticeBar}
        <div className="identity-card panel">
          <div className="drop-icon"><ClipboardList size={30} strokeWidth={1.7} /></div>
          <h2 className="drop-title">Take a category</h2>
          <p className="drop-sub">
            Hello <strong>{meObj.name}</strong>. Pick one category to count — you can't take another
            until this one is finished.
          </p>
          {state.items.length === 0 ? (
            <p className="parse-error">No stock file loaded yet — ask admin to upload today's file.</p>
          ) : freeCats.length === 0 ? (
            <p className="drop-sub" style={{ color: "var(--gold)" }}>All categories are taken or done.</p>
          ) : (
            <>
              <select className="big-select" value={pickCat} onChange={(e) => setPickCat(e.target.value)}>
                <option value="">Select category…</option>
                {freeCats.map((c) => (
                  <option key={c} value={c}>
                    {c} — {state.items.filter((it) => it.category === c && !it.extra).length} lines
                  </option>
                ))}
              </select>
              <button className="btn-primary" style={{ marginTop: 14 }} disabled={!pickCat} onClick={takeCategory}>
                Start counting <ChevronRight size={16} />
              </button>
            </>
          )}
          <button
            className="switch-user"
            onClick={() => {
              window.localStorage.removeItem(ME_KEY);
              setMe("");
              setPickMe("");
            }}
          >
            Not {meObj.name}? Switch person
          </button>
        </div>

        {cats.some((c) => assignmentOf(state, c)) && (
          <div className="panel taken-list">
            <div className="mini-table-title">Category status</div>
            {cats.map((c) => {
              const a = assignmentOf(state, c);
              if (!a) return null;
              return (
                <div key={c} className="taken-row">
                  <span className="mono cat-cell">{c}</span>
                  <span className={"who " + (a.status === "done" ? "done-check" : "busy-dot")}>
                    {a.status === "done" ? <CheckCircle2 size={13} /> : <Lock size={13} />}
                    {staffLabel(state, a.staffId)} {a.status === "done" ? "— done" : "— counting"}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        {myDone.length > 0 && (
          <p className="my-done">You have completed: {myDone.map((a) => a.category).join(", ")}</p>
        )}
      </Shell>
    );
  }

  /* ============ 3. COUNTING / REVIEW ============ */

  const items = state.items.filter((it) => it.category === myCat);
  const s = computeStats(items);

  if (reviewing) {
    const diffs = items.filter((it) => ["short", "over", "extra"].includes(statusOf(it)));
    return (
      <Shell eyebrow="Counter panel" title="Stock Count" right={identityChip}>
        {noticeBar}
        <div className="panel" style={{ padding: 22 }}>
          <h2 className="map-head">Review {myCat} before submitting</h2>
          <p className="map-sub">
            {s.counted}/{s.total} lines counted · {s.accuracy === null ? "—" : s.accuracy + "% match"}
            {s.uncounted > 0 && (
              <strong style={{ color: "var(--gold)" }}>
                {" "}· {s.uncounted} lines still not counted — they will be reported as "Not counted".
              </strong>
            )}
          </p>
          <div className="mini-stats" style={{ marginBottom: 14 }}>
            {["match", "short", "over", "uncounted", "extra"].map((st) => (
              <span key={st} className="badge" style={{ color: STATUS_META[st].color, background: STATUS_META[st].bg }}>
                {STATUS_META[st].label}: {s[st]}
              </span>
            ))}
          </div>
          {diffs.length > 0 && (
            <div className="table-scroll" style={{ maxHeight: "38vh", overflowY: "auto" }}>
              <table className="report-table">
                <thead>
                  <tr>
                    <th>Material</th><th>Description</th>
                    <th className="num">Qty</th><th className="num">Found</th><th className="num">Diff</th>
                  </tr>
                </thead>
                <tbody>
                  {diffs.map((it) => {
                    const d = diffOf(it);
                    return (
                      <tr key={it.id}>
                        <td className="sku-cell">{it.sku}</td>
                        <td className="desc-cell">{it.name}</td>
                        <td className="num">{it.extra ? "—" : fmtNum(it.expected)}</td>
                        <td className="num">{fmtNum(it.counted)}</td>
                        <td className="num mono" style={{ fontWeight: 600, color: d > 0 ? "var(--blue)" : "var(--red)" }}>
                          {d > 0 ? "+" + fmtNum(d) : fmtNum(d)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <label className="map-field" style={{ marginTop: 16 }}>
            <span>Remark for this category (optional)</span>
            <textarea
              className="remark-area"
              rows={3}
              placeholder="e.g. rack C3 was half blocked, two boxes damaged…"
              value={catRemark}
              onChange={(e) => setCatRemark(e.target.value)}
            />
          </label>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button className="btn-primary" onClick={submitFinish}>
              <CheckCircle2 size={16} /> Submit & finish {myCat}
            </button>
            <button className="btn-ghost" onClick={() => setReviewing(false)}>Back to counting</button>
          </div>
        </div>
      </Shell>
    );
  }

  const q = search.trim().toLowerCase();
  const visible = !q
    ? items
    : items.filter((it) => it.sku.toLowerCase().includes(q) || it.name.toLowerCase().includes(q));

  return (
    <Shell
      eyebrow="Counter panel"
      title="Stock Count"
      right={identityChip}
      footer={"Counting " + myCat + " as " + meObj.name + " — finish it before taking another category."}
    >
      {noticeBar}
      <div className="user-head">
        <div>
          <span className="cat-name big">{myCat}</span>
          <span className="user-head-sub">{s.total} lines · counting as <strong>{meObj.name}</strong></span>
        </div>
        <button className="btn-primary small" onClick={() => setReviewing(true)}>
          <ClipboardList size={15} /> Finish & review
        </button>
      </div>

      <div className="count-toolbar">
        <div className="search-box">
          <Search size={16} style={{ color: "var(--faint)", flexShrink: 0 }} />
          <input
            placeholder="Search material code or description…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button onClick={() => setSearch("")} className="icon-btn" aria-label="Clear search"><X size={15} /></button>
          )}
        </div>
        <button
          className={"toggle-btn" + (blind ? " on" : "")}
          onClick={() => setBlind(!blind)}
          title="Blind counting hides expected quantities so counts stay unbiased"
        >
          {blind ? <EyeOff size={15} /> : <Eye size={15} />}
          {blind ? "Blind count" : "Qty shown"}
        </button>
      </div>

      <div className="progress-wrap">
        <div className="progress-bar"><div style={{ width: s.pct + "%" }} /></div>
        <span className="progress-text mono">{s.counted}/{s.total} · {s.pct}%</span>
      </div>

      <div className="row-list">
        {visible.map((it) => (
          <div key={it.id} className={"row-card" + (it.counted !== null ? " counted" : "")}>
            <div className="row-main">
              <div className="row-info">
                <div className="row-tags">
                  <span className="sku-chip">{it.sku}</span>
                  {it.extra && <Badge st="extra" />}
                </div>
                <div className="prod-name">{it.name}</div>
                {!blind && !it.extra && <div className="expected-hint">Expected {fmtNum(it.expected)}</div>}
                {it.remark && !remarkOpen[it.id] && <div className="remark-preview">"{it.remark}"</div>}
              </div>
              <div className="counter">
                <button
                  className={"icon-btn note" + (it.remark ? " has-note" : "")}
                  title="Add remark"
                  onClick={() => setRemarkOpen((o) => ({ ...o, [it.id]: !o[it.id] }))}
                >
                  <MessageSquarePlus size={17} />
                </button>
                <button className="count-btn" onClick={() => adjust(it, -1)} aria-label="Decrease"><Minus size={17} /></button>
                <input
                  inputMode="decimal"
                  className="count-input"
                  value={drafts[it.id] !== undefined ? drafts[it.id] : it.counted === null ? "" : String(it.counted)}
                  placeholder="—"
                  aria-label={"Found quantity for " + it.sku}
                  onChange={(e) => onQtyType(it, e.target.value)}
                  onBlur={() => onQtyBlur(it)}
                />
                <button className="count-btn" onClick={() => adjust(it, 1)} aria-label="Increase"><Plus size={17} /></button>
              </div>
            </div>
            {remarkOpen[it.id] && (
              <input
                className="remark-input"
                placeholder="Remark for this line — e.g. box damaged, wrong rack…"
                value={it.remark || ""}
                onChange={(e) => onRemarkType(it, e.target.value)}
                autoFocus
              />
            )}
          </div>
        ))}
        {visible.length === 0 && (
          <div className="panel empty-note">No items match "{search}". Found something not on the list? Add it below.</div>
        )}
      </div>

      {!showAdd ? (
        <div style={{ marginTop: 14 }}>
          <button className="btn-ghost" onClick={() => setShowAdd(true)}>
            <PackagePlus size={16} /> Found an item not in the file
          </button>
        </div>
      ) : (
        <div className="panel add-panel">
          <p className="add-title">Log an item found in {myCat} that isn't in the file</p>
          <div className="add-grid">
            <input placeholder="Material code" value={extraForm.sku}
              onChange={(e) => setExtraForm({ ...extraForm, sku: e.target.value })} />
            <input placeholder="Description" value={extraForm.name}
              onChange={(e) => setExtraForm({ ...extraForm, name: e.target.value })} />
            <input placeholder="Qty" inputMode="decimal" value={extraForm.qty}
              onChange={(e) => QTY_RE.test(e.target.value) && setExtraForm({ ...extraForm, qty: e.target.value })} />
          </div>
          <input className="remark-input" placeholder="Remark (optional)" value={extraForm.remark}
            onChange={(e) => setExtraForm({ ...extraForm, remark: e.target.value })} />
          <div className="btn-row">
            <button className="btn-primary small" onClick={addExtra}>Add item</button>
            <button className="btn-ghost small" onClick={() => setShowAdd(false)}>Cancel</button>
          </div>
        </div>
      )}

      <div style={{ marginTop: 22, display: "flex", justifyContent: "flex-end" }}>
        <button className="btn-primary" onClick={() => setReviewing(true)}>
          <ClipboardList size={16} /> Finish & review {myCat}
        </button>
      </div>
    </Shell>
  );
}
