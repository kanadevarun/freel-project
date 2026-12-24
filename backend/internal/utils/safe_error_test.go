package utils

import "testing"

func TestSafeErrorMessageHidesInternalDetail(t *testing.T) {
	cases := []struct {
		status int
		in     string
		want   string
	}{
		{500, "Error 1054 (42S22): Unknown column 'x' in 'field list'", "Something went wrong on our side. Please try again."},
		{500, "dial tcp 127.0.0.1:3306: connect: connection refused", "Something went wrong on our side. Please try again."},
		{400, "json: cannot unmarshal string into Go value of type int64", "That request could not be completed. Please check the details and try again."},
		{409, "Error 1062 (23000): Duplicate entry 'a@b.c' for key 'users.email'", "That record already exists."},
		{500, "runtime error: invalid memory address or nil pointer dereference", "Something went wrong on our side. Please try again."},
		{401, "operation error Cognito Identity Provider: InitiateAuth, https response error StatusCode: 400, RequestID: 17c5-aa, NotAuthorizedException: Incorrect username or password.", "NotAuthorizedException"},
		{401, "operation error Cognito Identity Provider: InitiateAuth, https response error StatusCode: 400, RequestID: 17c5-aa, InvalidParameterException: Value '' at 'clientId' failed", "InvalidParameterException"},
		{500, "operation error S3: PutObject, https response error StatusCode: 403, RequestID: X", "Something went wrong on our side. Please try again."},
		// Messages written for people pass through unchanged.
		{400, "Email is required.", "Email is required."},
		{404, "Shipment not found", "Shipment not found"},
		{403, "You don't have permission to approve this quote.", "You don't have permission to approve this quote."},
	}
	for _, c := range cases {
		if got := SafeErrorMessage(c.status, c.in); got != c.want {
			t.Errorf("SafeErrorMessage(%d, %q) = %q, want %q", c.status, c.in, got, c.want)
		}
	}
}
