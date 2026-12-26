# LogisticsHQ: what has been built so far

Status as of 25 December 2026. Everything below is on `main` and pushed to GitHub. The live site (logisticshq.in) only changes after the next Vercel deploy.

- Part 1 covers air freight in detail, with the main code.
- Part 2 lists the earlier work on the platform and public website.
- Part 3 lists what is still open.

---

## Part 1: Air freight

### The big picture

```
Air RFQ  →  Quote  →  Air booking (airline, AWB, flight)  →  Air shipment
                                                                   │
                         Refresh tracking / scheduled refresh ─────┤
                                                                   ▼
                          air.Tracker (airline API, or simulator in dev)
                                                                   │
                       events saved once → steps completed → status moves forward
                                                                   │
                         delay alerts (dashboard)  +  status email to customer
```

| Step | Commit | What it delivered |
|---|---|---|
| Air-first switch | `11229d6` | Shipping-line (ocean) screens and APIs hidden behind one switch |
| Phase 0 | `2dc6d12` | Air data model, air booking form, AWB check, chargeable weight, 11 airlines |
| Phase 1 | `5ed302c` | Tracking by air waybill: events, steps, status, delay alerts |
| Team guide | `7693cc3` | PDF of the sign-ups only your team can do (airline portals, marketplaces) |
| Status emails | `453cb65` | Email to the customer on Departed / Arrived / Delivered |
| Tracking page | `6922d65` | One simple list; real steps and events; flight shown for air |

---

### 1. Air-first switch (`11229d6`)

The first release is air only. Every shipping-line screen and endpoint (MSC, Maersk, ONE, Hapag-Lloyd) is hidden unless one switch is turned on. The ocean code is kept, not deleted.

- **Server setting:** `FEATURE_OCEAN_CARRIERS=true`
- **Website setting:** `VITE_FEATURE_OCEAN_CARRIERS=true`

Frontend switch, `frontend/src/config/features.js`:

```js
export const OCEAN_CARRIERS_ENABLED = import.meta.env.VITE_FEATURE_OCEAN_CARRIERS === 'true';
```

Backend, `backend/internal/server/middleware.go`: ocean paths answer 404 while the switch is off.

```go
if !s.cfg.OceanCarriersEnabled {
    s.router.Use(oceanCarriersOff)
}

func oceanCarriersOff(next http.Handler) http.Handler {
    return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        for _, p := range oceanCarrierPaths {
            if strings.HasPrefix(r.URL.Path, p) {
                w.WriteHeader(http.StatusNotFound) // "Shipping-line connections are not part of this release"
                return
            }
        }
        next.ServeHTTP(w, r)
    })
}
```

---

### 2. Phase 0: air data model and booking (`2dc6d12`)

#### Database: migration `152_air_mode.sql`

Every RFQ, booking and shipment now records its mode. Existing rows stay `SEA`.

```sql
ALTER TABLE rfqs      ADD COLUMN transport_mode VARCHAR(10) NOT NULL DEFAULT 'SEA';
ALTER TABLE bookings  ADD COLUMN transport_mode VARCHAR(10) NOT NULL DEFAULT 'SEA';
ALTER TABLE bookings  ADD COLUMN flight_number VARCHAR(20) NULL;
ALTER TABLE bookings  ADD COLUMN awb_number VARCHAR(12) NULL;
ALTER TABLE bookings  ADD COLUMN chargeable_weight_kg DECIMAL(12,1) NULL;
ALTER TABLE bookings  ADD COLUMN special_handling VARCHAR(100) NULL;
ALTER TABLE shipments ADD COLUMN transport_mode VARCHAR(10) NOT NULL DEFAULT 'SEA';
ALTER TABLE shipments ADD COLUMN flight_number VARCHAR(20) NULL;
ALTER TABLE shipments ADD COLUMN chargeable_weight_kg DECIMAL(12,1) NULL;
ALTER TABLE shipments ADD COLUMN special_handling VARCHAR(100) NULL;
```

The master air waybill (MAWB) goes in the existing `shipments.mbl_number`, and the house air waybill (HAWB) in `hbl_number`. This is the same master/house pair a bill of lading uses, so no new columns were needed.

#### Database: migration `153_air_carriers.sql`

Adds 11 airlines to `carriers`, keyed by their 2-letter IATA code, with `supported_modes = ["AIR"]`:

> Qatar Airways Cargo (QR), Emirates SkyCargo (EK), Cathay Cargo (CX), Lufthansa Cargo (LH), Air France Cargo (AF), KLM Cargo (KL), Air India Cargo (AI), IndiGo CarGo (6E), Singapore Airlines Cargo (SQ), Turkish Cargo (TK), Etihad Cargo (EY).

They were needed because `shipments.carrier_scac` must point at a real carrier row. Without them, every air shipment failed to save.

#### Air rules: `backend/internal/air/air.go`

These rules are the same whichever airline or marketplace is used.

**Air or sea.** Anything that mentions air counts as air; everything else, including empty, counts as sea.

```go
func NormalizeMode(m string) string {
    if strings.Contains(strings.ToUpper(m), ModeAir) {
        return ModeAir
    }
    return ModeSea
}
```

**Air waybill check** (IATA Resolution 600a). An AWB is a 3-digit airline prefix plus 8 digits. The last digit must equal the first 7 serial digits modulo 7.

- Valid: `020-12345675` (1234567 mod 7 = 5)
- Invalid: `020-12345676`

```go
func NormalizeAWB(s string) (string, error) {
    // keep digits, allow spaces/dashes, anything else is an error ...
    if len(digits) != 11 {
        return "", ErrInvalidAWB
    }
    serial := 0
    for _, c := range digits[3:10] {
        serial = serial*10 + int(c-'0')
    }
    if serial%7 != int(digits[10]-'0') {
        return "", ErrInvalidAWB
    }
    return string(digits[:3]) + "-" + string(digits[3:]), nil // "020-12345675"
}
```

**Chargeable weight.** Airlines bill the higher of actual weight and volumetric weight (cm³ ÷ 6000), rounded up to the next half kilo.

- Example: 310 kg of cargo measuring 2.4 CBM.
- Volumetric weight: 2.4 × 1,000,000 ÷ 6000 = 400 kg.
- The airline bills **400 kg**, because it is higher than 310.

```go
const VolumetricDivisor = 6000.0
// shortcut: one factor for every airline; some carriers use 5000, take it per carrier when quotes come from APIs.

func ChargeableWeightKg(actualKg, volumeCbm float64) float64 {
    volumetric := volumeCbm * 1_000_000 / VolumetricDivisor
    w := math.Max(math.Max(actualKg, volumetric), 0)
    return math.Ceil(w*2) / 2
}
```

**Standard air status codes (FSU).** Every airline's own statuses get mapped onto these.

| Code | Meaning |
|---|---|
| BKD | Booked |
| RCS | Received from shipper |
| MAN | Manifested |
| DEP | Departed |
| ARR | Arrived |
| RCF | Received at destination |
| NFD | Ready for pickup |
| DLV | Delivered |

#### Air booking: `backend/internal/rfq/bl.go` and `dl.go`

When an air booking is created, the server:

1. checks and formats the AWB,
2. works out chargeable weight from the RFQ's cargo lines,
3. makes sure the carrier is one of the airlines.

```go
// rfq/bl.go: check the AWB and work out chargeable weight from the cargo lines.
if mode == air.ModeAir {
    if req.AWBNumber != nil && strings.TrimSpace(*req.AWBNumber) != "" {
        n, err := air.NormalizeAWB(*req.AWBNumber)
        if err != nil {
            return nil, svcerror.WrapServiceError(svcerror.ErrInvalidArgument, err)
        }
        awb = &n
    }
    var kg, cbm float64
    for _, it := range rfq.Items { /* add up weight_kg and volume_cbm */ }
    if kg > 0 || cbm > 0 {
        w := air.ChargeableWeightKg(kg, cbm)
        chargeable = &w
    }
}
```

```go
// rfq/dl.go: an air booking's carrier must be an airline in the carriers table.
if air.NormalizeMode(booking.TransportMode) == air.ModeAir && booking.CarrierSCAC == nil {
    err := d.db.GetContext(ctx, &code,
        `SELECT scac FROM carriers WHERE UPPER(name) = UPPER(?) AND JSON_CONTAINS(supported_modes, '"AIR"') LIMIT 1`,
        strings.TrimSpace(booking.CarrierName))
    if err != nil {
        return air.ErrUnknownAirline // "choose an airline from the list"
    }
    booking.CarrierSCAC = &code
}
```

#### Frontend air rules: `frontend/src/utils/air.js`

These are the same rules as the backend, so forms can check input as you type.

```js
export const isAir = (mode) => String(mode || '').toUpperCase().includes('AIR');

export function normalizeAwb(input) {            // "157 1234 5675" → "157-12345675"
  const d = String(input || '').replace(/[ -]/g, '');
  if (d.length !== 11) return null;
  if (Number(d.slice(3, 10)) % 7 !== Number(d[10])) return null;
  return `${d.slice(0, 3)}-${d.slice(3)}`;
}

export function chargeableWeightKg(actualKg, volumeCbm) {
  const vol = (Number(volumeCbm) || 0) * 1_000_000 / 6000;
  return Math.ceil(Math.max(Number(actualKg) || 0, vol, 0) * 2) / 2;
}
```

#### Screens changed in Phase 0

| Screen | Change |
|---|---|
| New RFQ pop-up (`RFQBuilder.jsx`) | Air / Sea choice. The pop-up also got its own styles, because it had none before. |
| Book with carrier (`RFQBookingHandoff.jsx`) | For air: airline list, AWB with a live check, flight number, special handling chips (DGR, PER, PIL, AVI, VAL, HEA), chargeable weight box |
| RFQ header | "Air freight" or "Sea freight" chip |
| Booking page | Flight and air waybill instead of vessel and voyage. Removed the made-up voyage "2601W". |
| Shipment page | Flight, MAWB/HAWB, chargeable weight |
| Special handling badge | Reads IATA code lists such as "PER,PIL" |

---

### 3. Phase 1: tracking by air waybill (`5ed302c`)

#### The tracker: `backend/internal/air/tracking.go`

Every tracking source (an airline API, a tracking provider, or the simulator) implements one small interface. The real Lufthansa Cargo and Qatar Airways Cargo adapters will plug in here once their API keys arrive.

```go
type TrackEvent struct {
    Code        string    // BKD, RCS, MAN, DEP, ARR, RCF, NFD, DLV
    Time        time.Time // UTC
    Airport     string    // IATA airport code
    Flight      string
    Description string
}

type Tracker interface {
    Name() string
    Track(ctx context.Context, req TrackRequest) ([]TrackEvent, error)
}
```

**Production never shows made-up events.** The simulator only runs when `APP_ENV` is `development` or `test`. Production answers "not connected yet".

```go
func ResolveTracker() (Tracker, error) {
    env := strings.ToLower(os.Getenv("APP_ENV"))
    provider := strings.ToLower(os.Getenv("AIR_TRACKING_PROVIDER"))
    if (env == "development" || env == "test") && (provider == "" || provider == "simulated") {
        return SimulatedTracker{Now: time.Now}, nil
    }
    return nil, ErrNoTracker // live adapters (LH, QR) are added here
}
```

**From status code to shipment step.** Arriving at a transit airport still counts as in transit. Only arriving at the destination counts as arrived.

```go
func Milestone(code, airport, destination string) string {
    atDestination := destination == "" || strings.EqualFold(airport, destination)
    switch strings.ToUpper(code) {
    case "BKD", "RCS", "MAN":
        return "BOOKED"
    case "DEP":
        return "DEPARTED"
    case "ARR", "RCF":
        if atDestination {
            return "ARRIVED"
        }
        return "IN_TRANSIT"
    case "NFD":
        return "ARRIVED"
    case "DLV":
        return "DELIVERED"
    }
    return "IN_TRANSIT"
}
```

**The simulator** builds a direct-flight timeline around the planned departure (ETD) and arrival (ETA). It returns only events whose time has already passed:

```
BKD  ETD − 48h     RCS  ETD − 8h     MAN  ETD − 3h     DEP  ETD
ARR  ETA           RCF  ETA + 2h     NFD  ETA + 4h     DLV  ETA + 24h
```

#### The sync: `backend/internal/shipments/air_tracking.go`

"Refresh tracking", and the scheduled refresh, send air shipments down a separate air path:

```go
// carrier_tracking_engine.go
if isAirShipment(sh) {
    return e.syncAirTracking(ctx, orgID, sh, actor)
}
```

`syncAirTracking` does this, all inside one database transaction:

1. **No MAWB:** returns "Add the master air waybill (MAWB) number to this shipment to track it."
2. **No tracker:** returns "Live air tracking is not connected yet."
3. **Saves each event once.** Its id is built from AWB, code, airport and time, so refreshing again never duplicates it.
4. **Completes the matching step,** keeping the first actual time. Departure also completes "in transit".
5. **Moves the status forward only,** never backwards.

```go
for _, ev := range events {
    milestone := air.Milestone(ev.Code, ev.Airport, sh.DestinationPort)
    eventID := fmt.Sprintf("%s-%s-%s-%d", awb, ev.Code, ev.Airport, ev.Time.Unix())

    res, _ := tx.ExecContext(ctx, `
        INSERT INTO carrier_tracking_events (org_id, event_id, source_type, carrier_scac, mbl_number,
            milestone_code, event_time, location, raw_description, raw_payload, shipment_id, ...)
        VALUES (...)
        ON DUPLICATE KEY UPDATE updated_at = updated_at`, ...)   // same event twice = no-op
    if n, _ := res.RowsAffected(); n == 1 {
        newEvents++
    }

    targets := []string{milestone}
    if milestone == spec.DEPARTED {
        targets = append(targets, spec.IN_TRANSIT) // a direct flight never reports "in transit" separately
    }
    for _, code := range targets {
        tx.ExecContext(ctx, `
            UPDATE shipment_milestones SET status = 'COMPLETED', actual_date = ?, location = ?, source_event_id = ?
            WHERE shipment_id = ? AND milestone_code = ? AND status <> 'COMPLETED'`, ...)
    }
    if ShouldAdvanceStatus(newStatus, milestone) {
        newStatus = milestone
    }
}
// UPDATE shipments SET status = newStatus ... ; COMMIT
```

#### Other Phase 1 changes

- **Stored events only for air.** Air shipments read their saved events (`trackingProviderFor(sh)` returns the database provider). Before, the ocean simulator showed Rotterdam and Suez events on air shipments.
- **Events never loaded:** an older bug, fixed. Saved tracking events never loaded at all, for air or ocean, because the query read a column that doesn't exist (`received_at`) and failed on empty fields.
- **Delay alerts work for air.** These are "Departure delayed" and "Arrival behind schedule". The vessel-position alert is skipped for air.
- **Air wording:**
  - Journey steps: Booked with Airline → Flight Departed → In Air Transit → Arrived at Destination Airport → Cargo Delivered.
  - Airport names come from the airport directory, for example "Indira Gandhi International (DEL)".
  - Planned arrival and delivery use the destination airport.

---

### 4. Customer status emails (`453cb65`)

When an air shipment moves to **Departed**, **Arrived** or **Delivered**, the customer's contact gets one email about it. Statuses only move forward, so each status is sent once.

#### When it sends: `backend/internal/shipments/air_status_email.go`

The whole check is one query. It returns a row only if all of these are true:

- the company has turned the switch on (migration `154`, **off by default**),
- the customer has not opted out,
- the customer has a contact email.

```go
err := e.db.GetContext(ctx, &to, `
    SELECT c.contact_email, COALESCE(c.contact_name, '') AS contact_name, COALESCE(o.name, '') AS org_name
    FROM shipments s
    JOIN rfqs r ON r.id = s.rfq_id AND r.org_id = s.org_id
    JOIN customers c ON c.id = r.customer_id AND c.org_id = s.org_id
    JOIN organizations o ON o.id = s.org_id
    JOIN org_notification_preferences p ON p.org_id = s.org_id AND p.customer_status_emails = TRUE
    LEFT JOIN customer_communication_preferences cp ON cp.org_id = s.org_id AND cp.customer_id = c.id
    WHERE s.id = ? AND s.org_id = ? AND COALESCE(cp.opt_out, FALSE) = FALSE
        AND c.contact_email IS NOT NULL AND c.contact_email <> ''`, sh.ID, orgID)
if errors.Is(err, sql.ErrNoRows) {
    return // switched off, opted out, or no customer email
}
```

**Simulated events never reach a real customer.** The shipment's activity log notes the email that was held back instead.

```go
if simulated {
    _ = e.repo.CreateActivity(ctx, orgID, "SHIPMENT", sh.ID, spec.SHIPMENT_STATUS_UPDATED,
        fmt.Sprintf("Status email to %s not sent: tracking events are simulated (development only)", to.Email), actor)
    return
}
```

If an email fails to send, the failure is written to the activity log. It never undoes tracking that was already saved.

**What the customer receives:**

```
Subject: Your air shipment SH-494 (DEL → FRA) has departed

Hello Rahul,
Your air shipment SH-494 from DEL to FRA has departed.

Air waybill: 020-12345686
Flight: LH 761
Status: Departed at DEL, 25 Dec 2026, 02:00 UTC
Planned arrival: 25 Dec 2026

Regards,
Freel Global Logistics
```

- **The switch:** Settings → Preferences → Notifications → **Email customers about air shipments**.
- **Mailer:** the existing email service (SMTP or SES) is passed in at start-up with `shipmentsSvc.SetStatusMailer(emailNotifSvc)`.
- **SMTP fix:** plain-text emails sent through SMTP now keep their line breaks.

---

### 5. Tracking page (`6922d65`)

- **Just the shipment list:** the Carrier performance, Sailing schedules and Port arrivals tabs are removed.
- **Real side-panel data:** the side panel used to show invented content for every shipment: an August Rotterdam voyage, four fake documents, and the ship "Maersk Mc-Kinney Moller". It now shows the shipment's real **Steps** (milestones) and **Events** (saved tracking events).
- **Flight for air:** the Carrier column shows the flight for air shipments, and routes show city names ("Delhi → Dubai").

### 6. Email Workspace fixes (`dd22f18`)

Not air-only, but needed for the RFQ email flow:

- **Sending never worked from the browser.** Two bugs caused it:
  - The server didn't allow the `Idempotency-Key` header, so the browser blocked every send.
  - The compose window sent `to/cc/bcc`, but the server reads `to_recipients/cc_recipients/bcc_recipients`.
- **Clear error:** a mailbox that isn't signed in now says "This mailbox is not signed in. Reconnect it in Connected Accounts."
- **Safe email body:** the outgoing body is escaped, so text quoted from an incoming email can't become live HTML.
- **Pinned reply bar:** Reply / Reply All / Forward stay at the bottom of the thread, and the compose window opens as a proper pop-up.
- **Sample data:** a benchmark test had left 500 sample threads in the dev mailbox. They were deleted from the local database, and the test now cleans up after itself.

---

### 7. Air words on bookings (`7682464`)

- **Booking list labels:** the list labelled every carrier reference "MSC:". Air rows now show "Airline ref:", the flight and AWB, and "Airline code" instead of SCAC.
- **Update box example:** the dev "Simulate carrier update" box gives a flight example on air shipments.

### 8. Delay emails to customers (`e58f5ca`)

After each air refresh, `backend/internal/shipments/air_delay.go` compares the airline's events with the planned departure and arrival. A slip of more than 2 hours is saved as a shipment problem, and the customer gets one email. Four cases count:

- departed late
- not departed yet
- arrived late
- not arrived yet

**How the repeat check works:** the problem's unique key (shipment, type, source) is the "already told" record. A second refresh can't insert it again, so no second email goes out.

```go
if err := e.repo.CreateException(ctx, ex); err != nil {
    continue // already recorded (and emailed) on an earlier refresh: never email without a record
}
e.emailCustomer(ctx, orgID, sh, simulated, actor, "Delay", ...)
```

**Same rules as status emails:** the company switch must be on, the customer must not have opted out, and simulated events are never emailed. Status and delay emails share one sender, `emailCustomer`.

### 9. Air waybills and connecting flights (`2a701fc`)

- **Panel:** a new "Air waybills & flights" panel on the shipment Overview. It holds:
  - the MAWB, with a live check-digit check
  - the HAWB
  - the flights in order, with "Add connecting flight"
- **API:** `GET/PUT /api/v1/shipments/{id}/air-details` saves everything in one transaction.
- **Database:** migration 155 adds `shipment_flight_legs`. `shipments.flight_number` keeps the first flight, so lists and tracking work unchanged.
- **Rules:** in `air.ValidateLegs`. Flights must join up, start at the origin, end at the destination, and keep their times in order. At most 6 flights.
- **Flight numbers:** `air.NormalizeFlight` tidies them to "QR 557". The airline code needs a letter, so "557" is refused.

### 10. Airline offers on the RFQ Quotes tab (`014526e`)

- **Plug-in point:** `air.OfferProvider` (`backend/internal/air/offers.go`), the same idea as `air.Tracker`. The chosen marketplace's adapter goes here.
  - **Production:** answers "not connected yet".
  - **Development:** a simulator. Its offers are the same each time for a route and are marked as made up.
- **API:** `GET /api/v1/rfqs/{id}/air-offers` prices the RFQ on its chargeable weight.
- **Screen:** on an air RFQ's Quotes tab, offers are listed cheapest first. Pick one, set your price (20% on top by default; it must beat the airline price), then "Add as carrier quote". The usual approve and choose-for-customer flow continues from the quotes table.

### Tests added for air

| Test | Checks |
|---|---|
| `backend/internal/air/air_test.go` | AWB check digit, chargeable weight, mode, status-to-step mapping, simulator returns only past events, production gets no simulator |
| `backend/internal/shipments/air_tracking_test.go` | Air shipments read stored events only |
| `backend/internal/shipments/air_status_email_test.go` | Email sent when switched on; nothing when off or opted out; nothing for simulated events; no email for "booked" |
| `frontend/src/__tests__/utils/air.test.js` | Same AWB and weight rules in the browser |

**Checked by hand on the local backend:**
- Qatar, Lufthansa and Emirates test shipments.
- Refreshing tracking twice: no duplicates.
- A missing MAWB, and late shipments raising alerts.
- The email switch on, off and opted out.

### Settings and setup for air

| Setting | Where | Meaning |
|---|---|---|
| `FEATURE_OCEAN_CARRIERS` / `VITE_FEATURE_OCEAN_CARRIERS` | server / website | `true` brings the shipping-line screens back |
| `AIR_TRACKING_PROVIDER` | server | Empty or `simulated` uses the simulator in development and test only |
| `TRACKING_AUTO_REFRESH_ENABLED` | server | Turns on scheduled tracking refresh |
| `MAIL_PROVIDER` + SMTP/SES details | server | Required in production; the server refuses to start without it |
| Migrations `152`, `153`, `154` | server database | Run `cd backend && go run ./cmd/migrate up` before deploying |

---

## Part 2: Earlier work on the platform

In short, in the order it was done:

1. **Security fixes:**
   - Demo mode no longer turns on by itself.
   - The inbound email webhook needs the service key.
   - CORS only allows known websites.
   - Email HTML is cleaned with DOMPurify.
   - The public `login_bypass.html` page was deleted.
2. **Public website:**
   - 6 calculators.
   - 6 reference pages (container sizes, ports, airports, dangerous goods, HSN codes, country trade profiles).
   - 6 guides (including Sea Freight and Customs Clearance).
   - Trade Intelligence hub and menu.
   - Services and Solutions pages that describe the real product, with no invented figures, logos or testimonials.
   - Contact and Request Demo pages that really save what is sent.
   - Page titles, `sitemap.xml`, pages loading on demand, and compressed images.
3. **Roles and permissions:**
   - The menu, page access and every API check the user's role.
   - Nobody can make themselves Super Admin.
   - Search results are filtered by permission.
4. **Data isolation:** lead notes and campaigns can no longer reach another company's data.
5. **Dashboard sections reworked against real data:**
   - Schedules, Shipments, RFQs, Bookings and Quotations.
   - Each section had its made-up values removed, its filters fixed, and its wording made plain.
   - Quotations got the full approve → send → customer answer flow.
6. **Testing:**
   - An end-to-end business journey script (lead → RFQ → quote → booking → shipment → invoice → payment): 33 of 33 checks pass.
   - All frontend unit tests pass.
   - CI was set up with a MySQL database.
7. **Team onboarding:**
   - Invites are sent from support@logisticshq.in.
   - Only team members' mailboxes can be connected.
   - The Email Workspace shows only freight mail.
8. **Zoom and layout:** every dashboard page fits from zoomed out to about 125% zoomed in. The Roles page and Settings pages were redesigned.

---

## Part 3: What is still open

**Needs your team.** The steps are in `LogisticsHQ-Airline-Setup-Steps.pdf`.

- **Airline tracking access:** Lufthansa Cargo and Qatar Airways Cargo tracking API keys. These unlock live tracking.
- **Long-tail tracking:** a tracking provider for the other airlines (Shipsgo, TrackingMore or Parcels).
- **Booking marketplace:** choose one for Phase 2 booking (CargoAi, cargo.one or WebCargo).
- **Real mailbox:** connect one (Gmail or Outlook) to see and send real email.
- **Production mail provider:** set `MAIL_PROVIDER`, with support@logisticshq.in verified.
- **Deploy:** decide on `VITE_DEMO_MODE`, then deploy with the Vercel CLI.

**Next development, once access arrives:**

- **Live adapters:** Lufthansa and Qatar tracking adapters behind `air.ResolveTracker`.
- **Phase 2:** write the chosen marketplace's adapter behind `air.ResolveOfferProvider`, then booking through it.
- **Phase 3:** direct airline booking. **Phase 4:** e-AWB and ONE Record.
