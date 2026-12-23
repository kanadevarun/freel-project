# LogisticsHQ Communications — QA Test Results Dashboard User & Operator Guide

**Document Version:** 1.0.0  
**Target Audience:** QA Engineers, Product Managers, Release Managers, Security Auditors  
**Application Route:** `/dashboard/communications/qa-results`  
**Sidebar Navigation:** `COMMUNICATIONS → QA Test Results`  

---

## 1. Introduction

The **LogisticsHQ Communications QA Results Dashboard** provides an interactive, auditable, and transparent interface for monitoring the production-readiness of the Communications & Email Workspace module.

Terminal logs and CI runs are frequently fragmented across multiple repositories, containers, and pipelines. The QA Results Dashboard centralizes all verification evidence directly inside the authenticated LogisticsHQ application. Every test case discovered across backend Go, frontend Vitest, and browser Playwright suites is visible with its execution duration, expected behavior, actual terminal result, and release blocker status.

---

## 2. Access & Authentication

* **URL Path:** `http://localhost:5173/dashboard/communications/qa-results` (Development) / `https://app.logisticshq.com/dashboard/communications/qa-results` (Production)
* **Sidebar Location:** In the left sidebar navigation, expand the **COMMUNICATIONS** group and select **QA Test Results** (represented by the Clipboard Check icon).
* **Role-Based Access Control (RBAC):**
  * **Super Admin / Organization Admin:** Full read access to all metrics, test details, run history, and CSV export.
  * **Unauthenticated Users:** Automatically intercepted and redirected to `/login` via `AuthGuard`.
  * **Cross-Tenant Isolation:** QA summaries and execution metrics adhere strictly to tenant context.

---

## 3. Key Dashboard Components

### 3.1 Header & Metadata Badges
Located at the top of the page:
* **Breadcrumb Navigation:** `Communications → QA Test Results`
* **Environment Pill:** Displays the active environment (e.g. `Environment: staging-verification`).
* **Commit SHA Pill:** Displays the active Git commit hash (e.g. `Commit: e8b291a-prod-ready`).
* **Header Actions:**
  * **Run History Button:** Opens the historical execution drawer displaying previous CI and verification runs.
  * **Export CSV Button:** Downloads the currently filtered test catalog as a standardized CSV file.
  * **Refresh Button:** Re-queries the backend API for live metrics.

### 3.2 Top-Level KPI Summary Cards
Provides real-time health metrics:
* **Discovered Cases:** Total test cases discovered across all Communications subsystems (268+ tests).
* **Executed & Passed:** Total test units executed with 100% pass rate (237+ tests passed, 0 failures).
* **Failed Tests:** Current blocking test failures (0 failures).
* **Live Blocked:** Test cases gated by external cloud credentials or IAM permissions (23 blocked).
* **Not Tested / Limitation:** Tests intentionally deferred to prevent live DB corruption or where envelope rotation is documented.
* **Total Duration:** Combined execution runtime across parallel workers (~68.4s).

### 3.3 Release Blocker Gate Tracker (14 Mandatory Checks)
An interactive, collapsible section that evaluates the 14 mandatory release requirements:
1. All Communications Go tests (`PASS`)
2. All Communications Vitest tests (`PASS`)
3. All Communications Playwright tests (`PASS`)
4. QA Dashboard browser tests (`PASS`)
5. Real Gmail OAuth 2.0 Integration (`BLOCKED`)
6. Real Microsoft Graph OAuth Integration (`BLOCKED`)
7. Live AI Provider Integration (`BLOCKED`)
8. S3 Production Storage (`BLOCKED`)
9. Encryption Key Rotation (`LIMITATION_DOCUMENTED`)
10. Cross-Tenant Security & Isolation (`PASS`)
11. Private Mailbox Authorization (`PASS`)
12. Database Backup and Restore (`NOT_TESTED`)
13. Production Monitoring & Alerts (`PASS`)
14. Deployment & Rollback Readiness (`PASS`)

Clicking the section header expands or collapses the table.

### 3.4 Subsystem Test Suites Overview Cards
Visual cards representing individual test suites:
* Backend Go Unit & Repository
* Backend Go Data Race Detection (`-race`)
* Frontend Vitest Components & Handlers
* Playwright Browser E2E Workflows
* QA Results Dashboard Playwright Suite
* Security, Privacy & Multi-Tenant Isolation
* Gmail OAuth & Provider Integration
* Microsoft Graph & Entra ID Integration
* AI Provider & LLM Gateway
* Storage & Database Resilience
* Encryption Key Rotation Readiness

**Interactive Feature:** Clicking any suite card immediately filters the test catalog table below to only show tests from that suite. Clicking the card a second time removes the filter.

### 3.5 Test Catalog Filter & Search Toolbar
Allows operators to drill down quickly:
* **Search Box:** Instant full-text search across Test ID, Title, Test Function name, File Path, Expected Result, and Actual Result.
* **Status Filter:** Filter by `PASS`, `BLOCKED`, `NOT_TESTED`, `LIMITATION_DOCUMENTED`, or `FAIL`.
* **Suite Filter:** Filter by parent suite name.
* **Module Filter:** Filter by module (`EMAIL_WORKSPACE`, `AI_TRIAGE`, `RFQ_LIFECYCLE`, `CRM_ASSOCIATIONS`, `OUTBOUND`, `ACCOUNTS_SYNC`, `SETTINGS_GOVERNANCE`, `SECURITY_PRIVACY`, `OPERATIONAL_ANALYTICS`).
* **Test Type Filter:** Filter by `UNIT`, `INTEGRATION`, `E2E`, `SECURITY`, or `INFRA`.
* **Execution Mode Filter:** Filter by `AUTOMATED`, `EXTERNAL_CREDENTIAL_GATED`, or `MANUAL_PROHIBITED`.
* **Clear Filters Button:** Appears automatically when any filter or search term is active.

### 3.6 Test Catalog Data Table
* Displays Test ID (with monospace code styling), Test Case Title, Test Function, Suite, Module, Type Badge, Gate Status Badge, and Duration.
* Paginated at 15 items per page with Previous / Next navigation.
* Click any table row or the **Inspect** button to open the Test Detail Modal.

### 3.7 Test Detail Modal / Drawer
Displays exhaustive audit evidence for an individual test case:
* **Header:** Test ID, Title, Status Badge, Type, and Execution Mode.
* **File & Function:** Exact repository file path and Go/JS test function name.
* **Expected Behavior:** Explicit statement of design requirement.
* **Actual Observed Result:** Real terminal execution output and evidence.
* **Release Blocker Reason:** Highlighted amber banner explaining missing credentials or operational risks (if applicable).
* **Reproduction & Evidence Command:** Exact CLI command to reproduce the test, with a **Copy Command** button.

### 3.8 Historical Execution Runs Modal
Clicking **Run History** in the header opens a modal with historical test runs:
* Displays Run ID (e.g. `RUN-20261114-0438`), timestamp, environment, pass rate %, commit SHA, trigger event, and passed vs. blocked counts.

---

## 4. API Endpoints Reference

The QA Dashboard is backed by three authenticated Go backend endpoints registered in `backend/internal/communications/transport/qa_handler.go`:

| Endpoint | Method | Description |
|---|---|---|
| `/api/v1/communications/qa-results/summary` | `GET` | Returns top-level KPIs, 11 suite summaries, and 14 release blocker gate statuses. |
| `/api/v1/communications/qa-results` | `GET` | Returns paginated test catalog. Supports `?suite=`, `?status=`, `?module=`, `?test_type=`, `?execution_mode=`, `?search=`, `?page=`, `?limit=`. |
| `/api/v1/communications/qa-results/runs` | `GET` | Returns immutable historical test execution records. |

All endpoints require JWT authorization and inherit tenant isolation.

---

## 5. Automated E2E Verification

The QA Dashboard UI is verified by Playwright specification:
```bash
cd frontend && npx playwright test e2e/communications-qa-dashboard.spec.js
```
The suite verifies all 26 required scenarios:
* Authentication boundaries and unauthorized redirects
* KPI summary rendering
* Suite filter card interactivity
* Keyword search and facet dropdowns
* Pagination and sort stability
* Test detail modal rendering with blocker reasons
* Run history modal
* CSV export event validation
* Mobile responsive viewports (375x812)
* Zero console errors and zero false PASS representations.

