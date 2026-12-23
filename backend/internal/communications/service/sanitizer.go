package service

import (
	"regexp"
	"strings"
)

var (
	// Remove script, iframe, object, embed, applet, meta, link tags and their contents
	dangerousTagsRegex = regexp.MustCompile(`(?i)<(script|iframe|object|embed|applet|meta|link)\b[^>]*>[\s\S]*?</(script|iframe|object|embed|applet|meta|link)>`)
	// Remove any self-closing or unclosed dangerous tags
	selfClosingDangerousRegex = regexp.MustCompile(`(?i)<(script|iframe|object|embed|applet|meta|link)\b[^>]*>`)
	// Remove inline event handlers: onclick, onerror, onload, etc.
	eventHandlerRegex = regexp.MustCompile(`(?i)\s+on[a-z]+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)`)
	// Remove javascript: and vbscript: URLs
	scriptProtocolRegex = regexp.MustCompile(`(?i)(href|src)\s*=\s*["']?\s*(javascript|vbscript|data):[^"'>\s]*`)
)

// SanitizeHTML strips active scripts, dangerous iframe/object tags, and event handlers from HTML.
func SanitizeHTML(rawHTML string) string {
	if strings.TrimSpace(rawHTML) == "" {
		return ""
	}

	sanitized := dangerousTagsRegex.ReplaceAllString(rawHTML, "")
	sanitized = selfClosingDangerousRegex.ReplaceAllString(sanitized, "")
	sanitized = eventHandlerRegex.ReplaceAllString(sanitized, "")
	sanitized = scriptProtocolRegex.ReplaceAllString(sanitized, `$1="#"`)

	return sanitized
}

