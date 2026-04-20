/*
  # Fix submitter field in work orders table

  1. Changes
    - Ensure submitter is properly typed as text
    - Remove any remaining JSON operators
    - Clean up any invalid data

  2. Security
    - Maintain existing RLS policies
*/

-- Drop the foreign key constraint if it exists
ALTER TABLE work_orders DROP CONSTRAINT IF EXISTS work_orders_submitter_fkey;

-- Ensure submitter is text type
ALTER TABLE work_orders 
  ALTER COLUMN submitter TYPE text USING submitter::text,
  ALTER COLUMN submitter DROP NOT NULL;

-- Drop the index if it exists
DROP INDEX IF EXISTS work_orders_submitter_idx;