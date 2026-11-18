-- Widen the live equipment slot enum to match the item editor.
--
-- The hosted project uses an `equipment_slot` enum on `items.slot`, but it was
-- created with only a subset of the slots the app exposes. Saving an equipment
-- item as a helmet, shield, or boots failed with:
--   22P02 invalid input value for enum equipment_slot: "helmet"
--
-- PostgreSQL 12+ allows ADD VALUE inside a transaction, but the new labels
-- cannot be used until that transaction commits. This migration only adds
-- labels, so it is safe with `supabase db push`.

ALTER TYPE equipment_slot ADD VALUE IF NOT EXISTS 'weapon';
ALTER TYPE equipment_slot ADD VALUE IF NOT EXISTS 'armor';
ALTER TYPE equipment_slot ADD VALUE IF NOT EXISTS 'helmet';
ALTER TYPE equipment_slot ADD VALUE IF NOT EXISTS 'shield';
ALTER TYPE equipment_slot ADD VALUE IF NOT EXISTS 'accessory';
ALTER TYPE equipment_slot ADD VALUE IF NOT EXISTS 'boots';
