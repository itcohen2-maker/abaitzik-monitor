# Shopping list, Rivhit and Lolos. "The rule above" is the first rule in CLAUDE.md (tasks that need his PC)

- **Shopping list:** the Google Doc "קניות", owned by Jenny Cohen and shared with itcohen2.
  https://docs.google.com/document/d/1A2tvet0ucYNDoDclswaVDybuL8bir3OAerRzXtDUEPU/edit
  The home screen tile "🛒 קניות" (`gShopList`) opens it. Items are added one per line at the end,
  nothing is deleted. Editing needs a browser signed in as itcohen2, which exists only on Itzik's PC,
  never the server — see the rule above.

- **Rivhit and Lolos (30.9.2026):** `data/rivhit/rivhit/` now holds the debtors report: one `d31-*.json` per
  customer (kind debt, `inv` = the open invoices behind the total) and `d31-sum.json`. Built from Rivhit card
  balances plus the 2025 and 2026 invoice exports; manpower firms (Orbit, Ram Sky, Gamma Hod) left out by his
  request. The 12.9 records are in `data/_archive/`. September bank deposits were all covered by receipts. Rivhit
  is a Windows desktop app on Itzik's PC only, so issuing receipts or invoices happens from the PC session, never
  the server; see the rule above.
  **Every cheque he sends (12.10.2026) goes into the report**: a `c-<customer>-<YYYYMMDD>.json` there, kind `cheque`,
  with `no` (cheque number), `bank`, `amount`, `name`, `date`, `at` (deposit day); take it off the debtors. When it is
  deposited set `"got":"<date>"` and it moves to "צ׳קים שנגבו" with its number and amount. Never delete one.
