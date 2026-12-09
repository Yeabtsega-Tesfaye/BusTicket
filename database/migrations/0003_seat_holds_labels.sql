-- Slice 4: Persist held seat labels directly on seat_holds so GET /holds/:holdId
-- accurately reports held labels after expiration or manual release frees inventory.

ALTER TABLE seat_holds
    ADD COLUMN IF NOT EXISTS seat_labels TEXT[] NOT NULL DEFAULT '{}';
