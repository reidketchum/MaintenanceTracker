/*
  # Add completed_at column to work_orders table

  1. Changes
    - Add `completed_at` column to `work_orders` table
      - Type: timestamptz (timestamp with timezone)
      - Nullable: true (not all work orders are completed)
      - Default: null
*/

DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'work_orders' AND column_name = 'completed_at'
  ) THEN
    ALTER TABLE work_orders ADD COLUMN completed_at timestamptz;
  END IF;
END $$;