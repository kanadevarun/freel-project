package server

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestOceanCarriersOff(t *testing.T) {
	h := oceanCarriersOff(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) }))
	cases := map[string]int{
		"/api/v1/carriers/msc/commercial-schedules/routes": http.StatusNotFound,
		"/api/carriers/msc/jit/events":                     http.StatusNotFound,
		"/api/v1/carrier-integrations":                     http.StatusNotFound,
		"/api/v1/carrier-providers":                        http.StatusNotFound,
		"/api/v1/bookings":                                 http.StatusOK,
		"/api/v1/shipments/12":                             http.StatusOK,
		"/api/v1/rfqs":                                     http.StatusOK,
	}
	for path, want := range cases {
		rr := httptest.NewRecorder()
		h.ServeHTTP(rr, httptest.NewRequest(http.MethodGet, path, nil))
		if rr.Code != want {
			t.Errorf("%s: got %d, want %d", path, rr.Code, want)
		}
	}
}
