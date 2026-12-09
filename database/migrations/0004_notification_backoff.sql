-- Slice 5: Support durable exponential backoff retries (`FR-090`) on queued notifications.

ALTER TABLE notification_records
    ADD COLUMN IF NOT EXISTS next_attempt_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_notifications_due_queue
    ON notification_records (delivery_status, next_attempt_at_utc)
    WHERE delivery_status = 'QUEUED';
