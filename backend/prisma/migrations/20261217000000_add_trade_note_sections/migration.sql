-- Add structured 3-stage trade comment sections: Before Trade, During Trade, After Trade.
-- Existing legacy `notes` values are copied into `before_trade_notes` (for OPEN trades)
-- or `after_trade_notes` (for closed trades) so existing journal entries appear immediately.
-- Rollback: prisma/rollbacks/20261217000000_add_trade_note_sections.down.sql

ALTER TABLE "trades"
  ADD COLUMN "before_trade_notes" TEXT,
  ADD COLUMN "during_trade_notes" TEXT,
  ADD COLUMN "after_trade_notes" TEXT;

UPDATE "trades"
SET "before_trade_notes" = CASE WHEN "outcome" = 'OPEN' THEN "notes" ELSE NULL END,
    "after_trade_notes" = CASE WHEN "outcome" <> 'OPEN' THEN "notes" ELSE NULL END
WHERE "notes" IS NOT NULL;
