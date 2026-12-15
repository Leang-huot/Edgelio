-- Rollback for migration 20261215100000_add_sessions. Destroys all sessions (users are signed out).
-- Preferred: `npm run db:rollback`.

DROP TABLE IF EXISTS "sessions";
