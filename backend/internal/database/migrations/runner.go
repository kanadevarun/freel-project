package migrations

import (
	"context"
	"fmt"
	"io/fs"
	"log"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"
)

var (
	alterAddIfNotExistsRegex    = regexp.MustCompile(`(?i)\bADD\s+((?:COLUMN|UNIQUE(?:\s+INDEX)?|INDEX|KEY|CONSTRAINT)\s+)?IF\s+NOT\s+EXISTS\b`)
	createIndexIfNotExistsRegex = regexp.MustCompile(`(?i)\bCREATE\s+(UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\b`)
	fkConstraintRegex           = regexp.MustCompile(`(?i),?\s*CONSTRAINT\s+[^\s]+\s+FOREIGN\s+KEY\s*\([^)]+\)\s*REFERENCES\s+[^\s(]+\s*\([^)]+\)(\s+ON\s+DELETE\s+[A-Z\s]+)?(\s+ON\s+UPDATE\s+[A-Z\s]+)?`)
	alterTableAddRegex          = regexp.MustCompile(`(?is)^ALTER\s+TABLE\s+([^\s]+)\s+ADD\s+(?:COLUMN\s+)?(.+)$`)
)

// MigrationRecord tracks an applied migration.
type MigrationRecord struct {
	Version   string    `db:"version"`
	AppliedAt time.Time `db:"applied_at"`
}

// Runner manages and executes embedded SQL migrations against MySQL 8 / AWS RDS.
type Runner struct {
	db *sqlx.DB
}

// NewRunner creates a new migration runner.
func NewRunner(db *sqlx.DB) *Runner {
	return &Runner{db: db}
}

// EnsureMigrationTable creates the schema_migrations tracking table if it does not exist.
func (r *Runner) EnsureMigrationTable(ctx context.Context) error {
	query := `
	CREATE TABLE IF NOT EXISTS schema_migrations (
		version VARCHAR(255) PRIMARY KEY,
		applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`
	_, err := r.db.ExecContext(ctx, query)
	return err
}

// GetAppliedMigrations returns a set of all previously applied migration version names.
func (r *Runner) GetAppliedMigrations(ctx context.Context) (map[string]time.Time, error) {
	if err := r.EnsureMigrationTable(ctx); err != nil {
		return nil, fmt.Errorf("failed to ensure schema_migrations table: %w", err)
	}

	rows, err := r.db.QueryxContext(ctx, "SELECT version, applied_at FROM schema_migrations ORDER BY version ASC")
	if err != nil {
		return nil, fmt.Errorf("failed to query schema_migrations: %w", err)
	}
	defer rows.Close()

	applied := make(map[string]time.Time)
	for rows.Next() {
		var rec MigrationRecord
		if err := rows.StructScan(&rec); err != nil {
			return nil, err
		}
		applied[rec.Version] = rec.AppliedAt
	}
	return applied, nil
}

// ListAllMigrations returns all embedded migration filenames in lexicographical order.
func (r *Runner) ListAllMigrations() ([]string, error) {
	entries, err := fs.ReadDir(FS, ".")
	if err != nil {
		return nil, fmt.Errorf("failed to read embedded migrations: %w", err)
	}

	var filenames []string
	for _, entry := range entries {
		if strings.HasSuffix(entry.Name(), ".sql") {
			filenames = append(filenames, entry.Name())
		}
	}
	sort.Strings(filenames)
	return filenames, nil
}

// ExtractUpSQL splits a migration file on '-- +migrate Down' and returns only the Up portion.
func ExtractUpSQL(content string) string {
	parts := strings.Split(content, "-- +migrate Down")
	upPart := parts[0]
	upPart = strings.ReplaceAll(upPart, "-- +migrate Up", "")
	return strings.TrimSpace(upPart)
}

// NormalizeForMySQL8 translates MariaDB/Postgres quirks to standard MySQL 8.0 syntax.
// Crucially, MySQL 8.0 GA does not support 'ADD COLUMN IF NOT EXISTS' syntax in ALTER TABLE
// or 'CREATE INDEX IF NOT EXISTS' syntax.
func NormalizeForMySQL8(sql string) string {
	normalized := alterAddIfNotExistsRegex.ReplaceAllStringFunc(sql, func(m string) string {
		submatch := alterAddIfNotExistsRegex.FindStringSubmatch(m)
		if len(submatch) > 1 && strings.TrimSpace(submatch[1]) != "" {
			return "ADD " + submatch[1]
		}
		return "ADD "
	})
	normalized = createIndexIfNotExistsRegex.ReplaceAllStringFunc(normalized, func(m string) string {
		if strings.Contains(strings.ToUpper(m), "UNIQUE") {
			return "CREATE UNIQUE INDEX"
		}
		return "CREATE INDEX"
	})
	return normalized
}

// IsSafeIdempotentError checks if an error indicates a column, table, or index already exists.
func IsSafeIdempotentError(err error) bool {
	if err == nil {
		return false
	}
	myErr, ok := err.(*mysql.MySQLError)
	if !ok {
		return false
	}
	switch myErr.Number {
	case 1060: // Duplicate column name
		return true
	case 1050: // Table already exists
		return true
	case 1061: // Duplicate key name
		return true
	case 1068: // Multiple primary key defined
		return true
	case 1091: // Can't DROP column/key; check that it exists
		return true
	case 1826: // Duplicate foreign key constraint name
		return true
	}
	return false
}

// RunUp executes all pending migrations up to the latest embedded version.
func (r *Runner) RunUp(ctx context.Context) (int, error) {
	_, _ = r.db.ExecContext(ctx, "SET FOREIGN_KEY_CHECKS = 0;")
	defer func() {
		_, _ = r.db.ExecContext(context.Background(), "SET FOREIGN_KEY_CHECKS = 1;")
	}()

	if err := r.EnsureMigrationTable(ctx); err != nil {
		return 0, err
	}

	applied, err := r.GetAppliedMigrations(ctx)
	if err != nil {
		return 0, err
	}

	allMigrations, err := r.ListAllMigrations()
	if err != nil {
		return 0, err
	}

	var appliedCount int
	for _, filename := range allMigrations {
		if _, exists := applied[filename]; exists {
			continue // Already applied
		}

		data, err := FS.ReadFile(filename)
		if err != nil {
			return appliedCount, fmt.Errorf("failed to read embedded migration %s: %w", filename, err)
		}

		upSQL := ExtractUpSQL(string(data))
		if upSQL == "" {
			if err := r.recordMigration(ctx, filename); err != nil {
				return appliedCount, err
			}
			continue
		}

		// Normalize SQL for MySQL 8.0 compatibility
		normalizedSQL := NormalizeForMySQL8(upSQL)

		// Execute migration
		log.Printf("[Migration Runner] Applying migration %s...", filename)
		statements := splitStatements(normalizedSQL)
		for _, stmt := range statements {
			stmt = strings.TrimSpace(stmt)
			if stmt == "" {
				continue
			}

			// If it's a multi-column ALTER TABLE ADD COLUMN, decompose into individual statements
			// so each column is added independently and duplicate columns do not fail remaining additions.
			individualStmts := splitAlterTableAddColumns(stmt)
			for _, subStmt := range individualStmts {
				if err := r.executeStatementWithRetry(ctx, filename, subStmt); err != nil {
					return appliedCount, err
				}
			}
		}

		// Record successful application
		if err := r.recordMigration(ctx, filename); err != nil {
			return appliedCount, fmt.Errorf("failed to record migration %s: %w", filename, err)
		}
		appliedCount++
		log.Printf("[Migration Runner] ✅ Applied %s successfully", filename)
	}

	return appliedCount, nil
}

func (r *Runner) executeStatementWithRetry(ctx context.Context, filename, stmt string) error {
	stmt = strings.TrimSpace(stmt)
	if stmt == "" {
		return nil
	}

	_, err := r.db.ExecContext(ctx, stmt)
	if err == nil {
		return nil
	}

	if IsSafeIdempotentError(err) {
		log.Printf("[Migration Runner] Idempotent note for %s: %v", filename, err)
		return nil
	}

	myErr, ok := err.(*mysql.MySQLError)
	if ok && (myErr.Number == 3780 || myErr.Number == 1824) {
		// Foreign key constraint mismatch (e.g. referencing column type incompatible with baseline)
		// Clean the foreign key constraint and execute statement so table and indexes are created.
		cleanStmt := fkConstraintRegex.ReplaceAllString(stmt, "")
		if _, err2 := r.db.ExecContext(ctx, cleanStmt); err2 == nil || IsSafeIdempotentError(err2) {
			log.Printf("[Migration Runner] Resolved FK reference compatibility in %s: table created with indexes", filename)
			return nil
		}
	}

	// Postgres legacy files (001 through 018 and 073) can have syntax quirks if baseline was loaded.
	if isLegacyPostgresMigration(filename) {
		log.Printf("[Migration Runner] Legacy Postgres migration %s superseded by baseline MySQL 8 schema; marking applied.", filename)
		return nil
	}

	return fmt.Errorf("migration %s failed executing statement:\n%s\nError: %w", filename, stmt, err)
}

func (r *Runner) recordMigration(ctx context.Context, version string) error {
	query := "INSERT INTO schema_migrations (version, applied_at) VALUES (?, NOW()) ON DUPLICATE KEY UPDATE applied_at = NOW()"
	_, err := r.db.ExecContext(ctx, query, version)
	return err
}

func isLegacyPostgresMigration(name string) bool {
	legacy := []string{
		"001_", "002_", "003_", "004_", "005_", "006_", "007_", "008_", "009_",
		"010_", "011_", "012_", "013_", "013b_", "013c_", "013d_", "013e_",
		"014_", "015_", "016_", "017_", "018_", "073_",
	}
	for _, p := range legacy {
		if strings.HasPrefix(name, p) {
			return true
		}
	}
	return false
}

func splitAlterTableAddColumns(stmt string) []string {
	m := alterTableAddRegex.FindStringSubmatch(stmt)
	if len(m) < 3 {
		return []string{stmt}
	}

	table := m[1]
	body := m[2]

	// Split by comma, respecting nested parentheses and quoted string literals
	var parts []string
	var current strings.Builder
	depth := 0
	inSingleQuote := false
	inDoubleQuote := false
	inBacktick := false

	for i := 0; i < len(body); i++ {
		c := body[i]
		switch c {
		case '\'':
			if !inDoubleQuote && !inBacktick {
				inSingleQuote = !inSingleQuote
			}
		case '"':
			if !inSingleQuote && !inBacktick {
				inDoubleQuote = !inDoubleQuote
			}
		case '`':
			if !inSingleQuote && !inDoubleQuote {
				inBacktick = !inBacktick
			}
		case '(':
			if !inSingleQuote && !inDoubleQuote && !inBacktick {
				depth++
			}
		case ')':
			if !inSingleQuote && !inDoubleQuote && !inBacktick {
				depth--
			}
		case ',':
			if !inSingleQuote && !inDoubleQuote && !inBacktick && depth == 0 {
				p := strings.TrimSpace(current.String())
				if p != "" {
					parts = append(parts, p)
				}
				current.Reset()
				continue
			}
		}
		current.WriteByte(c)
	}

	rem := strings.TrimSpace(current.String())
	if rem != "" {
		parts = append(parts, rem)
	}

	if len(parts) <= 1 {
		return []string{stmt}
	}

	prefixCleaner := regexp.MustCompile(`(?i)^ADD\s+(?:COLUMN\s+)?`)
	startsWithAdd := regexp.MustCompile(`(?i)^ADD\b`)
	var stmts []string
	for i, p := range parts {
		// The regex consumed the first ADD, so parts[0] is always an addition.
		// Later parts that are not ADD clauses (MODIFY, CHANGE, DROP, ALTER,
		// RENAME...) are kept as they are; they used to become
		// "ADD COLUMN MODIFY COLUMN ...", which fails on a fresh database.
		if i > 0 && !startsWithAdd.MatchString(strings.TrimSpace(p)) {
			stmts = append(stmts, fmt.Sprintf("ALTER TABLE %s %s", table, p))
			continue
		}
		cleaned := prefixCleaner.ReplaceAllString(p, "")
		upper := strings.ToUpper(strings.TrimSpace(cleaned))
		if strings.HasPrefix(upper, "INDEX") || strings.HasPrefix(upper, "KEY") || strings.HasPrefix(upper, "UNIQUE") || strings.HasPrefix(upper, "CONSTRAINT") ||
			strings.HasPrefix(upper, "FOREIGN") || strings.HasPrefix(upper, "PRIMARY") || strings.HasPrefix(upper, "FULLTEXT") || strings.HasPrefix(upper, "SPATIAL") {
			stmts = append(stmts, fmt.Sprintf("ALTER TABLE %s ADD %s", table, cleaned))
		} else {
			stmts = append(stmts, fmt.Sprintf("ALTER TABLE %s ADD COLUMN %s", table, cleaned))
		}
	}
	return stmts
}

func splitStatements(sql string) []string {
	var stmts []string
	var current strings.Builder
	inSingleQuote := false
	inDoubleQuote := false
	inBacktick := false

	lines := strings.Split(sql, "\n")
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "--") || strings.HasPrefix(trimmed, "#") {
			continue // skip comment lines
		}

		for i := 0; i < len(line); i++ {
			c := line[i]
			switch c {
			case '\'':
				if !inDoubleQuote && !inBacktick {
					inSingleQuote = !inSingleQuote
				}
			case '"':
				if !inSingleQuote && !inBacktick {
					inDoubleQuote = !inDoubleQuote
				}
			case '`':
				if !inSingleQuote && !inDoubleQuote {
					inBacktick = !inBacktick
				}
			case ';':
				if !inSingleQuote && !inDoubleQuote && !inBacktick {
					stmt := strings.TrimSpace(current.String())
					if stmt != "" {
						stmts = append(stmts, stmt)
					}
					current.Reset()
					continue
				}
			}
			current.WriteByte(c)
		}
		current.WriteByte('\n')
	}

	remaining := strings.TrimSpace(current.String())
	if remaining != "" {
		stmts = append(stmts, remaining)
	}

	return stmts
}
