package presentationintake

import (
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Clarifications are untrusted user choices made after the last verified turn.
// They cannot provide a topic, change pricing or choose a provider.
type Clarifications struct {
	Audience   string `json:"audience,omitempty"`
	Purpose    string `json:"purpose,omitempty"`
	Style      string `json:"style,omitempty"`
	SlideCount int    `json:"slide_count,omitempty"`
	Details    string `json:"details,omitempty"`
}

func (b Brief) WithClarifications(c Clarifications) (Brief, error) {
	invalid := errors.New("invalid presentation clarification")
	if c.SlideCount != 0 {
		if c.SlideCount != 5 && c.SlideCount != 10 {
			return Brief{}, invalid
		}
		b.SlideCount = c.SlideCount
	}
	for _, field := range []struct {
		value  string
		target *string
		max    int
	}{
		{c.Audience, &b.Audience, 160}, {c.Purpose, &b.Purpose, 160}, {c.Style, &b.Style, 120},
		{c.Details, &b.Notes, 500},
	} {
		if !utf8.ValidString(field.value) || utf8.RuneCountInString(field.value) > field.max {
			return Brief{}, invalid
		}
		value := singleLine(field.value)
		if strings.IndexFunc(value, unicode.IsControl) >= 0 {
			return Brief{}, invalid
		}
		if value == "" {
			continue
		}
		if field.target == &b.Notes && b.Notes != "" {
			b.Notes += "\n" + value
		} else {
			*field.target = value
		}
	}
	return b, nil
}
