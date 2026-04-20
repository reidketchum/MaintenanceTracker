/*
  # Add tools_accounted_for column to work_orders table

  1. New Columns
    - `tools_accounted_for` (boolean, default false)
      - Indicates whether all tools are accounted for after completing work
      - Used for work order completion verification
  
  2. Notes
    - Default value ensures backward compatibility with existing work orders
    - No RLS changes needed, existing policies apply to the new column
*/

-- Add tools_accounted_for column to work_orders table
ALTER TABLE work_orders
ADD COLUMN IF NOT EXISTS tools_accounted_for boolean DEFAULT false;