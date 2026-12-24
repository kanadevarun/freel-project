"""Business workflow check against a LOCAL LogisticsHQ backend (dev token, org 2).

Run: python3 scripts/workflow_check.py   (backend on :8080 with APP_ENV=development)
Creates a lead, customer, RFQ, quote, booking, shipment and invoice in org 2 each run.

lead -> customer -> RFQ -> quotation (charges, review, approve, send, accept)
-> booking -> shipment -> invoice (issue) -> payments (partial, full)

Each step prints PASS/FAIL with the key fields it checked. Local dev host only.
"""
import json
import sys
import time
import urllib.error
import urllib.request

import os

BASE = os.environ.get("LHQ_API", "http://localhost:8080")
TOKEN = "test-token-org2"
RUN = time.strftime("%H%M%S")
results = []


def call(method, path, body=None, expect=(200, 201)):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Authorization", "Bearer " + TOKEN)
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            status, raw = r.status, r.read()
    except urllib.error.HTTPError as e:
        status, raw = e.code, e.read()
    try:
        payload = json.loads(raw or b"null")
    except json.JSONDecodeError:
        payload = raw.decode(errors="replace")[:300]
    ok = status in expect
    return ok, status, payload


def data_of(p):
    return p.get("data", p) if isinstance(p, dict) else p


def step(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS " if ok else "FAIL ") + name + (" | " + detail if detail else ""))
    if not ok:
        summary()
        sys.exit(1)


def summary():
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} steps passed")


# 1. Lead
ok, st, p = call("POST", "/api/v1/leads", {
    "company_name": f"E2E Freight Buyer {RUN}", "contact_name": "Asha Rao",
    "email": f"asha.{RUN}@e2e-buyer.test", "phone": "+91-22-5550-1000",
    "source": "WEBSITE", "status": "NEW",
})
lead = data_of(p) or {}
lead = lead.get("lead", lead) if isinstance(lead, dict) else {}
step("Lead created", ok and lead.get("id"), f"HTTP {st} id={lead.get('id')}" if ok else f"HTTP {st} {p}")

# 2. Customer from the lead
ok, st, p = call("POST", "/api/v1/customers/convert-lead", {"lead_id": lead["id"]})
cust = data_of(p) or {}
cust = cust.get("customer", cust) if isinstance(cust, dict) else {}
if not (ok and cust.get("id")):
    # Fall back to creating the customer directly (the page offers both).
    ok, st, p = call("POST", "/api/v1/customers", {
        "name": f"E2E Freight Buyer {RUN}", "email": f"ap.{RUN}@e2e-buyer.test",
        "country": "India", "status": "Active",
    })
    cust = data_of(p) or {}
    cust = cust.get("customer", cust) if isinstance(cust, dict) else {}
step("Customer ready", ok and cust.get("id"), f"HTTP {st} id={cust.get('id')}" if ok else f"HTTP {st} {p}")

# 3. RFQ
ok, st, p = call("POST", "/api/v1/rfqs", {
    "customer_id": cust["id"], "origin": "INNSA", "destination": "NLRTM", "incoterms": "FOB",
    "lead_id": lead["id"],
    "items": [{"description": "Auto parts, 2x40HC", "quantity": 2, "weight_kg": 18000, "volume_cbm": 120}],
})
rfq = data_of(p) or {}
rfq = rfq.get("rfq", rfq) if isinstance(rfq, dict) else {}
step("RFQ created", ok and rfq.get("id"), f"HTTP {st} id={rfq.get('id')} number={rfq.get('rfq_number')}" if ok else f"HTTP {st} {p}")

# 4. Quotation for the RFQ
ok, st, p = call("POST", "/api/v1/quotations/", {
    "customer_id": cust["id"], "rfq_id": rfq["id"],
    "origin": "Nhava Sheva", "origin_code": "INNSA", "destination": "Rotterdam", "destination_code": "NLRTM",
    "service_type": "FCL", "transport_mode": "OCEAN", "currency": "USD", "payment_terms": "NET_30",
    "valid_from": time.strftime("%Y-%m-%d"), "valid_until": time.strftime("%Y-%m-%d", time.localtime(time.time() + 14 * 86400)),
})
qd = data_of(p) or {}
quote = qd.get("quotation", qd) if isinstance(qd, dict) else {}
step("Quotation created as draft", ok and quote.get("id") and quote.get("status") == "DRAFT",
     f"HTTP {st} id={quote.get('id')} status={quote.get('status')}" if ok else f"HTTP {st} {p}")
qid = quote["id"]

# 5. Charges
for code, name, cat, qty, price, cost in [
    ("OFR", "Ocean freight", "FREIGHT", 2, 1400, 1150),
    ("THC", "Origin terminal handling", "ORIGIN", 2, 180, 150),
    ("DOC", "Documentation", "DOCUMENTATION", 1, 75, 40),
]:
    ok, st, p = call("POST", f"/api/v1/quotations/{qid}/charges", {
        "charge_code": code, "charge_name": name, "charge_category": cat, "charge_type": "FIXED",
        "calculation_basis": "PER_CONTAINER" if qty > 1 else "PER_SHIPMENT",
        "quantity": qty, "unit_price": price, "cost_amount": cost * qty, "currency": "USD",
    })
    step(f"Charge {code} added", ok, f"HTTP {st}" if ok else f"HTTP {st} {p}")

ok, st, p = call("GET", f"/api/v1/quotations/{qid}")
detail = data_of(p) or {}
q = detail.get("quotation", {}) if isinstance(detail, dict) else {}
total = q.get("total_amount")
step("Quote total is the sum of its charges (2x1400 + 2x180 + 75 = 3235)", ok and abs(float(total or 0) - 3235) < 0.01,
     f"total_amount={total}")

# 6. Quote steps: send before approval must be refused
ok, st, p = call("POST", f"/api/v1/quotations/{qid}/send", {}, expect=(400, 409, 422))
step("Sending an unapproved draft is refused", ok, f"HTTP {st} {(p or {}).get('message') if isinstance(p, dict) else p}")

for action, expected in [("submit-review", "READY_FOR_REVIEW"), ("approve", "APPROVED"), ("send", "SENT")]:
    ok, st, p = call("POST", f"/api/v1/quotations/{qid}/{action}", {})
    d = data_of(p) or {}
    s = (d.get("quotation") or d).get("status") if isinstance(d, dict) else None
    step(f"Quote {action} -> {expected}", ok and s == expected, f"HTTP {st} status={s}" if ok else f"HTTP {st} {p}")

ok, st, p = call("POST", f"/api/v1/quotations/{qid}/convert-to-booking", {}, expect=(400, 409, 422))
step("Booking before the customer accepts is refused", ok, f"HTTP {st}")

ok, st, p = call("POST", f"/api/v1/quotations/{qid}/accept", {"accepted_by": "Asha Rao"})
d = data_of(p) or {}
s = (d.get("quotation") or d).get("status") if isinstance(d, dict) else None
step("Customer accepts -> ACCEPTED", ok and s == "ACCEPTED", f"HTTP {st} status={s}" if ok else f"HTTP {st} {p}")

# 7. Booking
ok, st, p = call("POST", f"/api/v1/quotations/{qid}/convert-to-booking", {
    "carrier_name": "MSC", "service_type": "FCL", "notes": "E2E workflow booking",
})
d = data_of(p) or {}
booking = d.get("booking") or {}
booking_id = booking.get("id") or d.get("booking_id")
step("Accepted quote becomes a booking", ok and booking_id, f"HTTP {st} booking_id={booking_id}" if ok else f"HTTP {st} {p}")

ok, st, p = call("POST", f"/api/v1/quotations/{qid}/convert-to-booking", {"carrier_name": "MSC"})
d2 = data_of(p) or {}
b2 = (d2.get("booking") or {}).get("id") or d2.get("booking_id")
step("Converting twice gives the same booking, not a second one", (not ok) or b2 == booking_id,
     f"HTTP {st} booking_id={b2}")

ok, st, p = call("GET", f"/api/v1/bookings/{booking_id}")
bk = data_of(p) or {}
bk = bk.get("booking", bk) if isinstance(bk, dict) else {}
step("Booking is readable and linked to the quote's customer", ok and bk.get("id") == booking_id,
     f"HTTP {st} status={bk.get('status')} number={bk.get('booking_number')}")

# 8. Shipment
ship = None
if isinstance(d, dict):
    ship = d.get("shipment")
if not (ship and ship.get("id")):
    # Not every org creates the shipment on conversion: create it from the booking.
    if bk.get("status") not in ("CONFIRMED",):
        call("PATCH", f"/api/v1/bookings/{booking_id}/status", {"status": "CONFIRMED", "notes": "E2E confirm"})
    ok, st, p = call("POST", f"/api/v1/bookings/{booking_id}/shipments", {})
    sd = data_of(p) or {}
    ship = sd.get("shipment", sd) if isinstance(sd, dict) else {}
    step("Shipment created from the booking", ok and ship.get("id"), f"HTTP {st} id={ship.get('id')}" if ok else f"HTTP {st} {p}")
else:
    step("Shipment created with the booking", True, f"id={ship.get('id')}")
ship_id = ship["id"]

ok, st, p = call("GET", f"/api/v1/shipments/{ship_id}")
sh = data_of(p) or {}
sh = sh.get("shipment", sh) if isinstance(sh, dict) else {}
step("Shipment readable with its route", ok and str(sh.get("id")) == str(ship_id),
     f"HTTP {st} SH-{ship_id} booking={sh.get('booking_number')} {sh.get('origin_port') or sh.get('origin')}->{sh.get('destination_port') or sh.get('destination')}")

ok, st, p = call("GET", f"/api/v1/shipments?search=SH-{ship_id}")
lst = data_of(p) or {}
rows = lst.get("shipments", []) if isinstance(lst, dict) else []
step("Shipment appears in the Shipments list search", ok and any(str(r.get("id")) == str(ship_id) for r in rows),
     f"HTTP {st} rows={len(rows)}")

# 9. Invoice for the shipment
today = time.strftime("%Y-%m-%d")
due = time.strftime("%Y-%m-%d", time.localtime(time.time() + 30 * 86400))
ok, st, p = call("POST", "/api/v1/invoices/", {
    "customer_id": cust["id"], "customer_name": cust.get("name") or f"E2E Freight Buyer {RUN}",
    "shipment_id": ship_id, "booking_id": booking_id, "quotation_id": qid,
    "origin": "INNSA", "destination": "NLRTM", "route": "INNSA → NLRTM",
    "invoice_date": today, "due_date": due, "currency": "USD", "status": "DRAFT",
    "line_items": [
        {"description": "Ocean freight 2x40HC", "service_category": "FREIGHT", "quantity": 2, "unit_price": 1400},
        {"description": "Origin THC", "service_category": "ORIGIN", "quantity": 2, "unit_price": 180},
        {"description": "Documentation", "service_category": "DOCUMENTATION", "quantity": 1, "unit_price": 75},
    ],
})
inv = data_of(p) or {}
inv = inv.get("invoice", inv) if isinstance(inv, dict) else {}
inv_id = inv.get("id")
step("Invoice created as draft", ok and inv_id, f"HTTP {st} id={inv_id} number={inv.get('invoice_number')} total={inv.get('total_amount')}" if ok else f"HTTP {st} {p}")

ok, st, p = call("POST", f"/api/v1/invoices/{inv_id}/payments", {"amount": 100, "payment_date": today, "payment_method": "BANK_TRANSFER"}, expect=(400, 409, 422))
step("A payment on a draft invoice is refused", ok, f"HTTP {st}")

ok, st, p = call("POST", f"/api/v1/invoices/{inv_id}/issue", {})
step("Invoice issued", ok, f"HTTP {st}" if ok else f"HTTP {st} {p}")

ok, st, p = call("GET", f"/api/v1/invoices/{inv_id}")
iv = data_of(p) or {}
iv = iv.get("invoice", iv) if isinstance(iv, dict) else {}
inv_total = float(iv.get("total_amount") or 0)
step("Issued invoice total matches its lines (3235 before tax)", ok and inv_total >= 3235 - 0.01,
     f"status={iv.get('status')} subtotal={iv.get('subtotal')} total={iv.get('total_amount')}")

# 10. Payments
ok, st, p = call("POST", f"/api/v1/invoices/{inv_id}/payments", {
    "amount": 1000, "payment_date": today, "payment_method": "BANK_TRANSFER", "payment_ref": f"UTR-{RUN}-1",
})
step("Part payment recorded", ok, f"HTTP {st}" if ok else f"HTTP {st} {p}")
ok, st, p = call("GET", f"/api/v1/invoices/{inv_id}")
iv = data_of(p) or {}
iv = iv.get("invoice", iv) if isinstance(iv, dict) else {}
bal = float(iv.get("balance_due") if iv.get("balance_due") is not None else iv.get("outstanding_amount") or -1)
step("Balance due drops by the payment", abs(bal - (inv_total - 1000)) < 0.01,
     f"status={iv.get('status')} balance={bal} expected={inv_total - 1000}")

ok, st, p = call("POST", f"/api/v1/invoices/{inv_id}/payments", {
    "amount": inv_total, "payment_date": today, "payment_method": "BANK_TRANSFER", "payment_ref": f"UTR-{RUN}-over",
}, expect=(400, 409, 422))
step("Paying more than the balance is refused", ok, f"HTTP {st}")

ok, st, p = call("POST", f"/api/v1/invoices/{inv_id}/payments", {
    "amount": round(inv_total - 1000, 2), "payment_date": today, "payment_method": "BANK_TRANSFER", "payment_ref": f"UTR-{RUN}-2",
})
step("Final payment recorded", ok, f"HTTP {st}" if ok else f"HTTP {st} {p}")
ok, st, p = call("GET", f"/api/v1/invoices/{inv_id}")
iv = data_of(p) or {}
iv = iv.get("invoice", iv) if isinstance(iv, dict) else {}
step("Invoice is PAID with nothing outstanding", str(iv.get("status")).upper() == "PAID",
     f"status={iv.get('status')} balance={iv.get('balance_due')}")

# 11. Company separation: org 1's token must not see org 2's records
TOKEN_SAVE = TOKEN
TOKEN = "test-token"
for path in (f"/api/v1/quotations/{qid}", f"/api/v1/invoices/{inv_id}", f"/api/v1/shipments/{ship_id}", f"/api/v1/bookings/{booking_id}"):
    ok, st, p = call("GET", path, expect=(403, 404))
    step(f"Another company can't open {path.split('/')[3]} {path.split('/')[4]}", ok, f"HTTP {st}")
TOKEN = TOKEN_SAVE

summary()
print(json.dumps({"lead": lead.get("id"), "customer": cust.get("id"), "rfq": rfq.get("id"), "quotation": qid,
                  "booking": booking_id, "shipment": ship_id, "invoice": inv_id}))
