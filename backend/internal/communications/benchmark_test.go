package communications_test

import (
	"context"
	"fmt"
	"log"
	"sort"
	"testing"
	"time"

	_ "github.com/go-sql-driver/mysql"
	"github.com/jmoiron/sqlx"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/repository"
)

func getBenchmarkDB(t *testing.B) *sqlx.DB {
	dsn := "freel_user:freel_password@tcp(127.0.0.1:3306)/freel_mysql?parseTime=true&loc=UTC&multiStatements=true"
	db, err := sqlx.Connect("mysql", dsn)
	if err != nil {
		t.Skipf("Skipping benchmark: MySQL not available at %s: %v", dsn, err)
		return nil
	}
	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(25)
	db.SetConnMaxLifetime(5 * time.Minute)
	return db
}

func seedBenchmarkData(ctx context.Context, db *sqlx.DB, orgID int64, accountID int64) error {
	// Check if already seeded with at least 500 threads
	var count int
	_ = db.GetContext(ctx, &count, "SELECT COUNT(*) FROM comm_threads WHERE org_id = ? AND account_id = ?", orgID, accountID)
	if count >= 500 {
		return nil // already seeded
	}

	// 1. Ensure Folder
	var folderID int64
	err := db.GetContext(ctx, &folderID, "SELECT id FROM comm_folders WHERE account_id = ? AND folder_type = 'INBOX' LIMIT 1", accountID)
	if err != nil || folderID == 0 {
		res, err := db.ExecContext(ctx, `
			INSERT INTO comm_folders (account_id, org_id, provider_folder_id, display_name, folder_type)
			VALUES (?, ?, 'inbox-provider-1', 'Inbox', 'INBOX')
			ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)
		`, accountID, orgID)
		if err != nil {
			return err
		}
		folderID, _ = res.LastInsertId()
	}

	// 2. Batch insert 500 threads and 1500 messages
	tx, err := db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	now := time.Now()
	for i := 1; i <= 500; i++ {
		providerThreadID := fmt.Sprintf("bench-thread-%d-%d", accountID, i)
		subject := fmt.Sprintf("Shipment Quotation Request Container #%d - Trade Lane Asia to Europe", i)
		snippet := fmt.Sprintf("Please provide spot rates for 2x40HC containers ready on 2026-11-20 for item %d.", i)
		lastMsgAt := now.Add(-time.Duration(i) * time.Hour)
		unreadCount := 0
		if i%3 == 0 {
			unreadCount = 1
		}
		isStarred := i%5 == 0

		res, err := tx.ExecContext(ctx, `
			INSERT INTO comm_threads (account_id, org_id, provider_thread_id, subject, snippet, first_message_at, last_message_at, message_count, unread_count, has_attachments, is_archived, is_starred)
			VALUES (?, ?, ?, ?, ?, ?, ?, 3, ?, FALSE, FALSE, ?)
			ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)
		`, accountID, orgID, providerThreadID, subject, snippet, lastMsgAt.Add(-2*time.Hour), lastMsgAt, unreadCount, isStarred)
		if err != nil {
			return err
		}
		threadID, _ := res.LastInsertId()

		// Insert 3 messages for this thread
		for m := 1; m <= 3; m++ {
			providerMsgID := fmt.Sprintf("bench-msg-%d-%d-%d", accountID, i, m)
			msgReceivedAt := lastMsgAt.Add(-time.Duration(3-m) * 30 * time.Minute)
			isRead := (unreadCount == 0 || m < 3)

			mRes, err := tx.ExecContext(ctx, `
				INSERT INTO comm_messages (account_id, thread_id, folder_id, org_id, provider_message_id, sender_name, sender_email, recipients, subject, body_snippet, body_text, body_html, received_at, is_read)
				VALUES (?, ?, ?, ?, ?, 'Shipper Global', 'shipper@example.com', '[]', ?, ?, 'Full email body text for freight quotation inquiry.', '<p>Full email body text</p>', ?, ?)
				ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)
			`, accountID, threadID, folderID, orgID, providerMsgID, subject, snippet, msgReceivedAt, isRead)
			if err != nil {
				return err
			}
			msgID, _ := mRes.LastInsertId()

			// Add AI insight for first message
			if m == 1 {
				_, _ = tx.ExecContext(ctx, `
					INSERT INTO comm_ai_insights (org_id, account_id, thread_id, message_id, is_logistics_related, intent, confidence, sentiment, processing_status, review_status)
					VALUES (?, ?, ?, ?, TRUE, 'RFQ_REQUEST', 0.92, 'NEUTRAL', 'PROCESSED', 'PENDING')
					ON DUPLICATE KEY UPDATE id=id
				`, orgID, accountID, threadID, msgID)
			}
		}
	}

	return tx.Commit()
}

func cleanupBenchmarkData(ctx context.Context, db *sqlx.DB, orgID, accountID int64) {
	for _, q := range []string{
		`DELETE i FROM comm_ai_insights i JOIN comm_threads t ON t.id = i.thread_id
			WHERE t.org_id = ? AND t.account_id = ? AND t.provider_thread_id LIKE 'bench-thread-%'`,
		`DELETE FROM comm_messages WHERE org_id = ? AND account_id = ? AND provider_message_id LIKE 'bench-msg-%'`,
		`DELETE FROM comm_threads WHERE org_id = ? AND account_id = ? AND provider_thread_id LIKE 'bench-thread-%'`,
	} {
		if _, err := db.ExecContext(ctx, q, orgID, accountID); err != nil {
			log.Printf("benchmark cleanup: %v", err)
		}
	}
}

func calculatePercentiles(durations []time.Duration) (p50, p95, p99 time.Duration) {
	if len(durations) == 0 {
		return 0, 0, 0
	}
	sort.Slice(durations, func(i, j int) bool { return durations[i] < durations[j] })
	p50 = durations[int(float64(len(durations))*0.50)]
	p95 = durations[int(float64(len(durations))*0.95)]
	p99 = durations[int(float64(len(durations))*0.99)]
	return
}

func BenchmarkCommunicationsRepository(b *testing.B) {
	db := getBenchmarkDB(b)
	if db == nil {
		return
	}
	defer db.Close()

	ctx := context.Background()
	orgID := int64(1)
	accountID := int64(1)

	if err := seedBenchmarkData(ctx, db, orgID, accountID); err != nil {
		b.Fatalf("Failed to seed benchmark data: %v", err)
	}
	// The benchmark seeds into a real mailbox; remove its rows so they never show in the Email Workspace.
	b.Cleanup(func() { cleanupBenchmarkData(context.Background(), db, orgID, accountID) })

	repo := repository.NewRepository(db)

	b.Run("ListThreadsByAccount_FolderJoin", func(b *testing.B) {
		var folderID int64
		_ = db.GetContext(ctx, &folderID, "SELECT id FROM comm_folders WHERE account_id = ? LIMIT 1", accountID)
		durations := make([]time.Duration, 0, b.N)

		b.ResetTimer()
		for i := 0; i < b.N; i++ {
			start := time.Now()
			threads, err := repo.ListThreadsByAccount(ctx, orgID, accountID, &folderID, 50, 0)
			durations = append(durations, time.Since(start))
			if err != nil {
				b.Fatalf("ListThreads failed: %v", err)
			}
			if len(threads) == 0 {
				b.Fatalf("Expected threads, got 0")
			}
		}
		b.StopTimer()

		p50, p95, p99 := calculatePercentiles(durations)
		b.Logf("[ListThreadsByAccount] N=%d | p50: %v | p95: %v | p99: %v", b.N, p50, p95, p99)
	})

	b.Run("FilterThreadsByAccount_SearchAndUnread", func(b *testing.B) {
		durations := make([]time.Duration, 0, b.N)
		filter := domain.ThreadFilter{
			SearchQuery: "Container",
			UnreadOnly:  false,
			Limit:       50,
			Offset:      0,
			SortBy:      "date_desc",
		}

		b.ResetTimer()
		for i := 0; i < b.N; i++ {
			start := time.Now()
			threads, err := repo.FilterThreadsByAccount(ctx, orgID, accountID, filter)
			durations = append(durations, time.Since(start))
			if err != nil {
				b.Fatalf("FilterThreads failed: %v", err)
			}
			if len(threads) == 0 {
				b.Fatalf("Expected filtered threads, got 0")
			}
		}
		b.StopTimer()

		p50, p95, p99 := calculatePercentiles(durations)
		b.Logf("[FilterThreadsByAccount] N=%d | p50: %v | p95: %v | p99: %v", b.N, p50, p95, p99)
	})

	b.Run("GetThreadDetail_MessagesAndAssociations", func(b *testing.B) {
		var threadID int64
		_ = db.GetContext(ctx, &threadID, "SELECT id FROM comm_threads WHERE account_id = ? LIMIT 1", accountID)
		durations := make([]time.Duration, 0, b.N)

		b.ResetTimer()
		for i := 0; i < b.N; i++ {
			start := time.Now()
			thread, err := repo.GetThreadByID(ctx, orgID, threadID)
			if err != nil || thread == nil {
				b.Fatalf("GetThreadByID failed: %v", err)
			}
			msgs, err := repo.ListMessagesByThread(ctx, orgID, threadID)
			if err != nil {
				b.Fatalf("ListMessagesByThread failed: %v", err)
			}
			_, _ = repo.ListLeadAssociationsByThread(ctx, orgID, threadID)
			_, _ = repo.ListCustomerAssociationsByThread(ctx, orgID, threadID)
			_, _ = repo.ListRFQAssociationsByThread(ctx, orgID, threadID)
			durations = append(durations, time.Since(start))
			if len(msgs) == 0 {
				b.Fatalf("Expected messages for thread")
			}
		}
		b.StopTimer()

		p50, p95, p99 := calculatePercentiles(durations)
		b.Logf("[GetThreadDetail] N=%d | p50: %v | p95: %v | p99: %v", b.N, p50, p95, p99)
	})

	b.Run("GetAIProcessingActivity_8Queries", func(b *testing.B) {
		durations := make([]time.Duration, 0, b.N)

		b.ResetTimer()
		for i := 0; i < b.N; i++ {
			start := time.Now()
			activity, err := repo.GetAIProcessingActivity(ctx, orgID)
			durations = append(durations, time.Since(start))
			if err != nil || activity == nil {
				b.Fatalf("GetAIProcessingActivity failed: %v", err)
			}
		}
		b.StopTimer()

		p50, p95, p99 := calculatePercentiles(durations)
		b.Logf("[GetAIProcessingActivity] N=%d | p50: %v | p95: %v | p99: %v", b.N, p50, p95, p99)
	})
}
