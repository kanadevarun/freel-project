package search_test

import (
	"context"
	"testing"

	"github.com/freel/backend/internal/search"
)

func TestFilterByPermission(t *testing.T) {
	res := &search.SearchResponse{
		TotalMatches: 9,
		Groups: []search.SearchResultGroup{
			{Category: search.CategoryShipment, Count: 2},
			{Category: search.CategoryInvoice, Count: 3},
			{Category: search.CategoryLead, Count: 1},
			{Category: search.CategoryBooking, Count: 2},
			{Category: search.Category("UNKNOWN"), Count: 1},
		},
	}
	asked := map[string]int{}
	canRead := func(_ context.Context, resource string) bool {
		asked[resource]++
		return resource == "SHIPMENTS" || resource == "LEADS"
	}

	search.FilterByPermission(context.Background(), res, canRead)

	var got []search.Category
	for _, g := range res.Groups {
		got = append(got, g.Category)
	}
	want := []search.Category{search.CategoryShipment, search.CategoryLead, search.CategoryBooking}
	if len(got) != len(want) {
		t.Fatalf("groups = %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("groups = %v, want %v", got, want)
		}
	}
	if res.TotalMatches != 5 {
		t.Errorf("TotalMatches = %d, want 5", res.TotalMatches)
	}
	if asked["SHIPMENTS"] != 1 {
		t.Errorf("SHIPMENTS checked %d times, want once", asked["SHIPMENTS"])
	}
}

func TestFilterByPermission_NilCheckerKeepsAll(t *testing.T) {
	res := &search.SearchResponse{TotalMatches: 1, Groups: []search.SearchResultGroup{{Category: search.CategoryInvoice, Count: 1}}}
	search.FilterByPermission(context.Background(), res, nil)
	if len(res.Groups) != 1 {
		t.Fatal("a nil checker must not drop results")
	}
}
