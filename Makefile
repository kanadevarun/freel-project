.PHONY: help db-up db-down db-logs db-migrate db-status db-verify db-seed db-reset-demo db-backup test-backend test-frontend

help:
	@echo "LogisticsHQ Database & Development Automation"
	@echo "============================================="
	@echo "  make db-up         - Start MySQL 8.0 container via Docker Compose and wait for health"
	@echo "  make db-down       - Stop MySQL container"
	@echo "  make db-logs       - View MySQL container logs"
	@echo "  make db-migrate    - Apply all pending database schema migrations"
	@echo "  make db-status     - Check schema migration status"
	@echo "  make db-verify     - Verify all 141 migrations are applied"
	@echo "  make db-seed       - Seed complete development data (Reference + Users + MSC Scenarios)"
	@echo "  make db-reset-demo - Safely reset disposable demo fixtures (preserves reference data)"
	@echo "  make db-backup     - Create a local mysqldump backup of freel_mysql"
	@echo "  make test-backend  - Run backend integration tests against live MySQL"
	@echo "  make test-frontend - Run frontend bookings test suite"

db-up:
	docker compose up -d db
	@echo "Waiting for MySQL container to become healthy..."
	@until [ "$$(docker inspect -f '{{.State.Health.Status}}' freel-mysql 2>/dev/null)" = "healthy" ]; do \
		sleep 1; \
	done
	@echo "✅ MySQL 8.0 is running and healthy on port 3306."

db-down:
	docker compose down

db-logs:
	docker compose logs -f db

db-migrate:
	go run ./backend/cmd/migrate up

db-status:
	go run ./backend/cmd/migrate status

db-verify:
	go run ./backend/cmd/migrate verify

db-seed:
	go run ./backend/cmd/seed -mode all

db-reset-demo:
	go run ./backend/cmd/seed -mode reset

db-backup:
	@mkdir -p backups
	@docker exec freel-mysql mysqldump --no-tablespaces -u freel_user -pfreel_password freel_mysql > backups/freel_mysql_backup_$$(date +%Y%m%d_%H%M%S).sql
	@echo "✅ Backup created successfully in backups directory."

test-backend:
	go test -v ./backend/internal/carrier -run "TestCarrierIntegrationFoundation|TestTask7_ProductionHardeningAndTenantIsolation"
	go test -v ./backend/internal/shipments/...
	go test -v ./backend/internal/rfq/...

test-frontend:
	cd frontend && npm test -- src/__tests__/pages/Bookings
