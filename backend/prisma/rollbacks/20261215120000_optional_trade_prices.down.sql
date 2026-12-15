-- Rollback for 20261215120000_optional_trade_prices.
-- Note: fails if any existing trades have NULL entry_price or closed trades have NULL exit_price.

ALTER TABLE "trades" DROP CONSTRAINT "trades_closed_requires_exit_chk";
ALTER TABLE "trades" ADD CONSTRAINT "trades_closed_requires_exit_chk"
  CHECK (
    "outcome" = 'OPEN'
    OR ("exit_price" IS NOT NULL AND "exit_time" IS NOT NULL AND "pnl" IS NOT NULL)
  );

ALTER TABLE "trades" DROP CONSTRAINT "trades_entry_price_positive_chk";
ALTER TABLE "trades" ADD CONSTRAINT "trades_entry_price_positive_chk"
  CHECK ("entry_price" > 0);

ALTER TABLE "trades" ALTER COLUMN "entry_price" SET NOT NULL;         