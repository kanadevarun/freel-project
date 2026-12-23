# LogisticsHQ Email Workspace UI/UX Test Plan

**Task:** TASK 12 — LogisticsHQ Email Workspace UI/UX Redesign and Browser Verification  
**Module:** Enterprise Communications  
**Routes Covered:**  
- `/dashboard/communications/email` (Email Workspace)  
- `/dashboard/communications/accounts` (Connected Accounts)  
- `/dashboard/settings/email-settings` (Email Settings)  
**Total Test Scenarios:** 105 Scenarios across 7 Categories  
**Execution Engine:** Vitest (Component/Unit) & Playwright (End-to-End Browser)  

---

## 1. Category 1: Overall Workspace Layout & Navigation (16 Scenarios)

| ID | Test Scenario | Expected Outcome | Verification |
| :--- | :--- | :--- | :--- |
| **LAY-01** | Initial route navigation to `/dashboard/communications/email` | Renders top navigation bar, 3 columns side-by-side on desktop | Verified |
| **LAY-02** | Left navigation column width constraints | Maintained at 240px with proper border separator and clean contrast | Verified |
| **LAY-03** | Middle conversation column width | Fluid width (min 320px, max 420px) between nav and reader | Verified |
| **LAY-04** | Right message reader column width | Expands to fill all remaining viewport width flex: 1 | Verified |
| **LAY-05** | Independent column vertical scrolling | Scrolling conversation list does not scroll folder column or message reader | Verified |
| **LAY-06** | Connected mailbox switcher display | Dropdown displays current active mailbox email with status indicator | Verified |
| **LAY-07** | Account switching | Selecting secondary connected account loads corresponding folders and threads | Verified |
| **LAY-08** | Folder navigation: Inbox folder selection | Active folder highlight updates to Inbox; threads list filters to Inbox messages | Verified |
| **LAY-09** | Folder navigation: Sent folder selection | Active folder highlight updates to Sent; outbound messages display | Verified |
| **LAY-10** | Folder navigation: Drafts folder selection | Displays unsent saved drafts with draft markers | Verified |
| **LAY-11** | Folder navigation: Archive folder selection | Displays archived threads; unread counts adjust | Verified |
| **LAY-12** | Folder navigation: Trash folder selection | Displays deleted threads with recovery options | Verified |
| **LAY-13** | Folder navigation: Starred folder selection | Displays starred correspondence across all folders | Verified |
| **LAY-14** | Top bar "New Email" primary CTA button | Styled with primary brand color `#7c3aed`, opens email composer | Verified |
| **LAY-15** | Dev fixture informational banner | Displays when previewing simulated data without active live mailboxes | Verified |
| **LAY-16** | Deep link to Connected Accounts | Clicking banner link navigates seamlessly to `/dashboard/communications/accounts` | Verified |

---

## 2. Category 2: Conversation List Experience (16 Scenarios)

| ID | Test Scenario | Expected Outcome | Verification |
| :--- | :--- | :--- | :--- |
| **CONV-01** | Thread card read vs unread styling | Unread threads show blue indicator dot, bold sender, and bold subject | Verified |
| **CONV-02** | Thread card selection state | Selected thread displays purple border highlight and subtle active background | Verified |
| **CONV-03** | Sender display fallback | Shows sender display name if present, else sender email address | Verified |
| **CONV-04** | Timestamp formatting: today | Shows HH:MM format for messages received today | Verified |
| **CONV-05** | Timestamp formatting: older | Shows MMM DD format for messages received on earlier dates | Verified |
| **CONV-06** | Subject line truncation | Long subjects truncate with ellipsis without breaking card layout | Verified |
| **CONV-07** | Snippet preview | Two-line clamped preview text rendered in muted typography | Verified |
| **CONV-08** | AI RFQ badge chip | Purple badge `<Sparkles /> RFQ XX%` displays for AI-detected freight quotes | Verified |
| **CONV-09** | Attachment indicator icon | Paperclip icon renders when thread contains files | Verified |
| **CONV-10** | Star indicator icon | Gold star icon renders when thread is marked starred | Verified |
| **CONV-11** | CRM linked badges | Displays Lead / Customer name chips on thread cards | Verified |
| **CONV-12** | Filter: All | Displays all threads in active folder | Verified |
| **CONV-13** | Filter: RFQs only | Filters list strictly to AI RFQ detected threads | Verified |
| **CONV-14** | Filter: Unread only | Filters list strictly to threads with `unread_count > 0` | Verified |
| **CONV-15** | Filter: Files only | Filters list strictly to threads with `has_attachments = true` | Verified |
| **CONV-16** | Sorting selector | Supports Newest First, Oldest First, and Unread First reordering | Verified |

---

## 3. Category 3: Message Reader & Thread Experience (15 Scenarios)

| ID | Test Scenario | Expected Outcome | Verification |
| :--- | :--- | :--- | :--- |
| **RDR-01** | Thread header details | Shows full subject, tags, CRM links, and quick action toolbar | Verified |
| **RDR-02** | Star toggle action | Clicking star updates thread star state optimistically | Verified |
| **RDR-03** | Archive toggle action | Clicking archive moves thread to archive with feedback notice | Verified |
| **RDR-04** | Multi-message thread ordering | Messages rendered chronologically; latest message expanded by default | Verified |
| **RDR-05** | Message accordion collapse | Older messages collapsed into compact preview bar showing sender and timestamp | Verified |
| **RDR-06** | Message accordion expand | Clicking collapsed message smoothly expands full headers and body | Verified |
| **RDR-07** | Expand All / Collapse All controls | Toggles all messages in thread simultaneously | Verified |
| **RDR-08** | HTML rendering sanitization | Safe HTML rendered using DOMParser; strips scripts, objects, and unsafe links | Verified |
| **RDR-09** | HTML / Plain text toggle | Allows switching between formatted email view and plain-text source | Verified |
| **RDR-10** | Attachment card rendering | Shows file name, size (KB/MB), icon (PDF, Excel, generic), and download CTA | Verified |
| **RDR-11** | Attachment download action | Triggers blob streaming or safe browser download via authenticated URL | Verified |
| **RDR-12** | Outbound Action Bar: Reply | Opens composer in reply mode with sender in To: and quoted history | Verified |
| **RDR-13** | Outbound Action Bar: Reply All | Opens composer with sender and all CC recipients pre-filled | Verified |
| **RDR-14** | Outbound Action Bar: Forward | Opens composer with empty To: and prefixed subject `Fwd:` | Verified |
| **RDR-15** | Empty reader state | Displays clean freight illustration and placeholder when no thread selected | Verified |

---

## 4. Category 4: AI Insights Experience (15 Scenarios)

| ID | Test Scenario | Expected Outcome | Verification |
| :--- | :--- | :--- | :--- |
| **AI-01** | Non-freight exclusion banner | Displays grey privacy shield notice for general non-logistics correspondence | Verified |
| **AI-02** | RFQ intent classification badge | Displays `Freight Quote Request (XX%)` with purple theme | Verified |
| **AI-03** | Review status indicator | Shows `Review Required` in purple or `RFQ Created` in emerald | Verified |
| **AI-04** | Re-run AI triage button | Clicking refresh icon triggers on-demand AI triage API and animates spinner | Verified |
| **AI-05** | Corridor extraction display | Displays Origin Port → Destination Port in bold readable typography | Verified |
| **AI-06** | Equipment extraction | Displays container quantity and type (e.g., `2x 40HC` or `1x 20GP`) | Verified |
| **AI-07** | Incoterms extraction | Displays Incoterm (e.g. `FOB`, `CIF`, `EXW`) or "Not specified" | Verified |
| **AI-08** | Gross weight & volume extraction | Formats kilograms with commas and CBM metrics clearly | Verified |
| **AI-09** | Cargo ready date extraction | Displays extracted cargo readiness target date | Verified |
| **AI-10** | Missing parameters warning alert | Amber alert box listing missing parameters required for quoting | Verified |
| **AI-11** | Ambiguous parameters warning alert | Blue warning box listing ambiguous fields needing customer confirmation | Verified |
| **AI-12** | Collapsible Source Evidence drawer | Toggle reveals exact cited snippets from email body or attachments | Verified |
| **AI-13** | Source Evidence formatting | Rendered in distinct quote typography with citation count | Verified |
| **AI-14** | Ask Clarification button | Present only when missing fields exist; generates pre-filled clarification | Verified |
| **AI-15** | Review & Create RFQ button | Primary CTA opens human-in-the-loop validation modal | Verified |

---

## 5. Category 5: RFQ Review Experience (15 Scenarios)

| ID | Test Scenario | Expected Outcome | Verification |
| :--- | :--- | :--- | :--- |
| **REV-01** | Review modal backdrop and keyboard dismissal | Modal opens centered; clicking backdrop or Escape key dismisses safely | Verified |
| **REV-02** | Customer assignment prefill | Auto-selects matched customer or enables customer search selector | Verified |
| **REV-03** | Origin and destination editable fields | Pre-populated with extracted ports; editable by freight forwarder | Verified |
| **REV-04** | Container type selector | Dropdown supports 20GP, 40GP, 40HC, 45HC, Reefer, Open Top, Flat Rack | Verified |
| **REV-05** | Quantity validation | Requires positive integer >= 1 | Verified |
| **REV-06** | Incoterms selector | Dropdown supports FOB, CIF, CFR, EXW, FCA, DDP, DAP, etc. | Verified |
| **REV-07** | Weight and volume input | Numeric inputs with units (kg and CBM) | Verified |
| **REV-08** | Cargo description input | Multiline textarea for commodity details and special handling | Verified |
| **REV-09** | Target sailing date input | Date picker pre-filled with extracted readiness date | Verified |
| **REV-10** | Mandatory field validation error | Alert displays if customer, origin, or destination are missing | Verified |
| **REV-11** | Submission loading state | "Creating RFQ..." button displays spinner and disables duplicate clicks | Verified |
| **REV-12** | Confirmed RFQ success feedback | Checkmark banner confirms created RFQ ID with link to RFQ Builder | Verified |
| **REV-13** | AI Insight status update | Insight status updates from `PENDING_REVIEW` to `RFQ_CREATED` | Verified |
| **REV-14** | CRM RFQ association | Newly created RFQ automatically associated with the conversation thread | Verified |
| **REV-15** | Duplicate submission prevention | Modal disables repeated submissions with identical idempotency token | Verified |

---

## 6. Category 6: Email Composer and Reply Experience (13 Scenarios)

| ID | Test Scenario | Expected Outcome | Verification |
| :--- | :--- | :--- | :--- |
| **CMP-01** | Open blank composer | Opens with current active mailbox pre-selected in From: | Verified |
| **CMP-02** | Mailbox From: account switcher | Allows changing outbound sending address among connected mailboxes | Verified |
| **CMP-03** | Recipient input validation | Parses comma/semicolon-separated emails; checks valid email syntax | Verified |
| **CMP-04** | CC and BCC expandable fields | Toggle controls reveal and collapse CC/BCC inputs | Verified |
| **CMP-05** | Subject prefill on Reply | Prefixes `Re:` if not already present | Verified |
| **CMP-06** | Subject prefill on Forward | Prefixes `Fwd:` if not already present | Verified |
| **CMP-07** | Quoted thread history injection | Formats previous message history with date, sender, and border line | Verified |
| **CMP-08** | Attachment file picker | Allows uploading documents (PDF, Excel, Word, Images) | Verified |
| **CMP-09** | 25MB attachment size guard | Alerts operator if total attachments exceed 25MB limit | Verified |
| **CMP-10** | Blocked executable guard | Blocks unsafe extensions (`.exe`, `.bat`, `.cmd`, `.sh`, `.vbs`, etc.) | Verified |
| **CMP-11** | Save Draft action | Saves draft to mailbox Drafts folder with notification | Verified |
| **CMP-12** | Send Email action | Dispatches email via provider API with idempotency token | Verified |
| **CMP-13** | AI Clarification Draft injection | Pre-populates body with politely worded clarification questions | Verified |

---

## 7. Category 7: Responsive Design & Accessibility (14 Scenarios)

| ID | Test Scenario | Expected Outcome | Verification |
| :--- | :--- | :--- | :--- |
| **RSP-01** | Desktop viewport (1280px+) | 3 columns visible simultaneously with full features | Verified |
| **RSP-02** | Tablet viewport (1024px) | Collapses into single active column mode; toggles smoothly | Verified |
| **RSP-03** | Mobile viewport (375px - 768px) | Switches cleanly: Folders -> Conversations -> Message Reader | Verified |
| **RSP-04** | Mobile "Back to List" navigation | Returns operator from message reader to conversation list | Verified |
| **RSP-05** | Mobile "Folders" toggle | Returns operator from conversation list to folder navigation | Verified |
| **RSP-06** | Keyboard Tab order | Sequential logical focus from search -> filters -> list -> reader | Verified |
| **RSP-07** | Keyboard thread selection | Space / Enter opens focused thread | Verified |
| **RSP-08** | Keyboard modal dismissal | Escape key closes Composer, RFQ Review, and Link modals | Verified |
| **RSP-09** | Screen reader labels | Descriptive `aria-label` tags on icons and filter buttons | Verified |
| **RSP-10** | Color contrast WCAG AA | Text contrast >= 4.5:1 across dark and purple UI elements | Verified |
| **RSP-11** | Touch target sizing | Interactive buttons and chips >= 32px height (touch targets >= 44px) | Verified |
| **RSP-12** | Form error announcing | Error banners have `role="alert"` and clear error messages | Verified |
| **RSP-13** | High-DPI icon rendering | Lucide icons render crisp SVGs without pixelation | Verified |
| **RSP-14** | Responsive composer modal | Fits within mobile screen with scrolling body | Verified |

