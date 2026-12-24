# LogisticsHQ: task plan to launch

Work happens one task at a time, top to bottom. A task is only ticked when every
item in "Done means" below is true, and it is committed on `main`.

Last updated: 23 Dec 2026

## How each task is done

1. **Look first.** Open the section on both local servers, and use it like a customer would:
   - `http://localhost:5173`: demo mode, the "1-Click Review Access" sign-in
   - `http://localhost:5174`: the real Go backend and database
2. **Fix the backend.** Check that lists, filters and counts are right, that each company sees only its own data, and that no raw error text reaches the browser.
3. **Fix the page.**
   - No invented values: show "Not set" when something is missing.
   - Plain wording, inside the current look.
   - Tabs, cards, search and buttons all work.
   - It fits a laptop and a phone.
4. **Demo mode follows the same rules** as the backend: one shared function, not a copy.
5. **Test, then commit.**

### Done means

- [ ] Backend tests for the section pass, including a company-separation test.
- [ ] Unit tests for the page's rules pass.
- [ ] The section is added to the browser suite (`frontend/e2e/dashboard`), and it passes in **both** demo and live mode.
- [ ] Clicked through by hand in the browser on 5173 and 5174, at desktop and phone size.
- [ ] No new failures in the full frontend and backend test runs, and the build passes.
- [ ] Committed on `main`.

### Test commands

| What | Command (from `frontend/` unless noted) |
|---|---|
| Browser suite, both modes | `npm run test:dashboard` |
| Browser suite, one mode | `npm run test:dashboard -- --project=demo` |
| Browser suite report | `npx playwright show-report ../test-artifacts/dashboard-report` |
| Frontend unit tests | `npm test -- --run` |
| Backend tests (from `backend/`) | `go test ./...` (MySQL must be running) |

The live browser tests need the backend running on port 8080 with `APP_ENV=development`.

The browser suite checks every finished section in both modes:
- every tab or card shows exactly the items its number says
- a search with no match shows the empty message, and clearing it brings the list back
- the first item opens
- the page fits a phone screen without scrolling sideways
- the page never crashes

It also opens every page in the sidebar and fails if one crashes.

## Known failing tests

These were failing before this plan started. Task 19 fixes them.

- **Frontend (8):**
  - RecommendationsWidget
  - GoldenPathBusinessWorkflow
  - OneShipmentTracking
  - ShipmentDetailTabs (2)
  - api.test (2)
  - authService
- **Backend packages (5 left):** automations, carrier, carrier/domain, recommendations, workforce. (rates fixed in T2, leads fixed in T3.)

## Tasks

### Done

- [x] Schedules
- [x] Shipments
- [x] RFQs (list and Overview tab)
- [x] Bookings
- [x] Quotations
- [x] **T0: browser test suite** for the finished sections, in both modes. It found that the demo Shipments cards (In transit, Needs attention, Ready to close) showed empty lists. Fixed.

### Dashboard sections, one by one

| # | Section | Notes |
|---|---|---|
| T1 | Tracking | **Done.** Production no longer falls back to the tracking simulator; the journey uses the shipment's real status and dates; list cards and filters work in both modes; the detail page reads real responses and no longer invents ports, vessels, containers, positions, delays or notes. Demo mode returns the backend's shapes. 7 unit tests + Tracking added to the browser suite. |
| T2 | Rate Management | **Done (Rates tab).** Listing rates always failed on the backend (missing field), so saved rates never showed; fixed. Status filter now uses the date rule the table shows; search finds carrier and port codes. Rates backend tests compile and pass again. Page: plain wording, "Valid today" card counts expiring-soon rates, a fixed fake date removed, no-match and load-error states, a crash on the charge edit icon fixed. Demo mode follows the backend rules. The other five tabs (contracts, spot requests, expiry, live carrier rates, MSC/ONE) were only renamed, not reviewed. |
| T3 | Leads | **Done.** The leads list failed for any lead without an AI score, so the page showed "No leads"; fixed. Lead emails never saved or loaded on MySQL (missing columns, migration 148) and the outreach history table was never created (migration 149); both fixed, and all leads backend tests pass. Global search and the email "link to customer" search joined a table that does not exist, so customers were never found; fixed. The AI panel no longer shows internal error text (all 38 prediction errors now send a plain message). One shared lead-source list fixes the source filter and stops the lead page blanking a saved source. Plain wording, the table scrolls instead of cutting off, and lists no longer show a guessed "SHC: GEN" tag. 4 unit tests + leads browser spec (8 checks, both modes). |
| T4 | Customers | **Done.** The list replaced every customer's real health score with 85 (or 65), never returned credit status, and guessed an activity trend; the KPI trends were fixed numbers and "revenue this year" was all-time. All fixed. The cards counted only the 10 rows on screen and one was fixed text ("NET15 / NET30"); they now use the backend totals. The status filter offered "Prospect" (not a real status) and missed onboarding, at risk and churned. The customer page invented three contacts, an address, tax/PAN/EORI numbers, a $2.12M contract portfolio, a 100% win rate, a 98/100 pay index, a fixed account manager, another customer's website and an in-transit Maersk shipment for every customer; it now shows only real records (or "—"). Demo mode lists, filters, counts and pages like the backend and stops borrowing other customers' records. 4 unit tests, 1 backend test, customers browser spec (8 checks, both modes). |
| T5 | Contracts | **Done.** A contract still saved as Active after its expiry date counted as active everywhere (cards, Active filter, customer pages); the backend now uses the date-aware status, and Expiring soon no longer counts already-expired ones. The Customer/Carrier/Vendor tabs sent names the backend never matched, the mode filter (Ocean/Air…) was ignored, and the Archived filter could never show anything; all fixed. Customers were linked to contracts through an empty table, so "with an active contract" was always 0 and the customer page's contract value was a made-up $25,000 per contract; customer contracts now link directly and use the real value. The contract drawer invented a signed PDF and a "Commercial Lead" history when none existed; the AI panels defaulted to confident made-up text ("HIGH Confidence", a CBP regulation, a customs-hold chain, Maersk/MAEU). Demo mode uses the same status rules and category matching. 2 unit tests, 1 backend test, contracts browser spec (12 checks, both modes). |
| T6 | Documents | **Done.** **Security:** every uploaded file from every company could be listed and downloaded at `/uploads/` without signing in; files are now served only to signed-in users of the owning company, folder listings are off, and only company logos stay public. A document could also be linked to another company's shipment, customer, lead or booking; links are now checked. **Broken features:** the Upload Document button never sent the file (the app turned it into the text `{}`), and the company-logo upload had the same bug; both fixed in `api.js`. Issue HBL, Prepare SI, Arrival Notice and Delivery Order said "officially issued" but saved nothing; they now save a real PDF with the form so drafts can be reopened, and errors show. View/Download built a fake PDF instead of returning the uploaded file; they now return the real file. **Honesty:** every upload was marked Verified with no review; uploads now wait for review, with Mark verified / Flag a problem buttons (new `PUT /documents/{id}/status`, audited). The four forms opened pre-filled with invented shipments, parties, vessels and a named issuer; they now start empty. Internal errors no longer reach the browser. Demo mode follows the same rules (and the upload form no longer crashes there). 5 unit tests, 3 backend tests, documents browser spec (9 checks, both modes). |
| T7 | Approvals | **Done.** **The page faked decisions:** when the server refused an approval or rejection (wrong role, approving your own commercial/finance request), the page marked it approved/rejected anyway and showed a success message; a failed new request was added to the list as if saved. Now nothing changes unless the server agrees, and the reason is shown. **Security:** a request could point at another company's customer, shipment, document or booking, and the requester name/id came from the browser (so anyone could file in someone else's name and get round "can't approve your own request"); both fixed. Internal error text no longer reaches the browser. **Invented data removed:** fixed "↑ 3 / ↑ 8 / ↓ 2 from last 7 days" trends (now real 7-day counts, blank when none), starting cards of 12/28/4/3, a fixed "7 days left" on every request, an "Aug 20, 2026" due date, five made-up approvers (Arjun Singh, Neha Kapoor…) in the new-request form, "Operations Desk", "Associated Customer" and made-up preview reasons. **Tabs:** "Assigned to Me" matched any name containing "me"; it is now "Needs my decision" (open requests filed by someone else). Plain status labels. Demo mode follows the same rules (and demo error messages no longer crash pages: `api.js` read the error object as text). 5 unit tests, 2 backend tests, approvals browser spec (7 checks, both modes). |
| T8 | Invoices | **Done.** **PDFs printed invented company details:** nothing ever saved the company profile where the PDF makers look, so every invoice, debit note, quotation and document PDF for a real company printed a made-up GSTIN (27AAACV1234F1Z8), phone, email, address and **bank account / IFSC** (a customer could have paid into it), or the demo company's details. The dashboard now loads the real company profile at sign-in; missing details print "Not set" and missing bank details "Ask us for payment details"; demo details only in demo mode. Invoice PDFs also invented customer names, addresses, tax IDs, dates, shipment/booking numbers, routes and three line items (1,250 / 180 / 45) when none were saved; now they print what exists. **Wrong status:** an invoice could be set to Paid by hand with nothing paid, and "30 days left" was text written once at creation. Paid / Partially Paid / Overdue now follow from recorded payments and the due date (one rule in Go and JS, used by list, filters, cards and demo), can't be set by hand, and payments can't be recorded on drafts. **Cards:** fixed trends (18.6% / 12.4% / 24.8% / 8.2%) removed; "Paid this month" is money actually received this month (was every paid invoice ever); amounts carry the invoices' currency instead of "$". Internal error text no longer reaches the browser. Demo mode follows the same rules (filters, paging, payment checks). 7 unit tests, 3 backend tests, invoices browser spec (8 checks, both modes). |
| T9 | Debit / credit notes | **Done.** **Debit notes:** the side panel showed an invented sender ("Freel Global Logistics Pvt. Ltd.", GSTIN 27AABCF1234F1Z8) on every note; it now shows the company's real profile. PDFs no longer invent customers, addresses, tax IDs, dates, invoice/shipment numbers, reasons or a 125 / 75 charge breakdown. The server now refuses notes with no charges, zero or negative amounts, negative tax, unreadable dates or a due date before the issue date, and refuses linking another company's customer, shipment or invoice (caught live: org 1 could attach org 2's invoice). Customer name, invoice and shipment numbers and currency come from the linked invoice instead of what was typed. Cards count every status with the notes' currency; an empty list returns [] instead of null. **Credit notes:** there is no credit-note backend at all (the API is 404) and no way to create one, yet the page showed fixed cards ($325 / $100 / $150 / $75) on every account. Cards now add up from real notes, and on the real backend the page says credit notes aren't available yet and how to reduce what a customer owes meanwhile. **Building credit notes (table, API, effect on invoice balance) is left for the team.** The invoice PDF footer printed "Freel Global Logistics Operating System" on every invoice; it now prints the company name. 2 Go tests, adjustment-notes browser spec (7 checks, both modes). |
| T10 | Reports | **Done.** **Every tab showed the same thing:** the page passed the tab and period in a `params` option that `api.js` ignores, so the server always got the default (90-day operations report), and it read a `data` field the reply doesn't have, so the page usually said "No activity". History lists were always empty and Export always failed for the same reason. **Revenue was always 0:** it read the old, unused `invoices` table; it now reads real invoices (drafts, invoices awaiting approval and cancelled ones excluded), collected money comes from recorded payments, and unpaid balances are grouped by days past the due date. **Invented numbers removed:** a fixed on-time rate (94.2%, or 92.5% whenever the real figure was below 50%) is gone, as delivery dates aren't recorded; "Shipments with problems" replaces it. The `/reports/metrics` endpoint returned fixed numbers (24.5% / 68.2% / 42.1% / $125,000); it now returns real ones. Conversion rates count records that moved on, so they can't exceed 100% (one read 200%). Contracts use the expiry-aware status. Query errors are reported instead of shown as 0. Period totals follow the chosen period. Plain wording throughout (no "MariaDB", "Python AI Sidecar", "HITL Gate"). Demo mode builds the same reports and exports from its own records. DB-backed Go test, 5 report unit tests, rewritten service tests (they had locked in the bug), reports browser spec (8 checks, both modes). |
| T11 | Outreach | **Done.** **Adding a campaign step always failed:** the steps table had no name, subject or body columns (migration 150 adds them). **The New Campaign form's email was thrown away:** the server saved only the name; it is now the campaign's first step. **Launch:** empty campaigns launched and sat "Active" doing nothing; launching now needs at least one step and one lead, and errors say what's missing (they showed "An error occurred" because `api.js` ignored `{ error: { message } }`; 4xx messages now show, 5xx stay generic). **Activities:** an empty request saved a blank activity; type and subject are now required, status and priority checked, and a lead or customer must be your company's. Completing, editing or deleting another company's activity reported success; it now says not found. Overdue activities were also counted as pending. **Campaign steps:** any company could read or change another's steps by id; each step change now checks the campaign is yours. Leads from another company were silently skipped with "success"; now refused. **Pages:** "Paused Campaigns" showed a blank number; "1 activities tracked" showed with none; the Add Leads and New Outreach lead lists were empty with the real server (wrong reply field); a fixed "Objective" line on every campaign and a misleading tracking note removed; an unused service file with a broken import deleted. Internal errors are logged, not sent to the browser. **Demo mode:** saving an activity was caught by an unrelated feed handler; demo now keeps campaigns, steps, leads and activities by the server's rules (`outreachModel.js`). Unit tests (Go rules, migration, 5 model tests, api error test) and an outreach browser spec (7 checks, both modes: create with first email, launch refused, add lead, launch, log activity). |
| T12 | Notifications | **Done.** **The page always showed 0 with the real server:** `api.js` strips a `{ data }` wrapper, so the list, the counts, escalation history and preferences all came back empty (the list reply now carries `total_count`, and the page's service always passes replies on as `{ data }`). **Wrong alerts:** an invoice still awaiting approval was flagged overdue; the check now uses the same invoice status rule as Invoices and Reports, and amounts show their real currency instead of "$". **Alerts never cleared:** a paid invoice, decided approval or closed shipment problem kept its alert forever; the next check now resolves it (and brings it back if the problem returns). The "Delivery" filter was sent but never read. Shipment alerts opened the shipment list instead of the shipment. Six handlers sent internal error text to the browser; now logged with a plain message. A notifications test crashed whenever a service key was set in the environment (an explicit empty key now wins). **Wording:** "Deterministic operational monitoring", "Run SLA Sweep", "SLA Breach", "human-in-the-loop sign-off" and similar replaced with plain words; codes shown as words. **Demo mode:** fixed sample alerts ("AI Score: 95", "client viewed quotation twice") replaced by alerts built from the demo records by the server's rules; dismissing keeps the alert dismissed; the made-up AI analysis now says the assistant isn't available, as the server does. DB-backed Go test, 5 model tests, notifications browser spec (9 checks, both modes). |
| T13 | Email workspace, connected accounts, sync and operations | **Done.** **Invented emails for real customers:** a company with no mailbox, an empty folder, a failed load, or an email that failed to open was shown made-up MSC / ONE / Maersk emails (and a sample thread added to real inboxes when a link pointed at it). Sample emails now appear only in demo mode; a real company sees "No mailbox connected yet" with a Connect button, empty folders stay empty, and failures say so with Try again. **Fake mailbox:** "Connect Demo Mailbox" (Connected Accounts) and, in Settings → Email, every Connect click when Gmail/Outlook isn't set up, put a pretend mailbox on screen that never received or sent anything; now demo-only, and real companies are told the provider isn't available yet. **Wording:** "OAuth 2.0 with PKCE", "AES-256-GCM", "MICROSOFT_CLIENT_ID", "Pending Server Setup", "Delta Sync Engine", "purge OAuth tokens" replaced with plain words. **Backend:** unexpected errors, mail-provider replies and sign-in failures no longer send internal text to the browser (logged instead). Page tests updated plus 4 new; email browser spec (7 checks, both modes). Sync and operations analytics were not changed: they need a connected mailbox, which can't be tested locally without Google/Microsoft credentials. |
| T14 | Settings | **Done.** **Dev roles had no permissions:** the seed created roles but never gave them any, so locally every user except the Super Admin was locked out of every page and the Roles page showed "0 permissions" everywhere; a new `seed -mode roles` step (also run by `-mode users`/`all`) gives each dev role a matching built-in set (operators like Operations, Manager = Operations + Sales + Finance, Read-only = read everything). New companies were already fine. **Audit log said "User" for everyone:** the name lookup read a `users.role` column that doesn't exist; new entries now carry the real name and role, and migration 151 fixes old ones. **Carriers listed twice:** the list joined providers on "id OR code", so carriers with two provider entries appeared twice (and were counted twice). **Subscription:** a company without a plan showed "0 team members" and "5 / 0"; team members and carrier connections are now counted from the records, usage shows without a fake limit, and the demo page no longer crashes ("usage?.find is not a function") or shows a made-up "Enterprise Tier, $999" plan and different prices from the real ones. **Demo mode:** audit log, external integrations and carrier codes now use the server's shapes (they showed "Unknown User / Failed", "Timeout s", blank codes). Role names shown in words ("Super Admin" not "SUPER_ADMIN"). DB-backed audit test; settings browser spec (12 checks, both modes). Not changed: monthly RFQ/shipment usage counters (they fill in only once a plan is active); the External Integrations page keeps its technical wording, as it is for whoever sets up the servers. |
| T15 | Home (operations dashboard) | Last, because it sums up all the other sections |
| T16 | Leftovers | RFQ detail tabs after Overview (RFQ documents never upload the file: they save a made-up `/uploads/<name>` link, so Open cannot work); other modules' direct file links (contract documents) must fetch with the sign-in now that `/uploads` is protected; wording in the Schedules sub-tools; Rate Management's other five tabs |

### Safe for real customers

| # | Task | Notes |
|---|---|---|
| T17 | Company separation follow-ups | The audit log falls back to company 1; review the admin portal (`sportal`) login |
| T18 | Security items from the review | `err.Error()` sent to the browser (the predictions handlers are done in T3; the rest remain); Gmail webhook not verified; database dump committed in git; `multiStatements=true` |
| T19 | Test suite green | The 8 frontend and 7 backend failures above; CI needs a MySQL service and Go 1.25 |

### Launch (needs the team)

| # | Task | Who |
|---|---|---|
| T20 | Host the backend and database. Decide on `VITE_DEMO_MODE`. Push to GitHub and deploy with Vercel | Team, with my help |
| T21 | Check the trade facts on the public pages; replace the placeholder marketing numbers | Team |
