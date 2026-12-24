package outreach

import (
	"context"
	"testing"

	"github.com/freel/backend/internal/svcerror"
)

// orgOnly is a data layer stub that only answers RecordInOrg.
type orgOnly struct {
	Datalayer
	known map[int64]bool
}

func (o orgOnly) RecordInOrg(_ context.Context, _ string, id int64, _ int32) (bool, error) {
	return o.known[id], nil
}

func TestCleanActivity(t *testing.T) {
	b := &businessLogic{dl: orgOnly{known: map[int64]bool{7: true}}}
	ctx := context.Background()
	call := func(typ, subject, status, priority string, lead *int64) (string, string, string, error) {
		err := b.cleanActivity(ctx, 2, &typ, &subject, &status, &priority, lead, nil)
		return typ, status, priority, err
	}

	typ, status, prio, err := call(" call ", "Intro call", "", "", nil)
	if err != nil || typ != "CALL" || status != "PENDING" || prio != "MEDIUM" {
		t.Fatalf("defaults: %v %s %s %s", err, typ, status, prio)
	}
	ours := int64(7)
	if _, _, _, err := call("EMAIL", "Hello", "PENDING", "HIGH", &ours); err != nil {
		t.Fatalf("own lead refused: %v", err)
	}
	theirs := int64(99)
	bad := map[string]func() error{
		"blank request":      func() error { _, _, _, e := call("", "", "", "", nil); return e },
		"no subject":         func() error { _, _, _, e := call("CALL", "   ", "", "", nil); return e },
		"unknown type":       func() error { _, _, _, e := call("FAX", "x", "", "", nil); return e },
		"unknown status":     func() error { _, _, _, e := call("CALL", "x", "DONE", "", nil); return e },
		"other company lead": func() error { _, _, _, e := call("CALL", "x", "", "", &theirs); return e },
	}
	for name, f := range bad {
		err := f()
		se, ok := err.(*svcerror.ServiceError)
		if !ok || se.Code != svcerror.ErrInvalidArgument {
			t.Errorf("%s: expected a 400, got %v", name, err)
		}
	}
}
