package gmail

import (
	"context"
	"encoding/base64"
	"net/http"
	"strings"
	"testing"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func b64(s string) string { return base64.URLEncoding.EncodeToString([]byte(s)) }

// A message the way Gmail returns one with a file: multipart/mixed holding
// multipart/alternative (text + HTML), a PDF, and an inline signature image.
// attachmentId changes on every fetch, as Gmail's does.
func nestedMessage(attID string) map[string]interface{} {
	return map[string]interface{}{
		"id": "m1", "threadId": "t1", "internalDate": "1798700000000", "labelIds": []string{"INBOX", "UNREAD"},
		"payload": map[string]interface{}{
			"partId": "", "mimeType": "multipart/mixed",
			"headers": []map[string]string{{"name": "Subject", "value": "Quote BOM-DXB"}, {"name": "From", "value": "Priya <priya@example.com>"}},
			"parts": []map[string]interface{}{
				{"partId": "0", "mimeType": "multipart/alternative", "parts": []map[string]interface{}{
					{"partId": "0.0", "mimeType": "text/plain", "body": map[string]interface{}{"data": b64("Please quote 310 kg.")}},
					{"partId": "0.1", "mimeType": "text/html", "body": map[string]interface{}{"data": b64("<p>Please quote 310 kg.</p>")}},
				}},
				{"partId": "1", "mimeType": "application/pdf", "filename": "Packing_List.pdf",
					"headers": []map[string]string{{"name": "Content-Disposition", "value": "attachment; filename=\"Packing_List.pdf\""}},
					"body":    map[string]interface{}{"attachmentId": attID, "size": 2048}},
				{"partId": "2", "mimeType": "image/png", "filename": "logo.png",
					"headers": []map[string]string{{"name": "Content-Disposition", "value": "inline"}, {"name": "Content-ID", "value": "<logo1>"}},
					"body":    map[string]interface{}{"attachmentId": "img-" + attID, "size": 300}},
			},
		},
	}
}

func TestGmail_NestedMessageKeepsBodyAndAttachments(t *testing.T) {
	c := NewClient(&Config{GmailBaseURL: "http://mock-gmail"}, &mockHTTPClient{handler: func(req *http.Request) (*http.Response, error) {
		return jsonResponse(200, nestedMessage("ATT-A")), nil
	}})
	msg, err := c.FetchMessageDetail(context.Background(), &domain.EmailAccount{ID: 1, OrgID: 7}, "m1", "token")
	require.NoError(t, err)

	assert.Equal(t, "Please quote 310 kg.", *msg.BodyText)
	assert.Equal(t, "<p>Please quote 310 kg.</p>", *msg.BodyHTML)
	assert.True(t, msg.HasAttachments)
	require.Len(t, msg.Attachments, 2)
	pdf := msg.Attachments[0]
	assert.Equal(t, "1", pdf.ProviderAttachmentID, "the stable partId, not Gmail's changing attachmentId")
	assert.Equal(t, "Packing_List.pdf", pdf.FileName)
	assert.Equal(t, "application/pdf", pdf.ContentType)
	assert.EqualValues(t, 2048, pdf.SizeBytes)
	assert.False(t, pdf.IsInline)
	assert.EqualValues(t, 7, pdf.OrgID)
	assert.True(t, msg.Attachments[1].IsInline, "signature image is inline")
	assert.Equal(t, "logo1", *msg.Attachments[1].ContentID)
}

func TestGmail_PlainMessageHasNoAttachments(t *testing.T) {
	c := NewClient(&Config{GmailBaseURL: "http://mock-gmail"}, &mockHTTPClient{handler: func(req *http.Request) (*http.Response, error) {
		return jsonResponse(200, map[string]interface{}{"id": "m2", "threadId": "t2", "payload": map[string]interface{}{
			"mimeType": "multipart/alternative", "parts": []map[string]interface{}{
				{"partId": "0", "mimeType": "text/plain", "body": map[string]interface{}{"data": b64("hi")}},
				{"partId": "1", "mimeType": "text/html", "body": map[string]interface{}{"data": b64("<b>hi</b>")}},
			}}}), nil
	}})
	msg, err := c.FetchMessageDetail(context.Background(), &domain.EmailAccount{ID: 1, OrgID: 7}, "m2", "token")
	require.NoError(t, err)
	assert.False(t, msg.HasAttachments, "text + HTML alone is not an attachment")
	assert.Empty(t, msg.Attachments)
	assert.Equal(t, "hi", *msg.BodyText)
}

func TestGmail_GetAttachmentContentUsesCurrentAttachmentID(t *testing.T) {
	var fileRequest string
	c := NewClient(&Config{GmailBaseURL: "http://mock-gmail"}, &mockHTTPClient{handler: func(req *http.Request) (*http.Response, error) {
		if strings.Contains(req.URL.Path, "/attachments/") {
			fileRequest = req.URL.Path
			// Gmail sends file data unpadded.
			return jsonResponse(200, map[string]interface{}{"data": base64.RawURLEncoding.EncodeToString([]byte("%PDF-1.4 packing list"))}), nil
		}
		return jsonResponse(200, nestedMessage("ATT-B")), nil
	}})
	data, err := c.GetAttachmentContent(context.Background(), "m1", "1", "token")
	require.NoError(t, err)
	assert.Equal(t, "%PDF-1.4 packing list", string(data))
	assert.Equal(t, "/me/messages/m1/attachments/ATT-B", fileRequest)

	_, err = c.GetAttachmentContent(context.Background(), "m1", "9", "token")
	assert.ErrorIs(t, err, domain.ErrAttachmentNotFound)
}
