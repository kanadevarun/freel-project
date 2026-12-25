package domain

import "errors"

var (
	ErrUnauthorized            = errors.New("communications: caller context is unauthorized")
	ErrForbiddenPrivateMailbox = errors.New("communications: access forbidden to private employee mailbox")
	ErrForbiddenTeamMailbox    = errors.New("communications: access forbidden to shared team mailbox")
	ErrAccountNotFound         = errors.New("communications: email account not found")
	ErrMailboxNotTeamMember    = errors.New("communications: this mailbox is not a team member's email; add the person under Team members first, or connect it as a shared mailbox while signed in as an admin")
	ErrFolderNotFound          = errors.New("communications: folder not found")
	ErrThreadNotFound          = errors.New("communications: thread not found")
	ErrMessageNotFound         = errors.New("communications: message not found")
	ErrAttachmentNotFound      = errors.New("communications: attachment not found")
	ErrTenantMismatch          = errors.New("communications: tenant organization isolation violation")
	ErrInvalidAccountData      = errors.New("communications: invalid email account parameters")
	ErrDuplicateAccount        = errors.New("communications: email account already registered for organization")
	ErrInvalidRecipient        = errors.New("communications: one or more recipient email addresses are invalid")
	ErrEmptySubject            = errors.New("communications: subject cannot be empty")
	ErrEmptyBody               = errors.New("communications: message body cannot be empty")
	ErrDraftNotFound           = errors.New("communications: draft message not found")
	ErrNotADraft               = errors.New("communications: target message is not a draft")
	ErrIdempotencyConflict     = errors.New("communications: operation with this idempotency key is already processing or has completed")
	ErrAttachmentTooLarge      = errors.New("communications: attachment file exceeds maximum allowed size")
	ErrInvalidAttachmentType   = errors.New("communications: attachment file extension or MIME type is not permitted")
	ErrProviderSendFailed      = errors.New("communications: email provider rejected outbound transmission")
	ErrCRMRecordNotFound       = errors.New("communications: target CRM record not found in caller organization")
	ErrDuplicateAssociation    = errors.New("communications: thread is already associated with this CRM record")
	ErrInvalidCRMEntityType    = errors.New("communications: invalid CRM entity type (must be LEAD, CUSTOMER, or RFQ)")
	ErrForbidden               = errors.New("communications: caller lacks required administrative privileges")
	ErrNotFound                = errors.New("communications: requested record not found")
	ErrShipmentChangeNotFound  = errors.New("communications: shipment change record not found")
)

