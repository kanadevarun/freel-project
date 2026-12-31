package gmail

import (
	"strings"
	"testing"

	"github.com/freel/backend/internal/communications/domain"
	"github.com/freel/backend/internal/communications/provider"
)

func TestReplyKeepsConversationHeaders(t *testing.T) {
	input := provider.OutboundMessageInput{
		Subject:          "Re: Air freight quote",
		BodyText:         "Our offers",
		ToRecipients:     []domain.EmailAddressPair{{Email: "priya@example.com"}},
		InReplyTo:        "<abc@mail.example.com>",
		References:       "<first@mail.example.com> <abc@mail.example.com>",
		ProviderThreadID: "18c2f",
	}
	raw, err := buildRFC2822Message("desk@example.com", input)
	if err != nil {
		t.Fatal(err)
	}
	msg := string(raw)
	if !strings.Contains(msg, "In-Reply-To: <abc@mail.example.com>\r\n") || !strings.Contains(msg, "References: <first@mail.example.com> <abc@mail.example.com>\r\n") {
		t.Errorf("reply headers missing:\n%s", msg)
	}
	if got := gmailMessage("x", input)["threadId"]; got != "18c2f" {
		t.Errorf("threadId = %q, want 18c2f", got)
	}
	if _, ok := gmailMessage("x", provider.OutboundMessageInput{})["threadId"]; ok {
		t.Error("a new email must not name a thread")
	}
}

func TestReplyHeaderCannotInjectHeaders(t *testing.T) {
	raw, _ := buildRFC2822Message("desk@example.com", provider.OutboundMessageInput{
		Subject: "Re: x", BodyText: "b", InReplyTo: "<a@b>\r\nBcc: attacker@example.com",
	})
	if strings.Contains(string(raw), "\r\nBcc:") {
		t.Errorf("a line break in In-Reply-To added a header:\n%s", raw)
	}
}
