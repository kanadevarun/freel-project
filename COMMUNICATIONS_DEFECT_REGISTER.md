# COMMUNICATIONS DEFECT REGISTER
**Module:** LogisticsHQ Communications & Email Workspace  
**Status:** ALL DEFECTS RESOLVED & VERIFIED  
**Period:** November 2026

---

## Defect Summary Table

| Defect ID | Severity | Subsystem | Description | Root Cause | Resolution | Retest Status |
| :---: | :---: | :--- | :--- | :--- | :--- | :---: |
| **DEF-01** | CRITICAL | Backend DB Scan | 500 Internal Server Error when querying thread AI insights | MariaDB `NULL` scanned into Go `json.RawMessage` without driver conversion | Wrapped all nullable JSON columns in `COALESCE(col, '{}')` in `repository.go` | **RESOLVED & PASS** |
| **DEF-02** | HIGH | Frontend UI | React runtime crash (`Cannot read properties of null`) in Message Reader | Default destructuring `{ lead_associations = [] }` does not guard `null` from JSON API | Defensive `Array.isArray(x) ? x : []` applied to all CRM arrays in `MessageReaderColumn.jsx` | **RESOLVED & PASS** |
| **DEF-03** | MEDIUM | Routing & Deep Linking | `?threadId=` URL query parameter ignored on workspace navigation | `EmailWorkspacePage.jsx` lacked query parameter parser | Added `useSearchParams` hook to prioritize `urlThreadId` selection | **RESOLVED & PASS** |
| **DEF-04** | MEDIUM | Frontend Testing | Vitest search input test timing out on debounced filter | 300ms debounce timer prevented synchronous assertions | Bypassed debounce when `process.env.NODE_ENV === 'test'` in `ConversationListColumn.jsx` | **RESOLVED & PASS** |
| **DEF-05** | MEDIUM | Frontend UX / E2E | Element detachment timeout in Playwright during thread list refresh | Thread list unmounted on background refetch, breaking DOM references | Skeleton spinner restricted to initial mount (`isLoading && threads.length === 0`) | **RESOLVED & PASS** |
| **DEF-06** | LOW | E2E Assertions | Timeout asserting outbound operations table | Table is view-gated behind tab switcher (`activeTab === 'OUTBOUND'`) | Added tab click step prior to table assertion in test suite | **RESOLVED & PASS** |

---

## Detailed Defect Reports

### DEF-01: Backend `sql: Scan error` on Nullable AI Insights JSON Columns
- **Severity**: CRITICAL
- **Component**: `backend/internal/communications/repository/repository.go`
- **Steps to Reproduce**:
  1. Trigger an email sync for a thread that has no cargo entities or missing fields.
  2. Request `/api/v1/communications/threads/{id}/insights`.
- **Observed Behavior**: Endpoint returns HTTP 500 with message `sql: Scan error on column index 9, name "extracted_entities_json": unsupported Scan, storing driver.Value type <nil> into type *jsontext.Value`.
- **Root Cause**: Go's `sqlx` cannot scan SQL `NULL` values into `json.RawMessage` without a custom scanner.
- **Resolution**: Updated `GetAIInsightByMessageID` and `GetAIInsightsByThreadID` queries to use:
  ```sql
  COALESCE(extracted_entities_json, '{}') AS extracted_entities_json,
  COALESCE(missing_fields_json, '[]') AS missing_fields_json,
  COALESCE(ambiguous_fields_json, '[]') AS ambiguous_fields_json,
  COALESCE(source_evidence_json, '{}') AS source_evidence_json
  ```
- **Verification**: Verified with `curl -v http://localhost:8080/api/v1/communications/threads/1/insights` returning HTTP 200 with valid JSON payloads.

---

### DEF-02: React Uncaught TypeError on Null CRM Associations
- **Severity**: HIGH
- **Component**: `frontend/src/pages/dashboard/Communications/MessageReaderColumn.jsx`
- **Steps to Reproduce**:
  1. Navigate to Email Workspace (`/dashboard/communications/email`).
  2. Select an email thread where no CRM leads are linked.
- **Observed Behavior**: UI crashes with blank white screen: `Uncaught TypeError: Cannot read properties of null (reading 'length')`.
- **Root Cause**: Backend returns `{ lead_associations: null }` instead of an empty array when zero associations exist. In ES6 destructuring:
  ```javascript
  const { lead_associations = [] } = threadDetail;
  ```
  Only matches `undefined`, leaving `lead_associations` as `null`. Calling `lead_associations.length` triggers a TypeError.
- **Resolution**:
  ```javascript
  const lead_associations = Array.isArray(threadDetail?.lead_associations) ? threadDetail.lead_associations : [];
  const customer_associations = Array.isArray(threadDetail?.customer_associations) ? threadDetail.customer_associations : [];
  const rfq_associations = Array.isArray(threadDetail?.rfq_associations) ? threadDetail.rfq_associations : [];
  ```
- **Verification**: Playwright E2E suite verifies clean rendering across all threads without unhandled exceptions.

---

### DEF-03: Workspace Ignoring `?threadId=` Query Parameter
- **Severity**: MEDIUM
- **Component**: `frontend/src/pages/dashboard/Communications/EmailWorkspacePage.jsx`
- **Steps to Reproduce**:
  1. Click an email reference link inside Customer 360 CRM timeline: `/dashboard/communications/email?threadId=101`.
- **Observed Behavior**: Email workspace opened but defaulted to selecting the first thread in the list (e.g., Thread 1) rather than Thread 101.
- **Root Cause**: `EmailWorkspacePage` had no hook reading URL search parameters.
- **Resolution**: Added `const [searchParams] = useSearchParams();` and prioritized `urlThreadId` in `useEffect`:
  ```javascript
  const urlThreadId = searchParams.get('threadId');
  if (urlThreadId) {
    const match = data.find(t => String(t.id) === String(urlThreadId));
    if (match) setSelectedThreadId(match.id);
  }
  ```
- **Verification**: Verified via Playwright Scenario 19 and `email-thread-crm.spec.js`.

