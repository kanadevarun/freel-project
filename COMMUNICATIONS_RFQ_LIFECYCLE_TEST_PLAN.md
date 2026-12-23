# LOGISTICSHQ RFQ LIFECYCLE & CUSTOMER COMMUNICATION TEST PLAN

**Document Reference:** `COMMUNICATIONS_RFQ_LIFECYCLE_TEST_PLAN.md`  
**Task:** Task 14 — LogisticsHQ RFQ Lifecycle and Customer Communication Automation  
**Date:** 2026-11-14  
**Coverage Scope:** 105 Structured Test Scenarios across 7 Mandatory Operational Categories  

---

## Category 1: Inbound Email RFQ Extraction & Candidate Detection (Scenarios 1–15)

1. **TC-CAT1-01:** Customer sends standard FCL ocean freight request (origin, destination, 2x40HC, target date). Verify AI assigns intent `RFQ_REQUEST` with confidence > 0.90.
2. **TC-CAT1-02:** Email subject specifies "Urgent: Rate inquiry Shanghai to Rotterdam". Verify route parsing extracts `CNSHA` and `NLRTM`.
3. **TC-CAT1-03:** Inbound email contains multimodal language (e.g. "Air freight if ocean transit > 25 days"). Verify extraction flags primary mode as `OCEAN` with fallback notes.
4. **TC-CAT1-04:** Non-logistics marketing email arrives in inbox. Verify classification marks `is_logistics_related: false` and smart filtering excludes it from RFQ candidates.
5. **TC-CAT1-05:** Customer requests breakbulk machinery cargo without standard container type. Verify equipment parsed as `SPECIAL_HANDLING` or `Breakbulk`.
6. **TC-CAT1-06:** Email contains signature with customer company and phone number. Verify sender contact extraction extracts company name for CRM auto-matching.
7. **TC-CAT1-07:** Multiple origins listed (e.g. "Quote either Ningbo or Qingdao to Santos"). Verify ambiguity detection flags origin as `AMBIGUOUS`.
8. **TC-CAT1-08:** Low-confidence inquiry (casual mention of shipping without cargo details). Verify AI confidence score < 0.80 and review status flagged for manual inspection.
9. **TC-CAT1-09:** Email received from unknown prospective customer. Verify Lead creation suggestion is populated without automatic RFQ creation.
10. **TC-CAT1-10:** Inbound email with PDF bill of lading attachment. Verify attachment telemetry captures document presence and parses cargo description.
11. **TC-CAT1-11:** Dangerous goods inquiry (UN 1993, Class 3 Flammable Liquid). Verify `is_dangerous_goods: true` and class extracted into special requirements.
12. **TC-CAT1-12:** Temperature-controlled reefer cargo request (-18°C frozen seafood). Verify container type set to `40HR` or `REEFER` with temperature constraint.
13. **TC-CAT1-13:** Rate request contains gross weight in metric tons (e.g. "24 MT per box"). Verify conversion to kilograms (`24,000 kg`).
14. **TC-CAT1-14:** Rate request contains volume in cubic meters (e.g. "55 CBM"). Verify volume extraction captures `55.0 CBM`.
15. **TC-CAT1-15:** Duplicate email sent to two connected company mailboxes. Verify thread deduplication prevents duplicate AI insight generation.

---

## Category 2: Missing & Ambiguous Freight Requirement Clarification (Scenarios 16–30)

16. **TC-CAT2-16:** Customer omits Incoterms. Verify missing fields list includes `Incoterms`.
17. **TC-CAT2-17:** Customer omits origin port. Verify missing fields list includes `Origin`.
18. **TC-CAT2-18:** Customer omits cargo ready date / target departure. Verify missing fields includes `TargetDate`.
19. **TC-CAT2-19:** Customer specifies "Rotterdam" but does not specify container size. Verify `ContainerType` flagged as missing.
20. **TC-CAT2-20:** Customer provides ambiguous destination ("Either Hamburg or Antwerp"). Verify `Destination` marked `AMBIGUOUS`.
21. **TC-CAT2-21:** Forwarder clicks "Ask Clarification" in AI insights card. Verify `communicationsService.generateClarification` produces professional clarification text.
22. **TC-CAT2-22:** Clarification draft generated. Verify it explicitly references only the missing parameters (e.g. "Could you please confirm the required Incoterms (e.g., FOB or CIF)?").
23. **TC-CAT2-23:** Clarification draft pre-populates in `EmailComposerModal` with `mode: 'reply'` and recipient preset to customer.
24. **TC-CAT2-24:** Forwarder edits clarification body in composer before dispatch. Verify updated text is preserved.
25. **TC-CAT2-25:** Forwarder cancels clarification composer. Verify zero outbound emails are sent.
26. **TC-CAT2-26:** AI clarification engine disabled in organization settings (`clarification_drafts_enabled: false`). Verify clarification draft button is gracefully hidden or disabled.
27. **TC-CAT2-27:** Multiple missing fields (Origin, Incoterms, Ready Date). Verify clarification email numbers the questions clearly in bullet format.
28. **TC-CAT2-28:** Dispatched clarification email is appended to `comm_messages` as `is_outbound: true` and linked to thread.
29. **TC-CAT2-29:** Customer does not reply within 48 hours. Verify thread remains visible in "Awaiting Customer Clarification" state without expiring RFQ candidate.
30. **TC-CAT2-30:** Strict safety check: Verify AI never dispatches clarification emails without explicit forwarder "Send" button click.

---

## Category 3: Human Review, Validation & Controlled RFQ Creation (Scenarios 31–45)

31. **TC-CAT3-31:** Forwarder clicks "Review & Create RFQ" from AI insights card. Verify `ReviewAndCreateRfqModal` opens.
32. **TC-CAT3-32:** Extracted parameters pre-populate in review form fields (Origin, Destination, Incoterms, Equipment, Cargo description, Weight, Volume).
33. **TC-CAT3-33:** Forwarder alters origin from "Shanghai" to "Ningbo (CNNGB)". Verify edited value overrides AI extraction.
34. **TC-CAT3-34:** Forwarder attempts submission without customer ID. Verify validation error prevents submission.
35. **TC-CAT3-35:** Forwarder selects existing CRM customer from dropdown. Verify customer ID associated.
36. **TC-CAT3-36:** Forwarder clicks "Confirm & Create RFQ". Verify `POST /api/v1/communications/insights/{id}/create-rfq` executes.
37. **TC-CAT3-37:** Verify generated RFQ record in `rfqs` table contains `stage: 'RFQ'`, `status: 'DRAFT'`.
38. **TC-CAT3-38:** Verify `comm_rfq_associations` link is inserted matching thread ID to new RFQ ID.
39. **TC-CAT3-39:** Verify AI insight `review_status` transitions from `PENDING` to `REVIEWED_RFQ_CREATED`.
40. **TC-CAT3-40:** Verify AI insight `created_rfq_id` stores reference to new RFQ.
41. **TC-CAT3-41:** Verify RFQ item in `rfq_items` stores cargo description, container count, weight, and volume.
42. **TC-CAT3-42:** Forwarder dismisses AI insight without creating RFQ. Verify `review_status` transitions to `DISMISSED`.
43. **TC-CAT3-43:** Attempting to create RFQ from already reviewed insight. Verify idempotent handling or graceful error.
44. **TC-CAT3-44:** UI feedback banner notifies user with direct link: "RFQ-2026-XXXX created successfully".
45. **TC-CAT3-45:** Strict safety check: Verify no RFQ record is created directly by AI without authorized user form submission.

---

## Category 4: Inbound Reply Matching & Continuous RFQ Parameter Update (Scenarios 46–60)

46. **TC-CAT4-46:** Customer replies to clarification email stating "Terms are CIF Rotterdam". Verify thread continuity links message to active RFQ.
47. **TC-CAT4-47:** AI detects delta between customer reply and existing RFQ parameters (`incoterms`: `null` -> `CIF`).
48. **TC-CAT4-48:** Pending change record generated in `comm_shipment_changes` with `field_name: 'incoterms'`, `new_value: 'CIF'`, `status: 'PENDING_APPROVAL'`.
49. **TC-CAT4-49:** Parameter alert banner appears in Message Reader: "Shipment Parameter Changes Detected".
50. **TC-CAT4-50:** Forwarder clicks "Review Changes". Modal displays previous value vs proposed new value.
51. **TC-CAT4-51:** Forwarder clicks "Approve" on Incoterms change. Verify `rfqs.incoterms` updated in DB and change marked `APPROVED`.
52. **TC-CAT4-52:** Customer replies with updated container count ("Increase from 2 to 4 containers").
53. **TC-CAT4-53:** Change detected for `container_count`: previous = `2`, new = `4`.
54. **TC-CAT4-54:** Forwarder clicks edit button on proposed container count, modifies to `3`, and clicks Save. Verify `comm_shipment_changes.new_value` updated to `3`.
55. **TC-CAT4-55:** Forwarder clicks "Approve" on modified change. Verify `rfq_items.quantity` set to `3`.
56. **TC-CAT4-56:** Forwarder clicks "Reject" on destination change. Verify `comm_shipment_changes.status` set to `REJECTED` and RFQ destination left untouched.
57. **TC-CAT4-57:** Multiple pending changes (Origin, Target Date, Volume). Forwarder clicks "Approve All Pending". Verify all changes applied atomically.
58. **TC-CAT4-58:** RFQ audit timeline records reviewer user ID and timestamp for approved parameter updates.
59. **TC-CAT4-59:** Message reader dynamically refreshes RFQ context card reflecting approved changes.
60. **TC-CAT4-60:** Strict safety check: Verify customer email text NEVER overwrites active RFQ values silently without human approval.

---

## Category 5: Quotation Workflow & Customer Proposal Outbound Communication (Scenarios 61–75)

61. **TC-CAT5-61:** Pricing desk adds carrier quote in RFQ module (`rfq_quotes`) and approves it.
62. **TC-CAT5-62:** Forwarder opens RFQ-associated email thread in Email Workspace.
63. **TC-CAT5-63:** CRM strip displays "Draft Quotation" button with quote reference.
64. **TC-CAT5-64:** Forwarder clicks "Draft Quotation". API calls `POST /api/v1/communications/rfqs/{id}/prepare-quotation-draft`.
65. **TC-CAT5-65:** Endpoint queries approved quote details (Carrier: MSC, Total Sell Price: $2,100, Free Days: 7, Transit Time: 24 days).
66. **TC-CAT5-66:** Outbound composer opens with subject `Freight Quotation Proposal — RFQ-XXXX (Origin to Destination)`.
67. **TC-CAT5-67:** Quotation email body contains itemized rate breakdown (Ocean Freight, Origin Fees, Destination Fees, Total).
68. **TC-CAT5-68:** Quotation email contains validity expiration date (14 days from quote approval).
69. **TC-CAT5-69:** Quotation email specifies port demurrage/detention free days.
70. **TC-CAT5-70:** Forwarder reviews proposal in composer and modifies customized note for customer.
71. **TC-CAT5-71:** Forwarder clicks "Send Email". Outbound operation processed via connected mailbox provider (Gmail / Graph).
72. **TC-CAT5-72:** Outbound email saved in `comm_messages` and linked to thread with `is_outbound: true`.
73. **TC-CAT5-73:** RFQ status remains synchronized; activity log logs quotation dispatch.
74. **TC-CAT5-74:** Forwarder saves quotation email as draft without sending. Verify draft preserved in `comm_drafts`.
75. **TC-CAT5-75:** Strict safety check: AI NEVER invents freight prices or profit margins. Proposal is strictly derived from pricing desk quote record.

---

## Category 6: Customer Quotation Response Intent Classification & Booking Transition (Scenarios 76–90)

76. **TC-CAT6-76:** Customer responds "We approve the quotation. Please proceed with booking."
77. **TC-CAT6-77:** AI classifies inbound response intent as `QUOTATION_ACCEPTED` (confidence > 0.90).
78. **TC-CAT6-78:** Message Reader displays green customer quote response banner: "Customer Accepted Quotation Proposal".
79. **TC-CAT6-79:** Banner displays "View RFQ Lifecycle" button linking directly to RFQ detail page.
80. **TC-CAT6-80:** Forwarder clicks "View RFQ Lifecycle" and advances RFQ stage to `BOOKING`.
81. **TC-CAT6-81:** Customer responds "Rate is too high, can you offer a discount on ocean freight?"
82. **TC-CAT6-82:** AI classifies intent as `PRICE_NEGOTIATION` with amber guidance banner.
83. **TC-CAT6-83:** Forwarder routes customer counter-offer to pricing desk for secondary quotation.
84. **TC-CAT6-84:** Customer responds "Does this rate include destination terminal handling charges?"
85. **TC-CAT6-85:** AI classifies intent as `MORE_INFO_REQUESTED` with blue clarification guidance banner.
86. **TC-CAT6-86:** Customer responds "We decided to cancel this shipment."
87. **TC-CAT6-87:** AI classifies intent as `QUOTATION_REJECTED` with red notification banner.
88. **TC-CAT6-88:** Customer sends booking confirmation with shipping instruction details. AI classifies intent as `BOOKING_CONFIRMATION`.
89. **TC-CAT6-89:** Forwarder initiates carrier booking request with carrier API (MSC / ONE).
90. **TC-CAT6-90:** Strict safety check: System NEVER auto-advances RFQ stage or issues carrier bookings automatically on AI intent alone.

---

## Category 7: Multi-Tenant Isolation, Private Mailbox Security & Human Confirmation Enforcement (Scenarios 91–105)

91. **TC-CAT7-91:** User in Org A attempts to access RFQ quotation draft for Org B RFQ. Verify HTTP 404 / 403.
92. **TC-CAT7-92:** User in Org A attempts to approve shipment change in Org B. Verify HTTP 404 / 403.
93. **TC-CAT7-93:** Employee connects private personal mailbox (`access_level: PRIVATE`). Verify other organization users cannot view or send quotes from that mailbox.
94. **TC-CAT7-94:** Shared team mailbox (`access_level: SHARED_TEAM`). Verify authorized Operations and Sales roles can collaborate on quotation drafts.
95. **TC-CAT7-95:** Email headers and subject inputs sanitized against CRLF injection attacks.
96. **TC-CAT7-96:** Recipient email addresses validated against RFC 5322 compliance before dispatch.
97. **TC-CAT7-97:** HTML body sanitized with DOMParser to prevent stored XSS attacks.
98. **TC-CAT7-98:** Attempting to update shipment change with empty value. Verify HTTP 400 rejection.
99. **TC-CAT7-99:** Attempting to bulk approve empty change list. Verify HTTP 400 rejection.
100. **TC-CAT7-100:** Idempotent send operations enforced via `Idempotency-Key` header.
101. **TC-CAT7-101:** Desktop viewport (1280px) renders 3-column layout (Folders, Conversations, Message Reader) without horizontal scroll.
102. **TC-CAT7-102:** Tablet viewport (768px) preserves navigation drawer and readable diff table.
103. **TC-CAT7-103:** Mobile viewport (375px) renders full-width cards with accessible touch buttons.
104. **TC-CAT7-104:** CRM timeline suppresses sensitive message previews when mailbox privacy is active.
105. **TC-CAT7-105:** Comprehensive audit trail: Every RFQ creation, parameter modification, and quotation dispatch stores user ID, timestamp, and action telemetry.
