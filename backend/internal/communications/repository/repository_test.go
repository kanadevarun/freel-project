package repository_test

import (
	"context"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/freel/backend/internal/communications/domain"
	commRepo "github.com/freel/backend/internal/communications/repository"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func setupTestDB(t *testing.T) (*sqlx.DB, sqlmock.Sqlmock, commRepo.Repository) {
	mockDB, mock, err := sqlmock.New()
	require.NoError(t, err)

	db := sqlx.NewDb(mockDB, "sqlmock")
	repo := commRepo.NewRepository(db)
	return db, mock, repo
}

func TestRepository_AccountCRUD(t *testing.T) {
	db, mock, repo := setupTestDB(t)
	defer db.Close()

	ctx := context.Background()
	orgID := int64(1001)
	userID := int64(2001)

	account := &domain.EmailAccount{
		OrgID:             orgID,
		UserID:            userID,
		Provider:          domain.ProviderOutlook,
		EmailAddress:      "ops@freel.com",
		DisplayName:       "Operations Mailbox",
		AccessLevel:       domain.AccessLevelSharedTeam,
		AllowedRoles:      domain.JSONRoles{"OPERATIONS", "PRICING"},
		Status:            domain.AccountStatusConnected,
		IsPrimary:         true,
		ProcessingEnabled: true,
		ProviderAccountID: "ms-user-guid-123",
	}

	t.Run("CreateAccount success", func(t *testing.T) {
		mock.ExpectExec("INSERT INTO comm_accounts").
			WithArgs(
				account.OrgID, account.UserID, account.Provider, account.EmailAddress, account.DisplayName,
				account.AccessLevel, `["OPERATIONS","PRICING"]`, account.Status, account.IsPrimary, account.ProcessingEnabled,
				account.AccessTokenEncrypted, account.RefreshTokenEncrypted, account.TokenExpiresAt,
				account.OAuthScopes, account.ProviderAccountID, account.LastSyncedAt, account.LastSyncError,
			).
			WillReturnResult(sqlmock.NewResult(42, 1))

		err := repo.CreateAccount(ctx, account)
		require.NoError(t, err)
		assert.Equal(t, int64(42), account.ID)
	})

	t.Run("GetAccountByID success", func(t *testing.T) {
		rows := sqlmock.NewRows([]string{
			"id", "org_id", "user_id", "provider", "email_address", "display_name",
			"access_level", "allowed_roles", "status", "is_primary", "processing_enabled",
			"access_token_encrypted", "refresh_token_encrypted", "token_expires_at",
			"oauth_scopes", "provider_account_id", "last_synced_at", "last_sync_error",
			"created_at", "updated_at",
		}).AddRow(
			42, orgID, userID, "OUTLOOK", "ops@freel.com", "Operations Mailbox",
			"SHARED_TEAM", `["OPERATIONS","PRICING"]`, "CONNECTED", true, true,
			nil, nil, nil, nil, "ms-user-guid-123", nil, nil,
			time.Now(), time.Now(),
		)

		mock.ExpectQuery("SELECT (.+) FROM comm_accounts WHERE org_id = \\? AND id = \\?").
			WithArgs(orgID, int64(42)).
			WillReturnRows(rows)

		fetched, err := repo.GetAccountByID(ctx, orgID, 42)
		require.NoError(t, err)
		assert.Equal(t, int64(42), fetched.ID)
		assert.Equal(t, orgID, fetched.OrgID)
		assert.Equal(t, "ops@freel.com", fetched.EmailAddress)
		assert.True(t, fetched.HasRole("OPERATIONS"))
	})

	t.Run("ListAccountsForOrg multi-tenant bound", func(t *testing.T) {
		rows := sqlmock.NewRows([]string{
			"id", "org_id", "user_id", "provider", "email_address", "display_name",
			"access_level", "allowed_roles", "status", "is_primary", "processing_enabled",
			"access_token_encrypted", "refresh_token_encrypted", "token_expires_at",
			"oauth_scopes", "provider_account_id", "last_synced_at", "last_sync_error",
			"created_at", "updated_at",
		}).AddRow(
			42, orgID, userID, "OUTLOOK", "ops@freel.com", "Operations Mailbox",
			"SHARED_TEAM", `["OPERATIONS"]`, "CONNECTED", true, true,
			nil, nil, nil, nil, "ms-user-guid-123", nil, nil,
			time.Now(), time.Now(),
		)

		mock.ExpectQuery("SELECT (.+) FROM comm_accounts WHERE org_id = \\?").
			WithArgs(orgID).
			WillReturnRows(rows)

		accounts, err := repo.ListAccountsForOrg(ctx, orgID)
		require.NoError(t, err)
		assert.Len(t, accounts, 1)
		assert.Equal(t, orgID, accounts[0].OrgID)
	})

	t.Run("UpdateAccountTokens success", func(t *testing.T) {
		newAccess := "new-access-token"
		newRefresh := "new-refresh-token"
		expires := time.Now().Add(time.Hour)

		mock.ExpectExec("UPDATE comm_accounts SET access_token_encrypted = \\?, refresh_token_encrypted = \\?, token_expires_at = \\?, updated_at = NOW\\(\\) WHERE org_id = \\? AND id = \\?").
			WithArgs(&newAccess, &newRefresh, &expires, orgID, int64(42)).
			WillReturnResult(sqlmock.NewResult(0, 1))

		err := repo.UpdateAccountTokens(ctx, orgID, 42, &newAccess, &newRefresh, &expires)
		require.NoError(t, err)
	})

	t.Run("DeleteAccount success", func(t *testing.T) {
		mock.ExpectExec("DELETE FROM comm_accounts WHERE org_id = \\? AND id = \\?").
			WithArgs(orgID, int64(42)).
			WillReturnResult(sqlmock.NewResult(0, 1))

		err := repo.DeleteAccount(ctx, orgID, 42)
		require.NoError(t, err)
	})
}

func TestRepository_FolderAndThreadOperations(t *testing.T) {
	db, mock, repo := setupTestDB(t)
	defer db.Close()

	ctx := context.Background()
	orgID := int64(1001)
	accountID := int64(42)

	t.Run("UpsertFolder and ListFolders", func(t *testing.T) {
		folder := &domain.EmailFolder{
			AccountID:        accountID,
			OrgID:            orgID,
			ProviderFolderID: "AAMkAG-inbox",
			DisplayName:      "Inbox",
			FolderType:       domain.FolderTypeInbox,
			TotalItemCount:   10,
			UnreadItemCount:  2,
		}

		mock.ExpectExec("INSERT INTO comm_folders").
			WithArgs(
				folder.AccountID, folder.OrgID, folder.ProviderFolderID, folder.DisplayName,
				folder.FolderType, folder.ParentFolderID, folder.TotalItemCount, folder.UnreadItemCount,
				folder.SyncCursor, folder.LastSyncedAt,
			).
			WillReturnResult(sqlmock.NewResult(101, 1))

		err := repo.UpsertFolder(ctx, folder)
		require.NoError(t, err)
		assert.Equal(t, int64(101), folder.ID)

		rows := sqlmock.NewRows([]string{
			"id", "account_id", "org_id", "provider_folder_id", "display_name",
			"folder_type", "parent_folder_id", "total_item_count", "unread_item_count",
			"sync_cursor", "last_synced_at", "created_at", "updated_at",
		}).AddRow(
			101, accountID, orgID, "AAMkAG-inbox", "Inbox",
			"INBOX", nil, 10, 2,
			nil, nil, time.Now(), time.Now(),
		)

		mock.ExpectQuery("SELECT (.+) FROM comm_folders WHERE org_id = \\? AND account_id = \\?").
			WithArgs(orgID, accountID).
			WillReturnRows(rows)

		folders, err := repo.ListFoldersByAccount(ctx, orgID, accountID)
		require.NoError(t, err)
		assert.Len(t, folders, 1)
		assert.Equal(t, "Inbox", folders[0].DisplayName)
	})

	t.Run("UpsertThread and ListThreads", func(t *testing.T) {
		thread := &domain.EmailThread{
			AccountID:        accountID,
			OrgID:            orgID,
			ProviderThreadID: "AAQkAG-thread-1",
			Subject:          "Booking Confirmation #BK-4921",
			Snippet:          "Your container booking has been confirmed.",
			FirstMessageAt:   time.Now().Add(-2 * time.Hour),
			LastMessageAt:    time.Now(),
			MessageCount:     2,
			UnreadCount:      1,
			HasAttachments:   true,
		}

		mock.ExpectExec("INSERT INTO comm_threads").
			WithArgs(
				thread.AccountID, thread.OrgID, thread.ProviderThreadID, thread.Subject,
				thread.Snippet, thread.FirstMessageAt, thread.LastMessageAt, thread.MessageCount,
				thread.UnreadCount, thread.HasAttachments, thread.IsArchived, thread.IsStarred,
			).
			WillReturnResult(sqlmock.NewResult(201, 1))

		err := repo.UpsertThread(ctx, thread)
		require.NoError(t, err)
		assert.Equal(t, int64(201), thread.ID)

		threadRows := sqlmock.NewRows([]string{
			"id", "account_id", "org_id", "provider_thread_id", "subject",
			"snippet", "first_message_at", "last_message_at", "message_count",
			"unread_count", "has_attachments", "is_archived", "is_starred",
			"created_at", "updated_at",
		}).AddRow(
			201, accountID, orgID, "AAQkAG-thread-1", "Booking Confirmation #BK-4921",
			"Your container booking has been confirmed.", time.Now(), time.Now(), 2,
			1, true, false, false,
			time.Now(), time.Now(),
		)

		mock.ExpectQuery("SELECT (.+) FROM comm_threads t WHERE t.org_id = \\? AND t.account_id = \\? AND \\(NOT EXISTS \\(SELECT 1 FROM comm_ai_insights nf WHERE (.+) nf.processing_status = 'EXCLUDED'\\) OR EXISTS \\(SELECT 1 FROM comm_ai_insights fi WHERE (.+) fi.is_logistics_related = TRUE\\)\\)").
			WithArgs(orgID, accountID, 50, 0).
			WillReturnRows(threadRows)

		threads, err := repo.ListThreadsByAccount(ctx, orgID, accountID, nil, 50, 0)
		require.NoError(t, err)
		assert.Len(t, threads, 1)
		assert.Equal(t, "Booking Confirmation #BK-4921", threads[0].Subject)
	})
}

func TestRepository_MessageAndCRMAssociations(t *testing.T) {
	db, mock, repo := setupTestDB(t)
	defer db.Close()

	ctx := context.Background()
	orgID := int64(1001)
	accountID := int64(42)
	threadID := int64(201)

	t.Run("UpsertMessage and ListMessagesByThread", func(t *testing.T) {
		msg := &domain.EmailMessage{
			AccountID:         accountID,
			ThreadID:          threadID,
			OrgID:             orgID,
			ProviderMessageID: "AAMkAD-msg-1",
			SenderName:        "Carrier Support",
			SenderEmail:       "support@msc.com",
			Recipients:        []domain.EmailAddressPair{{Name: "Ops Team", Email: "ops@freel.com"}},
			Subject:           "Booking Confirmation #BK-4921",
			BodySnippet:       "Your container booking has been confirmed.",
			ReceivedAt:        time.Now(),
		}

		mock.ExpectExec("INSERT INTO comm_messages").
			WithArgs(
				msg.AccountID, msg.ThreadID, msg.FolderID, msg.OrgID, msg.ProviderMessageID,
				msg.InternetMessageID, msg.ConversationIndex, msg.SenderName, msg.SenderEmail,
				`[{"name":"Ops Team","email":"ops@freel.com"}]`, nil, nil, msg.Subject, msg.BodySnippet,
				msg.BodyText, msg.BodyHTML, msg.HasAttachments, msg.IsRead, msg.IsDraft,
				msg.SentAt, msg.ReceivedAt, msg.InReplyTo, msg.ReferencesHeader,
			).
			WillReturnResult(sqlmock.NewResult(301, 1))

		err := repo.UpsertMessage(ctx, msg)
		require.NoError(t, err)
		assert.Equal(t, int64(301), msg.ID)

		msgRows := sqlmock.NewRows([]string{
			"id", "account_id", "thread_id", "folder_id", "org_id", "provider_message_id",
			"internet_message_id", "conversation_index", "sender_name", "sender_email",
			"recipients", "cc_recipients", "bcc_recipients", "subject", "body_snippet",
			"body_text", "body_html", "has_attachments", "is_read", "is_draft",
			"sent_at", "received_at", "in_reply_to", "references_header", "created_at",
		}).AddRow(
			301, accountID, threadID, nil, orgID, "AAMkAD-msg-1",
			nil, nil, "Carrier Support", "support@msc.com",
			`[{"name":"Ops Team","email":"ops@freel.com"}]`, nil, nil, "Booking Confirmation #BK-4921", "Snippet",
			nil, nil, false, true, false,
			nil, time.Now(), nil, nil, time.Now(),
		)

		mock.ExpectQuery("SELECT (.+) FROM comm_messages WHERE org_id = \\? AND thread_id = \\?").
			WithArgs(orgID, threadID).
			WillReturnRows(msgRows)

		messages, err := repo.ListMessagesByThread(ctx, orgID, threadID)
		require.NoError(t, err)
		assert.Len(t, messages, 1)
		assert.Equal(t, "support@msc.com", messages[0].SenderEmail)
		assert.Equal(t, "Ops Team", messages[0].Recipients[0].Name)
	})

	t.Run("CreateLeadAssociation and ListLeadAssociations", func(t *testing.T) {
		assoc := &domain.EmailLeadAssociation{
			OrgID:              orgID,
			ThreadID:           threadID,
			LeadID:             555,
			AssociatedByUserID: 2001,
			AssociationType:    domain.AssocTypeManual,
		}

		mock.ExpectExec("INSERT INTO comm_lead_associations").
			WithArgs(
				assoc.OrgID, assoc.ThreadID, assoc.MessageID, assoc.LeadID,
				assoc.AssociatedByUserID, assoc.AssociationType,
			).
			WillReturnResult(sqlmock.NewResult(401, 1))

		err := repo.CreateLeadAssociation(ctx, assoc)
		require.NoError(t, err)
		assert.Equal(t, int64(401), assoc.ID)

		rows := sqlmock.NewRows([]string{
			"id", "org_id", "thread_id", "message_id", "lead_id",
			"associated_by_user_id", "association_type", "created_at",
		}).AddRow(
			401, orgID, threadID, nil, 555,
			2001, "MANUAL_LINK", time.Now(),
		)

		mock.ExpectQuery("SELECT (.+) FROM comm_lead_associations WHERE org_id = \\? AND thread_id = \\?").
			WithArgs(orgID, threadID).
			WillReturnRows(rows)

		list, err := repo.ListLeadAssociationsByThread(ctx, orgID, threadID)
		require.NoError(t, err)
		assert.Len(t, list, 1)
		assert.Equal(t, int64(555), list[0].LeadID)
	})
}

