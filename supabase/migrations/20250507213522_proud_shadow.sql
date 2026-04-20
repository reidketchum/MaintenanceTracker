/*
  # Update work orders table submitter field

  1. Changes
    - Modify work_orders table to store submitter name as text
    - Drop foreign key constraint for submitter
    - Add new column for work completed details

  2. Security
    - Maintain existing RLS policies
*/

-- Drop the foreign key constraint for submitter
ALTER TABLE work_orders DROP CONSTRAINT IF EXISTS work_orders_submitter_fkey;

-- Change submitter column to store text
ALTER TABLE work_orders 
  ALTER COLUMN submitter TYPE text USING submitter::text,
  ALTER COLUMN submitter DROP NOT NULL;

-- Add columns for work completion details
ALTER TABLE work_orders
  ADD COLUMN IF NOT EXISTS observations text,
  ADD COLUMN IF NOT EXISTS work_completed text;