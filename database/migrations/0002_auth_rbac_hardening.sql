-- ============================================================================
-- Migration 0002: Auth, Refresh-Family & Verification Hardening (Slice 1)
-- ============================================================================

ALTER TABLE refresh_tokens
    ADD COLUMN IF NOT EXISTS token_family_id UUID NOT NULL DEFAULT gen_random_uuid();

ALTER TABLE verification_tokens
    ADD COLUMN IF NOT EXISTS attempt_count SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE verification_tokens
    DROP CONSTRAINT IF EXISTS chk_verif_attempt_count;

ALTER TABLE verification_tokens
    ADD CONSTRAINT chk_verif_attempt_count CHECK (attempt_count >= 0);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_active_user
    ON refresh_tokens (user_id)
    WHERE revoked_at_utc IS NULL;

CREATE INDEX IF NOT EXISTS idx_verification_tokens_user_purpose
    ON verification_tokens (user_id, purpose)
    WHERE used_at_utc IS NULL;
