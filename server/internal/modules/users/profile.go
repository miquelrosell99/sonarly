package users

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/miquelrosell99/sonarly/server/internal/httpserver"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
)

// ProfileUpdateInput is the self-service PATCH /api/me body: only display
// name, surname, and email are writable. Decoded without DisallowUnknownFields
// (matching adminUpdate and decodeJSON): unknown keys such as isAdmin or
// password are ignored and never reach SQL.
type ProfileUpdateInput struct {
	Name    OptionalString `json:"name"`
	Surname OptionalString `json:"surname"`
	Email   OptionalString `json:"email"`
}

func trimOptionalProfileString(v OptionalString) OptionalString {
	if !v.Set || v.Null {
		return v
	}
	trimmed := strings.TrimSpace(v.Value)
	if trimmed == "" {
		return OptionalString{Set: true, Null: true}
	}
	return OptionalString{Set: true, Value: trimmed}
}

// UpdateOwnProfile applies a self-service profile patch: omitted fields stay
// unchanged; strings are trimmed and empty/whitespace strings or explicit null
// clear the column to NULL (the optTrimmed convention used by Setup/CreateUser).
func (s *Service) UpdateOwnProfile(ctx context.Context, userID string, in ProfileUpdateInput) (*PublicUser, error) {
	name := trimOptionalProfileString(in.Name)
	surname := trimOptionalProfileString(in.Surname)
	email := trimOptionalProfileString(in.Email)
	if err := UpdateProfile(ctx, s.db, userID, name, surname, email, nil, nil); err != nil {
		return nil, err
	}
	user, err := s.GetPublicByID(ctx, userID)
	if err != nil {
		return nil, err
	}
	return user, nil
}

func (h *Handler) patchProfile(w http.ResponseWriter, r *http.Request) {
	var in ProfileUpdateInput
	if !decodeJSON(w, r, &in) {
		return
	}
	id, _ := auth.IdentityFrom(r.Context())
	user, err := h.svc.UpdateOwnProfile(r.Context(), id.UserID, in)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			httpserver.Error(w, http.StatusUnauthorized, "Unauthorized")
			return
		}
		writeServiceError(w, r, err)
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"user": user})
}
