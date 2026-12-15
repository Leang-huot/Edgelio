-- Allow entry_price and exit_price to be omitted (nullable) on open and closed trades.
-- Closed trades still require exit_time and pnl.
-- Rollback: prisma/rollbacks/20261215120000_optional_trade_prices.down.sql

ALTER TABLE "trades" ALTER COLUMN "entry_price" DROP NOT NULL;

ALTER TABLE "trades" DROP CONSTRAINT "trades_entry_price_positive_chk";
ALTER TABLE "trades" ADD CONSTRAINT "trades_entry_price_positive_chk"
  CHECK ("entry_price" IS NULL OR "entry_price" > 0);

ALTER TABLE "trades" DROP CONSTRAINT "trades_closed_requires_exit_chk";
ALTER TABLE "trades" ADD CONSTRAINT "trades_closed_requires_exit_chk"
  CHECK (
    "outcome" = 'OPEN'
    OR ("exit_time" IS NOT NULL AND "pnl" IS NOT NULL)
  );
