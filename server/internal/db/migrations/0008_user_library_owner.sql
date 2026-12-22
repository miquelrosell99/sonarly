-- Per-user app-managed libraries live at <SONARLY_USER_LIBRARIES_PATH>/<user id>.
-- user_libraries remains the content ACL; owner_user_id tracks ownership and
-- auto-provisioning/auto-heal lifecycle. ON DELETE SET NULL detaches the
-- library on account deletion so its folder and catalog survive for an admin
-- to inspect or reassign, while access for other users is revoked via cascade.
ALTER TABLE libraries ADD COLUMN owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_libraries_owner_user
  ON libraries(owner_user_id) WHERE owner_user_id IS NOT NULL;
