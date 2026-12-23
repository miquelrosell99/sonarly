// Library admin routes (P9c): the old features/libraries/admin-routes.ts —
// the library CRUD, both directions of the user_libraries assignment
// endpoints, and the scoped picker list. the old restartWatcher callback is
// unnecessary here: the filesystem watcher re-reads the libraries table
// every poll cycle, so a created or renamed library is picked up without a
// nudge.
package library

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/miquelrosell99/sonarly/server/internal/httpserver"
	"github.com/miquelrosell99/sonarly/server/internal/modules/auth"
)

// AdminHandler wires the library admin endpoints to HTTP.
type AdminHandler struct {
	db *sql.DB
	mw *auth.Middleware
}

// NewAdminHandler constructs the admin route handler.
func NewAdminHandler(db *sql.DB, mw *auth.Middleware) *AdminHandler {
	return &AdminHandler{db: db, mw: mw}
}

// Routes registers the library endpoints. The picker list needs any
// session (old mounted it behind the shared session middleware; a missing
// session yields an empty scope, i.e. an empty list, never host paths).
// Everything under /api/admin is admin-gated.
func (h *AdminHandler) Routes(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.mw.AuthMiddleware, auth.RequireAuth)
		r.Get("/api/libraries", h.pickerList)

		r.Route("/api/admin/libraries", func(r chi.Router) {
			r.Use(h.mw.RequireAdmin)
			r.Get("/", h.list)
			r.Post("/", h.create)
			r.Put("/{id}", h.update)
			r.Delete("/{id}", h.delete)
			r.Get("/{id}/users", h.libraryUsers)
			r.Post("/{id}/users", h.assignUsers)
			r.Delete("/{id}/users/{userId}", h.removeUser)
		})

		r.Route("/api/admin/users/{id}/libraries", func(r chi.Router) {
			r.Use(h.mw.RequireAdmin)
			r.Get("/", h.userLibraries)
			r.Post("/", h.assignLibraries)
			r.Delete("/{libraryId}", h.removeLibrary)
		})
	})
}

// pickerList is GET /api/libraries: the scope-trimmed picker DTO (B8: never
// exposes paths or patterns). Pickers only list non-personal libraries plus the
// caller's own personal library — never another user's personal library, even
// for admins or via manual user_libraries grants. Content scope (GetScope) is
// unchanged.
func (h *AdminHandler) pickerList(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	id, _ := auth.IdentityFrom(ctx)
	scope, err := GetScope(ctx, h.db, id.UserID, id.IsAdmin)
	if err != nil {
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	libs, err := List(ctx, h.db)
	if err != nil {
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	isOwnPersonal := func(lib Library) bool {
		return lib.OwnerUserID != nil && *lib.OwnerUserID == id.UserID
	}
	toPicker := func(lib Library) LibraryPicker {
		return LibraryPicker{
			ID: lib.ID, Name: lib.Name, IsDefault: lib.IsDefault,
			IsUserLibrary: lib.OwnerUserID != nil,
			CanUpload:     id.IsAdmin || isOwnPersonal(lib),
		}
	}
	out := []LibraryPicker{}
	if scope.All {
		// Shared/non-personal libraries plus own personal library in List order.
		for _, lib := range libs {
			if lib.OwnerUserID == nil || isOwnPersonal(lib) {
				out = append(out, toPicker(lib))
			}
		}
	} else {
		// the retired server order: the scope's assignment order, not the libraries table order.
		byID := make(map[string]Library, len(libs))
		for _, lib := range libs {
			byID[lib.ID] = lib
		}
		included := make(map[string]bool, len(scope.IDs))
		for _, assigned := range scope.IDs {
			if lib, ok := byID[assigned]; ok && (lib.OwnerUserID == nil || isOwnPersonal(lib)) {
				out = append(out, toPicker(lib))
				included[lib.ID] = true
			}
		}
		// The owner always sees their own personal library, even if the grant row is missing.
		for _, lib := range libs {
			if isOwnPersonal(lib) && !included[lib.ID] {
				out = append(out, toPicker(lib))
				included[lib.ID] = true
			}
		}
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"libraries": out})
}

func (h *AdminHandler) list(w http.ResponseWriter, r *http.Request) {
	libs, err := List(r.Context(), h.db)
	if err != nil {
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	if libs == nil {
		libs = []Library{}
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"libraries": libs})
}

func (h *AdminHandler) create(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name            string `json:"name"`
		Path            string `json:"path"`
		OrganizePattern string `json:"organizePattern"`
		IsDefault       *bool  `json:"isDefault"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpserver.Error(w, http.StatusBadRequest, "Invalid input")
		return
	}
	if body.Name == "" || body.Path == "" {
		httpserver.Error(w, http.StatusBadRequest, "Invalid input")
		return
	}
	pattern := body.OrganizePattern
	if pattern == "" {
		pattern = h.defaultOrganizePattern(r)
	}
	isDefault := body.IsDefault != nil && *body.IsDefault
	_, err := Create(r.Context(), h.db, CreateInput{
		Name: body.Name, Path: body.Path, OrganizePattern: pattern, IsDefault: isDefault,
	})
	if err != nil {
		if IsUniqueViolation(err) {
			httpserver.Error(w, http.StatusConflict, "Library path already exists")
			return
		}
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	httpserver.JSON(w, http.StatusCreated, map[string]any{"ok": true})
}

func (h *AdminHandler) update(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if existing, _ := GetByID(r.Context(), h.db, id); existing == nil {
		httpserver.Error(w, http.StatusNotFound, "Library not found")
		return
	}
	var body struct {
		Name            *string `json:"name"`
		Path            *string `json:"path"`
		OrganizePattern *string `json:"organizePattern"`
		IsDefault       *bool   `json:"isDefault"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		httpserver.Error(w, http.StatusBadRequest, "Invalid input")
		return
	}
	if body.Name != nil && *body.Name == "" {
		httpserver.Error(w, http.StatusBadRequest, "Invalid input")
		return
	}
	if body.Path != nil && *body.Path == "" {
		httpserver.Error(w, http.StatusBadRequest, "Invalid input")
		return
	}
	if body.OrganizePattern != nil && *body.OrganizePattern == "" {
		httpserver.Error(w, http.StatusBadRequest, "Invalid input")
		return
	}
	_, err := Update(r.Context(), h.db, id, UpdateInput{
		Name: body.Name, Path: body.Path, OrganizePattern: body.OrganizePattern, IsDefault: body.IsDefault,
	})
	if err != nil {
		if errors.Is(err, ErrUserLibraryPathManaged) || errors.Is(err, ErrUserLibraryDefault) {
			httpserver.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		if IsUniqueViolation(err) {
			httpserver.Error(w, http.StatusConflict, "Library path already exists")
			return
		}
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *AdminHandler) delete(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	deleted, err := Delete(r.Context(), h.db, id)
	if err != nil {
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	if !deleted {
		httpserver.Error(w, http.StatusNotFound, "Library not found")
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

// libraryUsers is GET /api/admin/libraries/{id}/users (old shape: a bare
// string array).
func (h *AdminHandler) libraryUsers(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if existing, _ := GetByID(r.Context(), h.db, id); existing == nil {
		httpserver.Error(w, http.StatusNotFound, "Library not found")
		return
	}
	users, err := AssignedUserIDs(r.Context(), h.db, id)
	if err != nil {
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"users": users})
}

func (h *AdminHandler) assignUsers(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if existing, _ := GetByID(r.Context(), h.db, id); existing == nil {
		httpserver.Error(w, http.StatusNotFound, "Library not found")
		return
	}
	var body struct {
		UserIDs []string `json:"userIds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.UserIDs == nil {
		httpserver.Error(w, http.StatusBadRequest, "Invalid input")
		return
	}
	if err := AssignUsers(r.Context(), h.db, id, body.UserIDs); err != nil {
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *AdminHandler) removeUser(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if existing, _ := GetByID(r.Context(), h.db, id); existing == nil {
		httpserver.Error(w, http.StatusNotFound, "Library not found")
		return
	}
	if err := RemoveUser(r.Context(), h.db, id, chi.URLParam(r, "userId")); err != nil {
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

// userLibraries is GET /api/admin/users/{id}/libraries (old shape: a bare
// string array).
func (h *AdminHandler) userLibraries(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !h.userExists(r, id) {
		httpserver.Error(w, http.StatusNotFound, "User not found")
		return
	}
	libraryIDs, err := UserLibraryIDs(r.Context(), h.db, id)
	if err != nil {
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"libraries": libraryIDs})
}

func (h *AdminHandler) assignLibraries(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !h.userExists(r, id) {
		httpserver.Error(w, http.StatusNotFound, "User not found")
		return
	}
	var body struct {
		LibraryIDs []string `json:"libraryIds"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.LibraryIDs == nil {
		httpserver.Error(w, http.StatusBadRequest, "Invalid input")
		return
	}
	if err := AssignToUser(r.Context(), h.db, id, body.LibraryIDs); err != nil {
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *AdminHandler) removeLibrary(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !h.userExists(r, id) {
		httpserver.Error(w, http.StatusNotFound, "User not found")
		return
	}
	if err := RemoveFromUser(r.Context(), h.db, id, chi.URLParam(r, "libraryId")); err != nil {
		httpserver.Error(w, http.StatusInternalServerError, "Internal Server Error")
		return
	}
	httpserver.JSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (h *AdminHandler) userExists(r *http.Request, id string) bool {
	var one int
	err := h.db.QueryRowContext(r.Context(), `SELECT 1 FROM users WHERE id = ?`, id).Scan(&one)
	return err == nil
}

// defaultOrganizePattern resolves the fallback for a create without a
// pattern: the global settings key, else the retired server constant (old
// getDefaultOrganizePattern).
func (h *AdminHandler) defaultOrganizePattern(r *http.Request) string {
	var value string
	_ = h.db.QueryRowContext(r.Context(),
		`SELECT value FROM settings WHERE key = 'organize_pattern'`).Scan(&value)
	if value == "" {
		return DefaultOrganizePattern
	}
	return value
}
