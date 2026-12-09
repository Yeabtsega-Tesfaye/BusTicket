-- ============================================================================
-- Migration 0005: Align refund_transactions.chk_refund_tier with dynamic
-- platform_policy_configs.partial_refund_percent (Slice 7)
-- ============================================================================

ALTER TABLE refund_transactions
    DROP CONSTRAINT IF EXISTS chk_refund_tier;

ALTER TABLE refund_transactions
    ADD CONSTRAINT chk_refund_tier CHECK (refund_percent BETWEEN 1 AND 100);
