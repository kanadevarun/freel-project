package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"time"

	"github.com/freel/backend/internal/config"
	"github.com/freel/backend/internal/database"
	"github.com/freel/backend/internal/rbac"
	"github.com/jmoiron/sqlx"
)

type SeedOptions struct {
	Mode string // "all", "reference", "users", "fixtures", "reset"
}

func main() {
	modeFlag := flag.String("mode", "all", "Seeding mode: all, reference, users, roles, fixtures, reset")
	flag.Parse()

	cfg := config.LoadConfig()
	db, err := database.Connect(cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("❌ Failed to connect to MySQL database: %v", err)
	}
	defer db.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	seeder := NewSeeder(db)

	switch *modeFlag {
	case "reference":
		log.Println("🌱 Seeding reference/master data only...")
		if err := seeder.SeedReferenceData(ctx); err != nil {
			log.Fatalf("❌ Failed seeding reference data: %v", err)
		}
	case "users":
		log.Println("🌱 Seeding organizations, users, and roles only...")
		if err := seeder.SeedUsersAndOrganizations(ctx); err != nil {
			log.Fatalf("❌ Failed seeding users and organizations: %v", err)
		}
	case "roles":
		log.Println("🌱 Giving the development roles their permissions...")
		if err := seeder.SeedRolePermissions(ctx); err != nil {
			log.Fatalf("❌ Failed seeding role permissions: %v", err)
		}
	case "fixtures":
		log.Println("🌱 Seeding business workflow fixtures...")
		if err := seeder.SeedBusinessFixtures(ctx); err != nil {
			log.Fatalf("❌ Failed seeding business fixtures: %v", err)
		}
	case "reset":
		log.Println("⚠️  Safely resetting disposable demo fixtures (preserving reference data & schema)...")
		if err := seeder.ResetDemoFixtures(ctx); err != nil {
			log.Fatalf("❌ Failed resetting demo fixtures: %v", err)
		}
	case "all":
		log.Println("🌱 Running complete idempotent database seed (Reference + Users + Business Fixtures)...")
		if err := seeder.SeedAll(ctx); err != nil {
			log.Fatalf("❌ Failed complete seed: %v", err)
		}
	default:
		log.Fatalf("❌ Unknown seed mode: %s (supported: all, reference, users, roles, fixtures, reset)", *modeFlag)
	}

	log.Println("🎉 Database seeding operation completed successfully!")
}

type Seeder struct {
	db *sqlx.DB
}

func NewSeeder(db *sqlx.DB) *Seeder {
	return &Seeder{db: db}
}

func (s *Seeder) SeedAll(ctx context.Context) error {
	_, _ = s.db.ExecContext(ctx, "SET FOREIGN_KEY_CHECKS = 0;")
	defer func() {
		_, _ = s.db.ExecContext(context.Background(), "SET FOREIGN_KEY_CHECKS = 1;")
	}()

	if err := s.SeedReferenceData(ctx); err != nil {
		return fmt.Errorf("reference data: %w", err)
	}
	if err := s.SeedUsersAndOrganizations(ctx); err != nil {
		return fmt.Errorf("users & orgs: %w", err)
	}
	if err := s.SeedBusinessFixtures(ctx); err != nil {
		return fmt.Errorf("business fixtures: %w", err)
	}
	return nil
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Reference & Master Data
// ─────────────────────────────────────────────────────────────────────────────

func (s *Seeder) SeedReferenceData(ctx context.Context) error {
	log.Println("[Seed:Reference] Ensuring canonical RBAC system permissions...")
	rbacSvc := rbac.NewService(s.db, nil)
	if err := rbacSvc.SeedSystemPermissions(ctx); err != nil {
		return fmt.Errorf("seed system permissions: %w", err)
	}

	log.Println("[Seed:Reference] Populating official carrier master data...")
	carriers := []struct {
		scac            string
		name            string
		apiEndpoint     string
		supportedModes  string
	}{
		{"MSCU", "MSC Mediterranean Shipping Co", "https://portal.api.msc.com", `["OCEAN_FCL", "OCEAN_LCL"]`},
		{"MAEU", "Maersk Line", "https://api.maersk.com", `["OCEAN_FCL", "OCEAN_LCL", "INTERMODAL"]`},
		{"HLCU", "Hapag-Lloyd AG", "https://api.hapag-lloyd.com", `["OCEAN_FCL", "OCEAN_LCL"]`},
		{"CMDU", "CMA CGM Group", "https://api.cma-cgm.com", `["OCEAN_FCL", "OCEAN_LCL", "AIR"]`},
		{"COSU", "COSCO Shipping Lines", "https://api.coscoshipping.com", `["OCEAN_FCL"]`},
		{"ONEU", "Ocean Network Express (ONE)", "https://api.one-line.com", `["OCEAN_FCL"]`},
		{"EGLV", "Evergreen Marine Corp", "https://api.evergreen-marine.com", `["OCEAN_FCL"]`},
	}

	for _, c := range carriers {
		query := `
			INSERT INTO carriers (scac, name, api_endpoint, supported_modes, is_active, created_at)
			VALUES (?, ?, ?, ?, 1, NOW())
			ON DUPLICATE KEY UPDATE name = VALUES(name), api_endpoint = VALUES(api_endpoint), supported_modes = VALUES(supported_modes)
		`
		if _, err := s.db.ExecContext(ctx, query, c.scac, c.name, c.apiEndpoint, c.supportedModes); err != nil {
			return fmt.Errorf("insert carrier %s: %w", c.scac, err)
		}
	}

	log.Println("[Seed:Reference] Populating carrier provider definitions...")
	providers := []struct {
		code         string
		name         string
		scac         string
		adapterKey   string
		modes        string
		capabilities string
	}{
		{"MSC_DCSA", "MSC Mediterranean Shipping Co (DCSA v2.0)", "MSCU", "msc", `["OCEAN_FCL"]`, `["BOOKING_CREATE", "BOOKING_AMEND", "BOOKING_CANCEL", "BOOKING_SYNC", "TRACKING"]`},
		{"MAERSK_DIRECT", "Maersk Line Direct API", "MAEU", "maersk", `["OCEAN_FCL", "INTERMODAL"]`, `["BOOKING_CREATE", "TRACKING", "RATES"]`},
		{"HAPAG_LLOYD", "Hapag-Lloyd Booking & Tracking", "HLCU", "hapag_lloyd", `["OCEAN_FCL"]`, `["BOOKING_CREATE", "TRACKING"]`},
		{"CMA_CGM", "CMA CGM SpotOn API", "CMDU", "cma_cgm", `["OCEAN_FCL"]`, `["TRACKING", "RATES"]`},
		{"COSCO_API", "COSCO Shipping API", "COSU", "cosco", `["OCEAN_FCL"]`, `["TRACKING"]`},
		{"ONE_API", "Ocean Network Express API", "ONEU", "one", `["OCEAN_FCL"]`, `["TRACKING"]`},
	}

	for _, p := range providers {
		query := `
			INSERT INTO carrier_providers (code, name, scac, adapter_key, modes, supported_capabilities, is_active, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, 1, NOW(), NOW())
			ON DUPLICATE KEY UPDATE name = VALUES(name), adapter_key = VALUES(adapter_key), supported_capabilities = VALUES(supported_capabilities)
		`
		if _, err := s.db.ExecContext(ctx, query, p.code, p.name, p.scac, p.adapterKey, p.modes, p.capabilities); err != nil {
			return fmt.Errorf("insert provider %s: %w", p.code, err)
		}
	}

	return nil
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Organizations & Users
// ─────────────────────────────────────────────────────────────────────────────

func (s *Seeder) SeedUsersAndOrganizations(ctx context.Context) error {
	log.Println("[Seed:Users] Creating development organizations...")
	orgs := []struct {
		id       int64
		name     string
		industry string
		currency string
	}{
		{1, "Freel Global Logistics Pvt Ltd", "Freight Forwarding & 3PL Logistics", "USD"},
		{2, "LogisticsHQ Dev Org - Varun Logistics", "Freight Forwarding & Supply Chain", "USD"},
	}

	for _, o := range orgs {
		query := `
			INSERT INTO organizations (id, name, created_at, updated_at)
			VALUES (?, ?, NOW(), NOW())
			ON DUPLICATE KEY UPDATE name = VALUES(name)
		`
		if _, err := s.db.ExecContext(ctx, query, o.id, o.name); err != nil {
			return fmt.Errorf("insert organization %d: %w", o.id, err)
		}
	}

	log.Println("[Seed:Users] Creating RBAC roles...")
	roles := []struct {
		id          int64
		orgID       int64
		name        string
		description string
	}{
		// Org 1 Roles
		{1, 1, "SUPER_ADMIN", "Chief Executive Officer / Super Admin"},
		{2, 1, "ADMIN", "Administrator"},
		{3, 1, "SALES", "Sales Representative"},
		{4, 1, "PRICING", "Pricing & Procurement Specialist"},
		{5, 1, "OPERATIONS", "Operations & Freight Forwarding Manager"},
		{6, 1, "CUSTOMER_CONTACT", "External Client Contact"},
		// Org 2 Roles
		{101, 2, "SUPER_ADMIN", "Full Super Administrator"},
		{102, 2, "LOGISTICS_OPERATOR", "Logistics Operator"},
		{103, 2, "LOGISTICS_COORDINATOR", "Logistics Coordinator"},
		{104, 2, "MANAGER", "Operations Manager"},
		{105, 2, "READ_ONLY", "Read-Only Auditor"},
	}

	for _, r := range roles {
		query := `
			INSERT INTO roles (id, org_id, name, description, created_at, updated_at)
			VALUES (?, ?, ?, ?, NOW(), NOW())
			ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description)
		`
		if _, err := s.db.ExecContext(ctx, query, r.id, r.orgID, r.name, r.description); err != nil {
			return fmt.Errorf("insert role %s: %w", r.name, err)
		}
	}

	if err := s.SeedRolePermissions(ctx); err != nil {
		return err
	}

	log.Println("[Seed:Users] Creating development users...")
	users := []struct {
		id         int64
		cognitoSub string
		email      string
		first      string
		last       string
		orgID      int64
		roleID     int64
	}{
		// Org 1 Users
		{1, "local-ceo", "ceo@freel-demo.local", "Varun", "Kanade", 1, 1},
		{2, "local-sales", "sales@freel-demo.local", "Priya", "Sharma", 1, 3},
		{3, "local-pricing", "pricing@freel-demo.local", "Aditya", "Kumar", 1, 4},
		{4, "local-customer", "customer@tata-exports.local", "Ravi", "Mehta", 1, 6},
		{5, "local-operations", "operations@freel-demo.local", "Amit", "Patel", 1, 5},
		// Org 2 Users
		{6, "user-varun-direct", "kanadevarun123@gmail.com", "Varun", "Kanade", 2, 101},
		{7, "local-coordinator", "coordinator@freel-demo.local", "Neha", "Joshi", 2, 103},
		{8, "local-operator", "operator@freel-demo.local", "Sanjay", "Rao", 2, 102},
		{9, "local-manager", "manager@freel-demo.local", "Vikram", "Malhotra", 2, 104},
		{10, "local-readonly", "readonly@freel-demo.local", "Sneha", "Gupta", 2, 105},
	}

	for _, u := range users {
		query := `
			INSERT INTO users (id, cognito_sub, email, first_name, last_name, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, NOW(), NOW())
			ON DUPLICATE KEY UPDATE first_name = VALUES(first_name), last_name = VALUES(last_name), cognito_sub = VALUES(cognito_sub)
		`
		if _, err := s.db.ExecContext(ctx, query, u.id, u.cognitoSub, u.email, u.first, u.last); err != nil {
			return fmt.Errorf("insert user %s: %w", u.email, err)
		}

		memberQuery := `
			INSERT INTO org_members (org_id, user_id, role_id, status, created_at, updated_at)
			VALUES (?, ?, ?, 'ACTIVE', NOW(), NOW())
			ON DUPLICATE KEY UPDATE role_id = VALUES(role_id), status = 'ACTIVE'
		`
		if _, err := s.db.ExecContext(ctx, memberQuery, u.orgID, u.id, u.roleID); err != nil {
			return fmt.Errorf("insert org_member for user %d: %w", u.id, err)
		}
	}

	return nil
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Business Fixtures & MSC DCSA Scenarios
// ─────────────────────────────────────────────────────────────────────────────

// devRolePermissions maps each development role to the built-in role whose
// permissions it gets. The dev roles used to be created with no permissions
// at all, so every dev user except the Super Admin was locked out of every page.
var devRolePermissions = map[string]func() map[string][]string{
	"SUPER_ADMIN":           func() map[string][]string { return rbac.DefaultPermissions(rbac.RoleSuperAdmin) },
	"ADMIN":                 func() map[string][]string { return rbac.DefaultPermissions(rbac.RoleSuperAdmin) },
	"SALES":                 func() map[string][]string { return rbac.DefaultPermissions(rbac.RoleSales) },
	"PRICING":               func() map[string][]string { return rbac.DefaultPermissions(rbac.RolePricing) },
	"OPERATIONS":            func() map[string][]string { return rbac.DefaultPermissions(rbac.RoleOperations) },
	"LOGISTICS_OPERATOR":    func() map[string][]string { return rbac.DefaultPermissions(rbac.RoleOperations) },
	"LOGISTICS_COORDINATOR": func() map[string][]string { return rbac.DefaultPermissions(rbac.RoleOperations) },
	"MANAGER": func() map[string][]string {
		out := map[string][]string{}
		for _, role := range []string{rbac.RoleOperations, rbac.RoleSales, rbac.RoleFinance} {
			for res, acts := range rbac.DefaultPermissions(role) {
				seen := map[string]bool{}
				for _, a := range out[res] {
					seen[a] = true
				}
				for _, a := range acts {
					if !seen[a] {
						out[res] = append(out[res], a)
					}
				}
			}
		}
		return out
	},
	"READ_ONLY": rbac.ReadOnlyPermissions,
	// CUSTOMER_CONTACT is an outside contact and gets no dashboard permissions.
}

// SeedRolePermissions gives the development roles of orgs 1 and 2 their permissions.
func (s *Seeder) SeedRolePermissions(ctx context.Context) error {
	var roles []struct {
		ID   int64  `db:"id"`
		Name string `db:"name"`
	}
	if err := s.db.SelectContext(ctx, &roles, `SELECT id, name FROM roles WHERE org_id IN (1, 2)`); err != nil {
		return fmt.Errorf("list dev roles: %w", err)
	}
	for _, r := range roles {
		set, ok := devRolePermissions[r.Name]
		if !ok {
			continue
		}
		if err := rbac.SyncRolePermissions(ctx, s.db, r.ID, set()); err != nil {
			return fmt.Errorf("role %s: %w", r.Name, err)
		}
	}
	log.Printf("[Seed:Roles] Permissions given to %d development roles", len(roles))
	return nil
}

func (s *Seeder) SeedBusinessFixtures(ctx context.Context) error {
	log.Println("[Seed:Fixtures] Seeding customer accounts...")
	customers := []struct {
		id           int64
		orgID        int64
		code         string
		name         string
		country      string
		city         string
		industry     string
		currency     string
		paymentTerms string
		contactName  string
		contactEmail string
	}{
		{1, 1, "CUST-TATA", "Tata Exports Ltd", "India", "Mumbai", "Manufacturing & Heavy Engineering", "USD", "NET30", "Rajesh Verma", "r.verma@tataexports.com"},
		{2, 1, "CUST-SUN", "Sun Pharma International", "India", "Vadodara", "Pharmaceuticals & Life Sciences", "USD", "NET15", "Sneha Patel", "s.patel@sunpharma.com"},
		{3, 1, "CUST-RELIANCE", "Reliance Petrochem Global", "India", "Gurgaon", "Chemicals & Energy", "USD", "NET30", "Amit Deshmukh", "a.deshmukh@reliancepetro.com"},
		{101, 2, "DEV-CUST-001", "Apex Global Logistics Corp", "United States", "Chicago", "Manufacturing & Retail", "USD", "NET30", "Vikram Malhotra", "v.malhotra@apexlogistics.com"},
		{102, 2, "DEV-CUST-002", "Nordic Freight Dynamics AB", "Sweden", "Gothenburg", "Machinery & Heavy Equip", "USD", "NET15", "Astrid Lindgren", "astrid@nordicfreight.se"},
		{103, 2, "DEV-CUST-003", "Bharat Tech Exports Pvt Ltd", "India", "Mumbai", "Electronics & High-Tech", "USD", "NET45", "Karan Johar", "karan@bharatexports.in"},
	}

	for _, c := range customers {
		query := `
			INSERT INTO customers (id, org_id, customer_code, name, country, city, industry, currency, payment_terms, contact_name, contact_email, status, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NOW(), NOW())
			ON DUPLICATE KEY UPDATE name = VALUES(name), contact_name = VALUES(contact_name), status = 'ACTIVE'
		`
		if _, err := s.db.ExecContext(ctx, query, c.id, c.orgID, c.code, c.name, c.country, c.city, c.industry, c.currency, c.paymentTerms, c.contactName, c.contactEmail); err != nil {
			return fmt.Errorf("insert customer %s: %w", c.code, err)
		}
	}

	log.Println("[Seed:Fixtures] Seeding RFQs...")
	rfqs := []struct {
		id          int64
		orgID       int64
		rfqNumber   string
		customerID  int64
		stage       string
		status      string
		origin      string
		destination string
		incoterms   string
	}{
		{1, 1, "RFQ-2026-1001", 1, "STAGE_WON", "CONFIRMED", "INNSA", "DEHAM", "FOB"},
		{2, 1, "RFQ-2026-1002", 2, "STAGE_QUOTE_SENT", "ACTIVE", "INBOM", "FRA", "CIP"},
		{3, 1, "RFQ-2026-1003", 3, "STAGE_QUOTE_GENERATED", "DRAFT", "INNSA", "USNYC", "CIF"},
		{101, 2, "RFQ-2026-DEV-001", 101, "STAGE_WON", "WON", "INNSA", "NLRTM", "FOB"},
		{102, 2, "RFQ-2026-DEV-002", 102, "STAGE_RFQ_CREATED", "SUBMITTED", "INNSA", "DEHAM", "FOB"},
		{103, 2, "RFQ-2026-DEV-003", 103, "STAGE_RFQ_CREATED", "DRAFT", "INNSA", "USNYC", "FOB"},
	}

	for _, r := range rfqs {
		query := `
			INSERT INTO rfqs (id, org_id, rfq_number, customer_id, stage, status, origin, destination, incoterms, target_date, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY), NOW(), NOW())
			ON DUPLICATE KEY UPDATE stage = VALUES(stage), status = VALUES(status)
		`
		if _, err := s.db.ExecContext(ctx, query, r.id, r.orgID, r.rfqNumber, r.customerID, r.stage, r.status, r.origin, r.destination, r.incoterms); err != nil {
			return fmt.Errorf("insert rfq %s: %w", r.rfqNumber, err)
		}
	}

	log.Println("[Seed:Fixtures] Seeding RFQ items...")
	items := []struct {
		id       int64
		rfqID    int64
		desc     string
		qty      int
		weightKg float64
		volume   float64
	}{
		{1, 1, "Precision CNC Automotive Components in Wooden Crates", 10, 18500.0, 32.0},
		{2, 2, "Temperature-Controlled Active Pharmaceutical Ingredients", 4, 3200.0, 12.5},
		{3, 3, "Specialty Polymers & Synthetic Resin (20ft Dry)", 2, 24000.0, 58.0},
		{101, 101, "Automotive Engine Components in steel crates", 1, 16000.0, 28.0},
		{102, 102, "Industrial Valves & High-Pressure Pumps", 1, 18500.0, 32.0},
	}

	for _, it := range items {
		query := `
			INSERT INTO rfq_items (id, rfq_id, description, quantity, weight_kg, volume_cbm, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())
			ON DUPLICATE KEY UPDATE description = VALUES(description), weight_kg = VALUES(weight_kg)
		`
		if _, err := s.db.ExecContext(ctx, query, it.id, it.rfqID, it.desc, it.qty, it.weightKg, it.volume); err != nil {
			return fmt.Errorf("insert rfq_item %d: %w", it.id, err)
		}
	}

	log.Println("[Seed:Fixtures] Seeding carrier integration records (DISCONNECTED, no secrets)...")
	integrations := []struct {
		id           int64
		orgID        int64
		scac         string
		name         string
		status       string
		capabilities string
	}{
		{1, 1, "MSCU", "MSC Mediterranean Shipping Co", "DISCONNECTED", `["BOOKING_CREATE", "BOOKING_AMEND", "BOOKING_CANCEL", "BOOKING_SYNC", "TRACKING"]`},
		{2, 1, "MAEU", "Maersk Line", "DISCONNECTED", `["BOOKING_CREATE", "TRACKING"]`},
		{101, 2, "MSCU", "MSC Mediterranean Shipping Co", "DISCONNECTED", `["BOOKING_CREATE", "BOOKING_AMEND", "BOOKING_CANCEL", "BOOKING_SYNC", "TRACKING"]`},
		{102, 2, "MAEU", "Maersk Line", "DISCONNECTED", `["BOOKING_CREATE", "TRACKING"]`},
		{103, 2, "HLCU", "Hapag-Lloyd AG", "DISCONNECTED", `["BOOKING_CREATE", "TRACKING"]`},
	}

	for _, in := range integrations {
		query := `
			INSERT INTO carrier_integrations (id, org_id, carrier_scac, carrier_name, connection_method, environment, connection_status, capabilities, is_active, created_at, updated_at)
			VALUES (?, ?, ?, ?, 'API', 'DEVELOPMENT', ?, ?, 1, NOW(), NOW())
			ON DUPLICATE KEY UPDATE carrier_name = VALUES(carrier_name), connection_status = VALUES(connection_status)
		`
		if _, err := s.db.ExecContext(ctx, query, in.id, in.orgID, in.scac, in.name, in.status, in.capabilities); err != nil {
			return fmt.Errorf("insert carrier_integration %d: %w", in.id, err)
		}
	}

	log.Println("[Seed:Fixtures] Seeding 12 synthetic MSC DCSA Booking Lifecycle Scenarios...")
	// Requirements from Section 4.5:
	// 1. REQUESTED state
	// 2. SUBMITTING state
	// 3. SUBMISSION_UNKNOWN state
	// 4. Awaiting carrier intake
	// 5. Confirmed booking with request and confirmed references
	// 6. Amendment pending
	// 7. Amendment confirmed
	// 8. Amendment unknown
	// 9. Cancellation received
	// 10. Cancellation confirmed
	// 11. Cancellation declined
	// 12. Cancellation unknown
	mscScenarios := []struct {
		id           int64
		orgID        int64
		rfqID        int64
		bkgNumber    string
		carrierRef   *string
		reqRef       *string
		cnfRef       *string
		cStatus      *string
		amendStatus  *string
		cancelStatus *string
		status       string
		notes        string
	}{
		// 1. REQUESTED
		{201, 2, 101, "BK-MSC-DEV-001", strPtr("MSC-BKG-2026-001"), nil, nil, strPtr("REQUESTED"), nil, nil, "REQUESTED", "1. Booking in REQUESTED state"},
		// 2. SUBMITTING
		{202, 2, 101, "BK-MSC-DEV-002", strPtr("MSC-BKG-2026-002"), nil, nil, strPtr("SUBMITTING"), nil, nil, "SUBMITTING", "2. Booking in SUBMITTING state"},
		// 3. SUBMISSION_UNKNOWN
		{203, 2, 101, "BK-MSC-DEV-003", strPtr("MSC-BKG-2026-003"), nil, nil, strPtr("SUBMISSION_UNKNOWN"), nil, nil, "SUBMISSION_UNKNOWN", "3. Booking in SUBMISSION_UNKNOWN state"},
		// 4. Awaiting carrier intake
		{204, 2, 101, "BK-MSC-DEV-004", nil, strPtr("cbr-req-uuid-004"), nil, strPtr("AWAITING_CARRIER_INTAKE"), nil, nil, "PENDING_CARRIER", "4. Booking awaiting carrier intake"},
		// 5. Confirmed with request and confirmed references
		{205, 2, 101, "BK-MSC-DEV-005", strPtr("MSC-CBR-2026-005"), strPtr("cbr-req-uuid-005"), strPtr("MSC-CNF-2026-005"), strPtr("CONFIRMED"), nil, nil, "CONFIRMED", "5. Confirmed booking with request and confirmed references"},
		// 6. Amendment pending
		{206, 2, 101, "BK-MSC-DEV-006", strPtr("MSC-CBR-2026-006"), strPtr("cbr-req-uuid-006"), strPtr("MSC-CNF-2026-006"), strPtr("CONFIRMED"), strPtr("AMENDMENT_RECEIVED"), nil, "CONFIRMED", "6. Booking with amendment pending"},
		// 7. Amendment confirmed
		{207, 2, 101, "BK-MSC-DEV-007", strPtr("MSC-CBR-2026-007"), strPtr("cbr-req-uuid-007"), strPtr("MSC-CNF-2026-007"), strPtr("CONFIRMED"), strPtr("AMENDMENT_CONFIRMED"), nil, "CONFIRMED", "7. Booking with amendment confirmed"},
		// 8. Amendment unknown
		{208, 2, 101, "BK-MSC-DEV-008", strPtr("MSC-CBR-2026-008"), strPtr("cbr-req-uuid-008"), strPtr("MSC-CNF-2026-008"), strPtr("CONFIRMED"), strPtr("AMENDMENT_UNKNOWN"), nil, "CONFIRMED", "8. Booking with amendment unknown"},
		// 9. Cancellation received
		{209, 2, 101, "BK-MSC-DEV-009", strPtr("MSC-CBR-2026-009"), strPtr("cbr-req-uuid-009"), strPtr("MSC-CNF-2026-009"), strPtr("CONFIRMED"), nil, strPtr("CANCELLATION_RECEIVED"), "CONFIRMED", "9. Booking with cancellation received"},
		// 10. Cancellation confirmed
		{210, 2, 101, "BK-MSC-DEV-010", strPtr("MSC-CBR-2026-010"), strPtr("cbr-req-uuid-010"), strPtr("MSC-CNF-2026-010"), strPtr("CANCELLED"), nil, strPtr("CANCELLATION_CONFIRMED"), "CANCELLED", "10. Booking with cancellation confirmed"},
		// 11. Cancellation declined
		{211, 2, 101, "BK-MSC-DEV-011", strPtr("MSC-CBR-2026-011"), strPtr("cbr-req-uuid-011"), strPtr("MSC-CNF-2026-011"), strPtr("CONFIRMED"), nil, strPtr("CANCELLATION_DECLINED"), "CONFIRMED", "11. Booking with cancellation declined"},
		// 12. Cancellation unknown
		{212, 2, 101, "BK-MSC-DEV-012", strPtr("MSC-CBR-2026-012"), strPtr("cbr-req-uuid-012"), strPtr("MSC-CNF-2026-012"), strPtr("CONFIRMED"), nil, strPtr("CANCELLATION_UNKNOWN"), "CONFIRMED", "12. Booking with cancellation unknown"},
	}

	for _, b := range mscScenarios {
		query := `
			INSERT INTO bookings (
				id, org_id, rfq_id, booking_number, carrier_name, carrier_scac,
				carrier_booking_reference, carrier_booking_request_reference, carrier_confirmation_reference,
				carrier_booking_status, carrier_amendment_status, carrier_cancellation_status,
				status, origin_port, destination_port, vessel_name, voyage_number, cargo_summary,
				created_by, created_at, updated_at
			) VALUES (?, ?, ?, ?, 'MSC Mediterranean Shipping Co', 'MSCU', ?, ?, ?, ?, ?, ?, ?, 'INNSA', 'DEHAM', 'MSC OSCAR', '2604W', ?, 'Seeder Script', NOW(), NOW())
			ON DUPLICATE KEY UPDATE 
				carrier_booking_status = VALUES(carrier_booking_status),
				carrier_amendment_status = VALUES(carrier_amendment_status),
				carrier_cancellation_status = VALUES(carrier_cancellation_status),
				carrier_booking_request_reference = VALUES(carrier_booking_request_reference),
				status = VALUES(status)
		`
		if _, err := s.db.ExecContext(ctx, query, b.id, b.orgID, b.rfqID, b.bkgNumber, b.carrierRef, b.reqRef, b.cnfRef, b.cStatus, b.amendStatus, b.cancelStatus, b.status, b.notes); err != nil {
			return fmt.Errorf("insert msc booking %s: %w", b.bkgNumber, err)
		}
	}

	log.Println("[Seed:Fixtures] Seeding baseline shipments...")
	shipments := []struct {
		id        int64
		orgID     int64
		rfqID     int64
		bookingID int64
		bkgNumber string
		mbl       string
		hbl       string
		scac      string
		vessel    string
		voyage    string
		origin    string
		dest      string
		status    string
	}{
		{101, 2, 101, 205, "BK-MSC-DEV-005", "MSCU988776655", "HBL-INNSA-0441", "MSCU", "MSC OSCAR", "2604W", "INNSA", "DEHAM", "IN_TRANSIT"},
		{102, 2, 102, 206, "BK-MSC-DEV-006", "MSCU112233445", "HBL-INBOM-0912", "MSCU", "MSC TIANPING", "092E", "INNSA", "NLRTM", "BOOKED"},
		{103, 2, 103, 207, "BK-MSC-DEV-007", "MSCU556677889", "HBL-INNSA-0102", "MSCU", "MSC ISABELLA", "2611N", "INNSA", "USNYC", "EXCEPTION"},
	}

	for _, sh := range shipments {
		query := `
			INSERT INTO shipments (
				id, org_id, rfq_id, booking_id, booking_number, mbl_number, hbl_number,
				carrier_scac, vessel_name, voyage_number, origin_port, destination_port,
				container_numbers, status, etd, eta, closure_status, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '["MSCU7891234"]', ?, DATE_SUB(NOW(), INTERVAL 5 DAY), DATE_ADD(NOW(), INTERVAL 20 DAY), 'ACTIVE', NOW(), NOW())
			ON DUPLICATE KEY UPDATE status = VALUES(status), vessel_name = VALUES(vessel_name)
		`
		if _, err := s.db.ExecContext(ctx, query, sh.id, sh.orgID, sh.rfqID, sh.bookingID, sh.bkgNumber, sh.mbl, sh.hbl, sh.scac, sh.vessel, sh.voyage, sh.origin, sh.dest, sh.status); err != nil {
			return fmt.Errorf("insert shipment %d: %w", sh.id, err)
		}
	}

	log.Println("[Seed:Fixtures] Seeding shipment exceptions...")
	exceptions := []struct {
		id       int64
		orgID    int64
		shipID   int64
		exType   string
		severity string
		title    string
		desc     string
		status   string
	}{
		{101, 2, 103, "CUSTOMS_HOLD", "CRITICAL", "Customs Hold: Discrepancy in HS Code declarations", "Container detained at transshipment inspection point. Immediate commercial resolution required.", "OPEN"},
		{102, 2, 102, "ETA_DELAY", "HIGH", "Vessel ETA Delayed by 10 Days", "Carrier MSC reported severe weather. Revised ETA updated.", "OPEN"},
	}

	for _, ex := range exceptions {
		query := `
			INSERT INTO shipment_exceptions (id, org_id, shipment_id, exception_type, severity, title, description, status, resolved, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NOW(), NOW())
			ON DUPLICATE KEY UPDATE title = VALUES(title), severity = VALUES(severity), status = VALUES(status)
		`
		if _, err := s.db.ExecContext(ctx, query, ex.id, ex.orgID, ex.shipID, ex.exType, ex.severity, ex.title, ex.desc, ex.status); err != nil {
			return fmt.Errorf("insert exception %d: %w", ex.id, err)
		}
	}

	log.Println("[Seed:Fixtures] Seeding shipment milestones and exceptions...")
	milestones := []struct {
		id          int64
		shipmentID  int64
		code        string
		description string
		status      string
		location    string
	}{
		{101, 101, "GATE_IN", "Container gated in at Nhava Sheva Terminal", "COMPLETED", "Nhava Sheva (INNSA)"},
		{102, 101, "LOADED", "Container stowed on vessel MSC OSCAR", "COMPLETED", "Nhava Sheva Berth 2"},
		{103, 101, "DEPARTED", "Vessel departed on schedule for Hamburg", "COMPLETED", "Arabian Sea"},
		{104, 101, "ARRIVAL", "Estimated vessel arrival at Hamburg port", "PLANNED", "Hamburg (DEHAM)"},
	}

	for _, m := range milestones {
		query := `
			INSERT INTO shipment_milestones (id, shipment_id, milestone_code, description, planned_date, actual_date, status, location)
			VALUES (?, ?, ?, ?, DATE_SUB(NOW(), INTERVAL 3 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY), ?, ?)
			ON DUPLICATE KEY UPDATE description = VALUES(description), status = VALUES(status)
		`
		if _, err := s.db.ExecContext(ctx, query, m.id, m.shipmentID, m.code, m.description, m.status, m.location); err != nil {
			return fmt.Errorf("insert milestone %d: %w", m.id, err)
		}
	}

	log.Println("[Seed:Fixtures] Seeding customer invoices & payment records...")
	invoices := []struct {
		id       int64
		orgID    int64
		invNum   string
		custID   int64
		custName string
		shipID   int64
		bkgID    int64
		amount   float64
		status   string
	}{
		{101, 2, "INV-2026-DEV-001", 101, "Apex Global Logistics Corp", 101, 205, 3200.0, "Paid"},
		{102, 2, "INV-2026-DEV-002", 102, "Nordic Freight Dynamics AB", 102, 206, 2450.0, "Pending Approval"},
		{103, 2, "INV-2026-DEV-003", 102, "Nordic Freight Dynamics AB", 102, 206, 4500.0, "Overdue"},
	}

	for _, inv := range invoices {
		query := `
			INSERT INTO customer_invoices (
				id, org_id, invoice_number, customer_id, customer_name, customer_country,
				shipment_id, shipment_number, booking_id, booking_number, route, origin, destination,
				invoice_date, due_date, days_left, currency, subtotal, total_amount, paid_amount, balance_due,
				status, type, bookmarked, is_my_invoice, creator_name, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, 'United States', ?, 'SH-101', ?, 'BK-205', 'INNSA -> DEHAM', 'INNSA', 'DEHAM',
				CURDATE(), DATE_ADD(CURDATE(), INTERVAL 30 DAY), '30 days left', 'USD', ?, ?, 0.00, ?,
				?, 'CUSTOMER_AR', 0, 1, 'Billing Operations', NOW(), NOW())
			ON DUPLICATE KEY UPDATE status = VALUES(status), total_amount = VALUES(total_amount)
		`
		if _, err := s.db.ExecContext(ctx, query, inv.id, inv.orgID, inv.invNum, inv.custID, inv.custName, inv.shipID, inv.bkgID, inv.amount, inv.amount, inv.amount, inv.status); err != nil {
			return fmt.Errorf("insert invoice %s: %w", inv.invNum, err)
		}
	}

	log.Println("[Seed:Fixtures] Seeding carrier webhook events...")
	webhooks := []struct {
		id          int64
		orgID       int64
		carrierInID int64
		bookingID   int64
		scac        string
		eventType   string
		fingerprint string
		status      string
	}{
		{101, 2, 101, 205, "MSCU", "carrier.booking.confirmed", "fp-msc-cnf-205", "PROCESSED"},
		{102, 2, 101, 206, "MSCU", "carrier.booking.amendment_received", "fp-msc-amend-206", "PROCESSED"},
		{103, 2, 101, 207, "MSCU", "carrier.booking.amendment_confirmed", "fp-msc-amend-207", "PROCESSED"},
		{104, 2, 101, 210, "MSCU", "carrier.booking.cancellation_confirmed", "fp-msc-cancel-210", "PROCESSED"},
	}

	for _, wh := range webhooks {
		query := `
			INSERT INTO carrier_webhook_events (
				id, org_id, carrier_integration_id, booking_id, carrier_scac,
				event_type, event_fingerprint, received_at, processed_at, status, correlation_id, created_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW(), ?, 'corr-dev-uuid', NOW())
			ON DUPLICATE KEY UPDATE status = VALUES(status)
		`
		if _, err := s.db.ExecContext(ctx, query, wh.id, wh.orgID, wh.carrierInID, wh.bookingID, wh.scac, wh.eventType, wh.fingerprint, wh.status); err != nil {
			return fmt.Errorf("insert carrier webhook %d: %w", wh.id, err)
		}
	}

	log.Println("[Seed:Fixtures] Seeding activity timeline events...")
	activities := []struct {
		id         int64
		orgID      int64
		entityType string
		entityID   int64
		action     string
		desc       string
	}{
		{101, 2, "BOOKING", 205, "CONFIRMED", "Carrier MSC confirmed booking MSC-CBR-2026-005 via API"},
		{102, 2, "BOOKING", 206, "AMENDMENT_SUBMITTED", "User submitted amendment request to MSC for booking 206"},
		{103, 2, "BOOKING", 210, "CANCELLED", "Carrier MSC confirmed cancellation for booking 210"},
		{104, 2, "SHIPMENT", 101, "DEPARTED", "Vessel MSC OSCAR departed from origin port Nhava Sheva"},
	}

	for _, act := range activities {
		query := `
			INSERT INTO activities (id, org_id, entity_type, entity_id, action, description, user_id, created_at)
			VALUES (?, ?, ?, ?, ?, ?, 6, NOW())
			ON DUPLICATE KEY UPDATE action = VALUES(action), description = VALUES(description)
		`
		if _, err := s.db.ExecContext(ctx, query, act.id, act.orgID, act.entityType, act.entityID, act.action, act.desc); err != nil {
			return fmt.Errorf("insert activity %d: %w", act.id, err)
		}
	}

	return nil
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Safe Reset for Demo Records
// ─────────────────────────────────────────────────────────────────────────────

func (s *Seeder) ResetDemoFixtures(ctx context.Context) error {
	_, _ = s.db.ExecContext(ctx, "SET FOREIGN_KEY_CHECKS = 0;")
	defer func() {
		_, _ = s.db.ExecContext(context.Background(), "SET FOREIGN_KEY_CHECKS = 1;")
	}()

	tables := []string{
		"activities",
		"carrier_webhook_events",
		"customer_invoices",
		"shipment_milestones",
		"shipments",
		"bookings",
		"rfq_items",
		"rfqs",
		"customers",
	}

	for _, tbl := range tables {
		query := fmt.Sprintf("DELETE FROM %s WHERE org_id IN (1, 2)", tbl)
		res, err := s.db.ExecContext(ctx, query)
		if err != nil {
			log.Printf("[Reset] Note for %s: %v", tbl, err)
		} else if rows, _ := res.RowsAffected(); rows > 0 {
			log.Printf("[Reset] Cleared %d disposable demo rows from %s", rows, tbl)
		}
	}

	log.Println("[Reset] Cleaned demo business fixtures. Reference data & schema remained intact.")
	return nil
}

func strPtr(s string) *string {
	return &s
}
