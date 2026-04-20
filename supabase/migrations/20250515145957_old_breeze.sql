/*
  # Add toolsAccountedFor column to work_orders table

  1. Changes
    - Add toolsAccountedFor column to work_orders table to track whether tools and materials were accounted for
    - Boolean field with default false
    
  2. Data migration
    - For existing completed work orders, set to true if work_completed is not null
*/

DO $$ 
BEGIN
  -- Add toolsAccountedFor column if it doesn't exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'work_orders' AND column_name = 'tools_accounted_for'
  ) THEN
    ALTER TABLE work_orders ADD COLUMN tools_accounted_for boolean DEFAULT false;
    
    -- Set existing completed work orders to have tools_accounted_for = true
    UPDATE work_orders
    SET tools_accounted_for = true
    WHERE status = 'completed' AND work_completed IS NOT NULL;
  END IF;
END $$;