/*
  # Update work orders submitter to text
  
  1. Changes
    - Change submitter column to text type to allow any name
    - Remove foreign key constraint to users table
    - Drop related index since it's no longer needed
  
  2. Notes
    - This allows non-maintenance staff to submit work orders
    - Submitter can now be any text value
*/

-- Drop the foreign key constraint and index
ALTER TABLE work_orders DROP CONSTRAINT IF EXISTS work_orders_submitter_fkey;
DROP INDEX IF EXISTS work_orders_submitter_idx;

-- Change submitter column to text
ALTER TABLE work_orders ALTER COLUMN submitter TYPE text;