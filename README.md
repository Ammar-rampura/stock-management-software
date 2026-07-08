# Stock Count System — Admin + Counter

Daily physical stock counting against your Excel stock sheet, with an **Admin panel** (office computer) and a **Counter panel** (phones on the floor), synced live over your local network.

## Daily workflow

1. **Admin** opens the Admin panel and uploads today's stock file (`Category / Material / Material Description / Qty` — your standard format). Uploading starts a fresh session.
2. Each counter comes to the office. On their phone, open the **Counter panel**, pick their **name** from the dropdown, then pick an **available category** (e.g. DHANRAJ -> AER) and press *Start counting*.
   - One category per person at a time — the system blocks taking a second category until the current one is submitted.
   - A category taken or completed by someone else cannot be picked.
3. The counter walks the floor: search, enter found quantities (decimals allowed, e.g. `12.5`), add a **remark** on any line (note icon), and log items found that aren't in the file.
4. When done: **Finish & review** -> sees his own differences (short/over), adds an optional category remark, and submits.
5. **Admin** watches everything live: which category is being counted by whom, progress bars, completed categories with accuracy, and the full reconciliation report — including the combined **Short + Over** filter and a **Counted by** column. Export everything to Excel in your original column format (`Qty / found / diffrence / REMARKS` + Status + Counted By).

The counter also sees his own differences after submitting — both sides see the same numbers.

## Quick start

Requires Node.js 18+ (https://nodejs.org).

```bash
npm install
npm run dev
```

This starts **both** the API server (port 4000) and the web app (port 5173). Open the printed URL:

- Admin panel -> `http://localhost:5173/#/admin`
- Counter panel on phones -> use the **Network** URL that Vite prints, e.g. `http://192.168.1.20:5173/#/user` (phone must be on the same Wi-Fi).

### Production (single port)

```bash
npm run build
npm start
```

Then everything (admin + counters) runs on `http://<office-pc-ip>:4000`.

## Where the data lives

All session data is stored on the admin computer in `server/data/db.json` — items, counts, remarks, assignments, staff. It survives restarts. Uploading a new file resets the session (staff list is kept).

The staff list is pre-loaded (Dhanraj, Ashish, Vijay, Sonu, Ananad, Jameel, Pankaj, Sanjay, Nandu, Antarsingh, Rakesh, Sonu, Neeraj, Manoj, Jeetu) and fully editable in the Admin panel -> Staff tab.

## Rules enforced by the server

- A person with an active category **cannot** take another until they submit it.
- A category being counted or already completed **cannot** be taken by someone else (admin can *Reset* it for a recount, or *Reopen* it to let the same person continue).
- Every count/remark is rejected unless that category has an active assignment.

## File format

Same as your daily sheet — the first sheet of the workbook is read:

| Category | Material | Material Description           | Qty  |
| -------- | -------- | ------------------------------ | ---- |
| AER      | 40039568 | AER TWIST FRESH LUSH GRN 45g … | 3    |
| GK       | 40012345 | GK EXAMPLE PRODUCT 1KG …       | 12.5 |

Column names are auto-detected and can be corrected before loading. A small sample is at `sample-data/sample-stock-list.csv`.

## Notes

- There is no login/password — anyone on your Wi-Fi can open the pages. Fine for a closed warehouse network; ask if you need an admin PIN added.
- Decimal quantities are supported everywhere (your sheet has values like 0.783).
