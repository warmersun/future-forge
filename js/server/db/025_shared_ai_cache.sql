-- Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon
-- SPDX-License-Identifier: GPL-3.0-or-later
-- The migration runner wraps this file in a transaction. Only the internal
-- portal role should have access; there are no public cache reads.
CREATE TABLE ai_cache_slots (
  slot_key text PRIMARY KEY CHECK (slot_key ~ '^[0-9a-f]{64}$'),
  family_key text NOT NULL CHECK (family_key ~ '^[0-9a-f]{64}$'),
  quest_scope text NOT NULL CHECK (quest_scope ~ '^[0-9a-f]{64}$'),
  operation text NOT NULL,
  recipe_version integer NOT NULL DEFAULT 1,
  kind text NOT NULL CHECK (kind IN ('text','image')),
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 6),
  page integer NOT NULL CHECK (page > 0 AND (position > 0 OR page = 1)),
  state text NOT NULL DEFAULT 'empty' CHECK (state IN ('empty','generating','cooldown','uncertain','ready')),
  current_version_id uuid,
  attempt_id uuid,
  lease_until timestamptz,
  retry_after timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_key, position, page),
  CHECK ((state = 'cooldown') = (retry_after IS NOT NULL)),
  CHECK ((state = 'generating') = (lease_until IS NOT NULL)),
  CHECK ((state IN ('generating','uncertain')) = (attempt_id IS NOT NULL)),
  CHECK ((state = 'ready') = (current_version_id IS NOT NULL))
);
CREATE INDEX ai_cache_lease ON ai_cache_slots (lease_until) WHERE state = 'generating';
CREATE INDEX ai_cache_retry ON ai_cache_slots (retry_after) WHERE retry_after IS NOT NULL;
CREATE INDEX ai_cache_scope ON ai_cache_slots (quest_scope, operation, recipe_version);

CREATE TABLE ai_cache_attempts (
  attempt_id uuid PRIMARY KEY,
  slot_key text NOT NULL REFERENCES ai_cache_slots,
  status text NOT NULL CHECK (status IN ('claimed','dispatched','expired','uncertain','failed','collision','published')),
  created_at timestamptz NOT NULL DEFAULT now(),
  deadline timestamptz NOT NULL,
  dispatched_at timestamptz,
  reservation_id text UNIQUE,
  settled_at timestamptz,
  settled_points bigint CHECK (settled_points >= 0),
  UNIQUE (slot_key, attempt_id),
  CHECK ((dispatched_at IS NULL) = (reservation_id IS NULL)),
  CHECK ((settled_at IS NULL) = (settled_points IS NULL))
);
ALTER TABLE ai_cache_slots ADD FOREIGN KEY (slot_key, attempt_id) REFERENCES ai_cache_attempts (slot_key, attempt_id);

-- Private identity bindings are never copied into a slot, version or result.
CREATE TABLE ai_cache_attempt_owners (
  attempt_id uuid PRIMARY KEY REFERENCES ai_cache_attempts,
  clerk_user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
  run_key text NOT NULL CHECK (run_key ~ '^[0-9a-f]{64}$'),
  actor text NOT NULL CHECK (actor ~ '^[0-9a-f]{64}$')
);
CREATE INDEX ai_cache_owner_user ON ai_cache_attempt_owners (clerk_user_id);

-- Both billing implementations update ai_quota_reservations. Capture only a
-- transition on the exact bound hold, in the same transaction as the debit.
-- Stale-hold cleanup (>= 2 hours) cannot provide pricing evidence. Do not FK
-- to the ephemeral reservations: deletion must not wipe the settled price.
CREATE FUNCTION ai_cache_record_settlement() RETURNS trigger LANGUAGE plpgsql
  SET search_path FROM CURRENT AS $$
BEGIN
  UPDATE ai_cache_attempts a SET settled_at = clock_timestamp(), settled_points = NEW.settled_points
    FROM ai_cache_attempt_owners o, ai_cache_slots s
    WHERE a.reservation_id = NEW.id AND a.attempt_id = o.attempt_id AND a.slot_key = s.slot_key
      AND o.clerk_user_id = NEW.clerk_user_id AND s.kind = NEW.kind
      AND a.settled_at IS NULL AND a.dispatched_at IS NOT NULL;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_cache_settlement AFTER UPDATE OF settled ON ai_quota_reservations
  FOR EACH ROW WHEN (NOT OLD.settled AND NEW.settled AND NEW.settlement_verified AND OLD.id = NEW.id
    AND OLD.clerk_user_id = NEW.clerk_user_id AND OLD.kind = NEW.kind
    AND OLD.period_start = NEW.period_start AND OLD.created_at = NEW.created_at
    AND OLD.held_points = NEW.held_points AND NEW.settled_points BETWEEN 0 AND OLD.held_points
    AND OLD.created_at > clock_timestamp() - interval '2 hours')
  EXECUTE FUNCTION ai_cache_record_settlement();

CREATE TABLE ai_cache_versions (
  version_id uuid PRIMARY KEY,
  slot_key text NOT NULL REFERENCES ai_cache_slots,
  attempt_id uuid UNIQUE NOT NULL,
  result_schema integer NOT NULL DEFAULT 1,
  result_json jsonb,
  object_key text UNIQUE,
  mime text,
  byte_count integer NOT NULL CHECK (byte_count > 0),
  content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
  publication_digest text NOT NULL CHECK (publication_digest ~ '^[0-9a-f]{64}$'),
  original_charge_points bigint NOT NULL CHECK (original_charge_points >= 0),
  pricing_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz,
  blocked_at timestamptz,
  UNIQUE (slot_key, version_id),
  FOREIGN KEY (slot_key, attempt_id) REFERENCES ai_cache_attempts (slot_key, attempt_id),
  CHECK ((result_json IS NOT NULL AND jsonb_typeof(result_json)='object' AND object_key IS NULL AND mime IS NULL AND byte_count <= 131072)
      OR (result_json IS NULL AND object_key IS NOT NULL AND mime IS NOT NULL AND mime IN ('image/png','image/jpeg','image/webp') AND byte_count <= 5242880))
);
ALTER TABLE ai_cache_slots ADD FOREIGN KEY (slot_key, current_version_id) REFERENCES ai_cache_versions (slot_key, version_id);

-- A receipt always buys the same content at the same original price, even
-- after a tariff change. Retirement and safety blocking are separate flags.
CREATE FUNCTION ai_cache_immutable_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'immutable cache version';
END $$;
CREATE TRIGGER ai_cache_version_guard BEFORE UPDATE OF version_id, slot_key, attempt_id,
  result_schema, result_json, object_key, mime, byte_count, content_digest, publication_digest,
  original_charge_points, pricing_version, created_at ON ai_cache_versions
  FOR EACH ROW EXECUTE FUNCTION ai_cache_immutable_version();

CREATE TABLE ai_cache_items (
  item_ref uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES ai_cache_versions,
  ordinal smallint NOT NULL CHECK (ordinal >= 0),
  item_digest text NOT NULL CHECK (item_digest ~ '^[0-9a-f]{64}$'),
  title text,
  UNIQUE (version_id, ordinal)
);
CREATE TABLE ai_cache_dependencies (
  child_version_id uuid NOT NULL REFERENCES ai_cache_versions,
  parent_version_id uuid NOT NULL REFERENCES ai_cache_versions,
  CHECK (child_version_id <> parent_version_id),
  PRIMARY KEY (child_version_id, parent_version_id)
);
CREATE INDEX ai_cache_parent ON ai_cache_dependencies (parent_version_id);
CREATE TABLE ai_cache_exclusions (
  family_key text NOT NULL CHECK (family_key ~ '^[0-9a-f]{64}$'),
  normalized_item_digest text NOT NULL CHECK (normalized_item_digest ~ '^[0-9a-f]{64}$'),
  version_id uuid NOT NULL REFERENCES ai_cache_versions,
  PRIMARY KEY (family_key, normalized_item_digest)
);

CREATE TABLE ai_cache_receipts (
  clerk_user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
  run_key text NOT NULL CHECK (run_key ~ '^[0-9a-f]{64}$'),
  actor text NOT NULL CHECK (actor ~ '^[0-9a-f]{64}$'),
  slot_key text NOT NULL,
  version_id uuid NOT NULL,
  charge_type text NOT NULL CHECK (charge_type IN ('generation','reuse')),
  charged_half_points bigint NOT NULL CHECK (charged_half_points >= 0),
  attempt_id uuid UNIQUE REFERENCES ai_cache_attempts,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clerk_user_id, run_key, actor, slot_key),
  FOREIGN KEY (slot_key, version_id) REFERENCES ai_cache_versions (slot_key, version_id),
  CHECK ((charge_type = 'generation') = (attempt_id IS NOT NULL))
);
CREATE INDEX ai_cache_receipt_history ON ai_cache_receipts (clerk_user_id, created_at DESC);
CREATE INDEX ai_cache_receipt_version ON ai_cache_receipts (version_id, created_at DESC);
REVOKE ALL ON ai_cache_slots, ai_cache_attempts, ai_cache_attempt_owners, ai_cache_versions,
  ai_cache_items, ai_cache_exclusions, ai_cache_dependencies, ai_cache_receipts FROM PUBLIC;
