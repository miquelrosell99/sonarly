package users

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/miquelrosell99/sonarly/server/internal/httpserver"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
	"golang.org/x/crypto/bcrypt"
)

var ErrCurrentPasswordWrong = errors.New("current password is incorrect")

// PlaybackUpdateInput is the self-service playback patch: absent keys stay
// untouched, explicit null clears the column (back to server default).
type PlaybackUpdateInput struct {
	MaxBitrateKbps  OptionalInt    `json:"maxBitrateKbps"`
	TranscodeFormat OptionalString `json:"transcodeFormat"`
}

// ChangePassword rotates the caller's account password after verifying the
// current password with bcrypt (outside any DB transaction). Both bcrypt
// password_hash and AES-GCM subsonic_password_encrypted are updated from the
// same new password via hashCredentials, and every other session of the user
// is deleted inside the same transaction; the current session and all API
// keys remain valid. Subsonic token auth (t = md5(password + salt)) uses the
// new password immediately.
func (s *Service) ChangePassword(ctx context.Context, userID, currentSID, currentPassword, newPassword string) error {
	u, err := GetByID(ctx, s.db, userID)
	if IsNoRows(err) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("load user: %w", err)
	}
	if bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(currentPassword)) != nil {
		return ErrCurrentPasswordWrong
	}
	if len(newPassword) < MinPasswordLength {
		return ErrPasswordTooShort
	}
	passwordHash, subsonicEnc, err := hashCredentials(newPassword, s.secret)
	if err != nil {
		return err
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin password change: %w", err)
	}
	defer tx.Rollback()
	if err := UpdateProfile(ctx, tx, userID, OptionalString{}, OptionalString{}, OptionalString{}, &passwordHash, &subsonicEnc); err != nil {
		return fmt.Errorf("update password: %w", err)
	}
	if err := s.sessions.DeleteOtherSessionsForUserTx(ctx, tx, userID, currentSID); err != nil {
		return fmt.Errorf("invalidate other sessions: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit password change: %w", err)
	}
	return nil
}

// UpdatePlayback applies self-service transcode format/bitrate changes with
// the same bounds as admin user updates. users.max_bitrate_kbps remains a
// hard ceiling enforced by playback's transcode decision.
func (s *Service) UpdatePlayback(ctx context.Context, userID string, in PlaybackUpdateInput) (*PublicUser, error) {
	if in.TranscodeFormat.Set && !in.TranscodeFormat.Null && !validTranscodeFormat(in.TranscodeFormat.Value) {
		return nil, ErrInvalidTranscode
	}
	if in.MaxBitrateKbps.Set && !in.MaxBitrateKbps.Null &&
		(in.MaxBitrateKbps.Value < minBitrateKbps || in.MaxBitrateKbps.Value > maxBitrateKbps) {
		return nil, ErrInvalidBitrate
	}
	if err := UpdateTranscoding(ctx, s.db, userID, in.MaxBitrateKbps, in.TranscodeFormat); err != nil {
		return nil, fmt.Errorf("update playback: %w", err)
	}
	return s.GetPublicByID(ctx, userID)
}

func (h *Handler) changePassword(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CurrentPassword string `json:"currentPassword"`
		NewPassword     string `json:"newPassword"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	id, _ := auth.IdentityFrom(r.Context())
	if err := h.svc.ChangePassword(r.Context(), id.UserID, id.SessionID, body.CurrentPassword, body.NewPassword); err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *Handler) patchPlayback(w http.ResponseWriter, r *http.Request) {
	var body PlaybackUpdateInput
	if !decodeJSON(w, r, &body) {
		return
	}
	id, _ := auth.IdentityFrom(r.Context())
	user, err := h.svc.UpdatePlayback(r.Context(), id.UserID, body)
	if err != nil {
		writeServiceError(w, r, err)
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"user": user})
}
