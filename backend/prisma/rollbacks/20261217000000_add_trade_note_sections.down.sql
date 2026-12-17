-- Rollback for 20261217000000_add_trade_note_sections.

ALTER TABLE "trades"
  DROP COLUMN "after_trade_notes",
  DROP COLUMN "during_trade_notes",
  DROP COLUMN "before_trade_notes";
