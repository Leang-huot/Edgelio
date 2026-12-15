-- Rollback for migration 20261215000000_init. DESTROYS ALL DATA in these tables.
-- Never run against production without a verified backup.
-- Preferred: `npm run db:rollback` (runs this in one transaction and un-records the migration).
-- Manual:    psql "$DATABASE_URL" -1 -v ON_ERROR_STOP=1 -f prisma/rollbacks/20261215000000_init.down.sql
--            then: DELETE FROM "_prisma_migrations" WHERE migration_name = '20261215000000_init';

DROP TABLE IF EXISTS "trade_images";
DROP TABLE IF EXISTS "trades";
DROP TABLE IF EXISTS "trading_accounts";
DROP TABLE IF EXISTS "users";
