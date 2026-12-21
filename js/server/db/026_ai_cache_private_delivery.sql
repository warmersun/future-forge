-- Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
-- SPDX-License-Identifier: GPL-3.0-or-later

-- A verified generation delivered only to its buyer is neither an unpaid
-- failure nor a published version. No answer or asset is stored here.
ALTER TABLE ai_cache_attempts DROP CONSTRAINT ai_cache_attempts_status_check,
  ADD CONSTRAINT ai_cache_attempts_status_check CHECK (
    status IN ('claimed','dispatched','expired','uncertain','failed','collision','published')
    OR (status = 'private' AND dispatched_at IS NOT NULL AND settled_at IS NOT NULL));

-- Competitive private sets still participate in the atomic exclusion check.
ALTER TABLE ai_cache_exclusions ALTER COLUMN version_id DROP NOT NULL,
  ADD COLUMN private_attempt_id uuid REFERENCES ai_cache_attempts,
  ADD CONSTRAINT ai_cache_exclusion_source CHECK (num_nonnulls(version_id, private_attempt_id) = 1);
