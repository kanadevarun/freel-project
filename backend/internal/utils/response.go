package utils

import (
	"encoding/json"
	"log"
	"net/http"
	"regexp"
)

type SuccessResponse struct {
	Success bool        `json:"success"`
	Message string      `json:"message,omitempty"`
	Data    interface{} `json:"data,omitempty"`
}

type ErrorResponse struct {
	Success bool        `json:"success"`
	Message string      `json:"message"`
	Error   interface{} `json:"error,omitempty"`
}

type ErrorDetail struct {
	Code string `json:"code"`
}

func JSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if data != nil {
		json.NewEncoder(w).Encode(data)
	}
}

func Success(w http.ResponseWriter, status int, message string, data interface{}) {
	JSON(w, status, SuccessResponse{
		Success: true,
		Message: message,
		Data:    data,
	})
}

func Error(w http.ResponseWriter, status int, message string, errorCode string) {
	message = SafeErrorMessage(status, message)
	var errDetail interface{}
	if errorCode != "" {
		errDetail = ErrorDetail{Code: errorCode}
	}
	JSON(w, status, ErrorResponse{
		Success: false,
		Message: message,
		Error:   errDetail,
	})
}

// internalDetail matches error text that only makes sense inside the server:
// database and driver errors, network failures, Go runtime text and file
// paths. ~950 handlers pass err.Error() straight to Error(), which showed
// these to users (and told attackers how the server is built).
var internalDetail = regexp.MustCompile(`(?i)(\berror \d{4}\b|sql: |sqlx|sqlstate|unknown column|table '[^']*' doesn't exist|duplicate entry|you have an error in your sql|syntax error|dial tcp|connection refused|no such host|i/o timeout|context deadline exceeded|context canceled|broken pipe|unexpected eof|runtime error|nil pointer|invalid memory address|goroutine|panic:|\.go:\d+|rpc error|x509:|cipher: |failed to decrypt|json: cannot|json: unsupported|%!)`)

var duplicateEntry = regexp.MustCompile(`(?i)duplicate entry`)

// SafeErrorMessage returns the message to show for an error reply. Messages
// written for people pass through; internal error text is logged and replaced
// with a plain sentence.
// awsSDKError matches errors from the AWS SDK ("operation error Cognito Identity
// Provider: InitiateAuth, https response error StatusCode: 400, RequestID: ...").
var awsSDKError = regexp.MustCompile(`(?i)operation error |https response error|RequestID:`)

// awsExceptionName finds the service exception name, e.g. NotAuthorizedException.
var awsExceptionName = regexp.MustCompile(`\b([A-Z][A-Za-z]+Exception)\b`)

func SafeErrorMessage(status int, message string) string {
	if message != "" && awsSDKError.MatchString(message) {
		// Keep only the exception name: the sign-in screens turn names such as
		// NotAuthorizedException into friendly text. The rest (request IDs,
		// endpoints, configuration values) stays in the server log.
		log.Printf("[http] %d reply hid AWS error detail: %s", status, message)
		if names := awsExceptionName.FindAllStringSubmatch(message, -1); len(names) > 0 {
			return names[len(names)-1][1]
		}
		if status >= 500 {
			return "Something went wrong on our side. Please try again."
		}
		return "That request could not be completed. Please check the details and try again."
	}
	if message == "" || !internalDetail.MatchString(message) {
		return message
	}
	log.Printf("[http] %d reply hid internal error detail: %s", status, message)
	switch {
	case duplicateEntry.MatchString(message):
		return "That record already exists."
	case status >= 500:
		return "Something went wrong on our side. Please try again."
	default:
		return "That request could not be completed. Please check the details and try again."
	}
}
