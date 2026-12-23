package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"

	"github.com/freel/backend/internal/config"
	"github.com/freel/backend/internal/database"
	"github.com/freel/backend/internal/database/migrations"
)

func main() {
	flag.Parse()
	cmd := "up"
	if len(flag.Args()) > 0 {
		cmd = flag.Arg(0)
	}

	cfg := config.LoadConfig()
	log.Printf("[Migrate CLI] Connecting to database: %s", maskDSN(cfg.DatabaseURL))

	db, err := database.Connect(cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("❌ Failed to connect to database: %v", err)
	}
	defer db.Close()

	runner := migrations.NewRunner(db)
	ctx := context.Background()

	switch cmd {
	case "status":
		all, err := runner.ListAllMigrations()
		if err != nil {
			log.Fatalf("❌ Failed to list migrations: %v", err)
		}
		applied, err := runner.GetAppliedMigrations(ctx)
		if err != nil {
			log.Fatalf("❌ Failed to get applied migrations: %v", err)
		}

		fmt.Printf("\n=== LOGISTICSHQ DATABASE MIGRATION STATUS ===\n")
		fmt.Printf("Total Embedded Migrations: %d\n", len(all))
		fmt.Printf("Applied Migrations:        %d\n", len(applied))
		fmt.Printf("Pending Migrations:        %d\n\n", len(all)-len(applied))

		for _, m := range all {
			if at, ok := applied[m]; ok {
				fmt.Printf("  [APPLIED]  %s (on %s)\n", m, at.Format("2006-01-02 15:04:05"))
			} else {
				fmt.Printf("  [PENDING]  %s\n", m)
			}
		}

	case "up":
		log.Println("[Migrate CLI] Applying all pending migrations...")
		count, err := runner.RunUp(ctx)
		if err != nil {
			log.Fatalf("❌ Migration failed: %v", err)
		}
		log.Printf("🎉 Successfully applied %d new migrations!", count)

		// Print final status summary
		all, _ := runner.ListAllMigrations()
		applied, _ := runner.GetAppliedMigrations(ctx)
		log.Printf("📊 Database State: %d of %d migrations applied.", len(applied), len(all))

	case "verify":
		all, err := runner.ListAllMigrations()
		if err != nil {
			log.Fatalf("❌ Failed to list migrations: %v", err)
		}
		applied, err := runner.GetAppliedMigrations(ctx)
		if err != nil {
			log.Fatalf("❌ Failed to get applied migrations: %v", err)
		}
		if len(all) != len(applied) {
			log.Fatalf("❌ Verification failed: %d applied vs %d total embedded migrations", len(applied), len(all))
		}
		log.Printf("✅ All %d migrations verified successfully applied!", len(all))

	default:
		fmt.Printf("Unknown command %q. Valid commands: up, status, verify\n", cmd)
		os.Exit(1)
	}
}

func maskDSN(dsn string) string {
	if atIdx := len(dsn); atIdx > 0 {
		return fmt.Sprintf("MySQL Target (len=%d)", atIdx)
	}
	return "empty DSN"
}
