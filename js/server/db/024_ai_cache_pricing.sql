-- Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
-- SPDX-License-Identifier: GPL-3.0-or-later

-- Provider prices, holds and budgets stay in whole points. Only reuse can
-- leave an odd half-point debit. Top-ups intentionally carry this bit forward.
ALTER TABLE ai_usage_period
  ADD COLUMN IF NOT EXISTS spent_half SMALLINT NOT NULL DEFAULT 0 CHECK (spent_half IN (0, 1));

-- A release, pre-migration settlement or expired hold isn't proof of a price.
-- Set only in the same transaction that records a measured provider debit.
ALTER TABLE ai_quota_reservations
  ADD COLUMN IF NOT EXISTS settlement_verified BOOLEAN NOT NULL DEFAULT false
    CHECK (NOT settlement_verified OR (settled AND settled_points IS NOT NULL
      AND settled_points >= 0 AND settled_points <= held_points));
