-- Add daily_journals table for No Trade Day tracking and Global Trading Consistency Streaks.
-- Rollback: prisma/rollbacks/20261217100000_add_daily_journals.down.sql

CREATE TABLE "daily_journals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "activity_date" DATE NOT NULL,
    "activity_type" VARCHAR(16) NOT NULL,
    "reason" VARCHAR(32),
    "reflection" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_journals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "daily_journals_user_id_activity_date_key" ON "daily_journals"("user_id", "activity_date");
CREATE INDEX "daily_journals_user_id_activity_date_idx" ON "daily_journals"("user_id", "activity_date" DESC);

ALTER TABLE "daily_journals"
  ADD CONSTRAINT "daily_journals_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "daily_journals"
  ADD CONSTRAINT "daily_journals_activity_type_chk"
  CHECK ("activity_type" IN ('NO_TRADE', 'TRADE'));

ALTER TABLE "daily_journals"
  ADD CONSTRAINT "daily_journals_reason_chk"
  CHECK (
    "reason" IS NULL
    OR "reason" IN (
      'NO_VALID_SETUP',
      'POOR_MARKET_CONDITIONS',
      'RISK_LIMIT_REACHED',
      'MARKET_CLOSED',
      'OTHER'
    )
  );

ALTER TABLE "daily_journals"
  ADD CONSTRAINT "daily_journals_type_reason_consistency_chk"
  CHECK (
    ("activity_type" = 'NO_TRADE' AND "reason" IS NOT NULL)
    OR ("activity_type" = 'TRADE' AND "reason" IS NULL)
  );
