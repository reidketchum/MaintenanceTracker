/*
  # Add is_pm_task column to planned_maintenance table

  1. Changes
    - Add `is_pm_task` boolean column to `planned_maintenance` table with default value of true
      - This column indicates that the maintenance task is a preventive maintenance task
      - Default is set to true since this table is specifically for planned/preventive maintenance

  2. Notes
    - Using IF NOT EXISTS to prevent errors if column already exists
    - Setting default to true since all planned maintenance tasks are PM tasks
*/

DO $$ 
BEGIN 
  IF NOT EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_name = 'planned_maintenance' 
    AND column_name = 'is_pm_task'
  ) THEN 
    ALTER TABLE planned_maintenance 
    ADD COLUMN is_pm_task BOOLEAN DEFAULT true;
  END IF;
END $$;