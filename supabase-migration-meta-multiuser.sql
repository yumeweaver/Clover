-- ============================================================
-- Migration: fix meta table for multi-user support
-- The meta table currently has `key` as its sole PRIMARY KEY,
-- meaning only one user can store "mainCurrency", etc.
-- This migration changes it to a composite PK of (userId, key).
-- ============================================================

-- Step 1: Make userId NOT NULL (required to be part of a PK)
ALTER TABLE meta ALTER COLUMN "userId" SET NOT NULL;

-- Step 2: Drop the old single-column primary key
ALTER TABLE meta DROP CONSTRAINT meta_pkey;

-- Step 3: Add composite primary key (userId, key)
--         Each user can now have their own set of keys.
ALTER TABLE meta ADD PRIMARY KEY ("userId", key);

-- Step 4: Verify the result
SELECT
  tc.constraint_name,
  tc.constraint_type,
  kcu.column_name,
  kcu.ordinal_position
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu
  ON tc.constraint_name = kcu.constraint_name
  AND tc.table_schema = kcu.table_schema
WHERE tc.table_name = 'meta'
  AND tc.table_schema = 'public'
ORDER BY tc.constraint_type, kcu.ordinal_position;
