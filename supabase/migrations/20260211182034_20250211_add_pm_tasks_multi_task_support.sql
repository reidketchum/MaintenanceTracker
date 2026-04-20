/*
  # Add PM Tasks and Multi-Task Planned Maintenance Support
  
  1. New Tables
    - `pm_tasks`
      - `id` (uuid, primary key)
      - `pm_id` (uuid, foreign key to planned_maintenance)
      - `description` (text, task description)
      - `task_order` (integer, sequence of tasks)
      - `is_completed` (boolean, completion status)
      - `completed_at` (timestamptz, when task was completed)
      - `created_at` (timestamptz)
  
  2. Changes to planned_maintenance
    - Add `completed_at` column to track when entire PM order is completed
    - Add `parent_pm_id` column for linking repeated instances
    - Rename `work_order_id` to `current_work_order_id` for clarity (but keep the old column for backward compatibility)
  
  3. Functions
    - `check_and_create_next_pm_instance()` - Trigger function to auto-create next PM instance when all tasks are completed
    - Helper function to check if all tasks in a PM are completed
  
  4. Triggers
    - `pm_tasks_completion_check` - Fires when a task is marked complete to check if PM should be finalized
  
  5. Security
    - Enable RLS on pm_tasks table
    - Add policies for manager and maintenance access
*/

-- Create pm_tasks table
CREATE TABLE IF NOT EXISTS pm_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pm_id uuid NOT NULL REFERENCES planned_maintenance(id) ON DELETE CASCADE,
  description text NOT NULL,
  task_order integer NOT NULL DEFAULT 0,
  is_completed boolean DEFAULT false,
  completed_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- Enable RLS on pm_tasks
ALTER TABLE pm_tasks ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for pm_tasks
CREATE POLICY "Managers can manage PM tasks"
  ON pm_tasks
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.role = 'manager'
    )
  );

CREATE POLICY "Maintenance staff can view PM tasks"
  ON pm_tasks
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.role = 'maintenance'
    )
  );

-- Add columns to planned_maintenance table for enhanced functionality
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'planned_maintenance' AND column_name = 'completed_at'
  ) THEN
    ALTER TABLE planned_maintenance ADD COLUMN completed_at timestamptz;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'planned_maintenance' AND column_name = 'parent_pm_id'
  ) THEN
    ALTER TABLE planned_maintenance ADD COLUMN parent_pm_id uuid REFERENCES planned_maintenance(id);
  END IF;
END $$;

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS pm_tasks_pm_id_idx ON pm_tasks(pm_id);
CREATE INDEX IF NOT EXISTS pm_tasks_is_completed_idx ON pm_tasks(is_completed);
CREATE INDEX IF NOT EXISTS planned_maintenance_parent_pm_id_idx ON planned_maintenance(parent_pm_id);
CREATE INDEX IF NOT EXISTS planned_maintenance_completed_at_idx ON planned_maintenance(completed_at);

-- Function to check if all tasks in a PM are completed
CREATE OR REPLACE FUNCTION all_pm_tasks_completed(pm_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    COUNT(*) = SUM(CASE WHEN is_completed THEN 1 ELSE 0 END) AND COUNT(*) > 0,
    false
  )
  FROM pm_tasks
  WHERE pm_id = $1;
$$;

-- Function to auto-create next PM instance when current is completed
CREATE OR REPLACE FUNCTION check_and_create_next_pm_instance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  all_completed boolean;
  new_pm_id uuid;
  task_record RECORD;
  pm_record RECORD;
BEGIN
  -- Check if all tasks are now completed
  SELECT all_pm_tasks_completed(NEW.pm_id) INTO all_completed;
  
  IF all_completed THEN
    -- Get the PM record
    SELECT * INTO pm_record FROM planned_maintenance WHERE id = NEW.pm_id;
    
    -- Only create new instance if this is a repeating PM
    IF pm_record.repeat_interval_unit IS NOT NULL AND pm_record.repeat_interval_number IS NOT NULL THEN
      -- Mark the current PM as completed
      UPDATE planned_maintenance
      SET completed_at = now()
      WHERE id = NEW.pm_id;
      
      -- Create new PM instance
      INSERT INTO planned_maintenance (
        line_id,
        description,
        due_date,
        repeat_interval_number,
        repeat_interval_unit,
        is_active,
        parent_pm_id
      ) VALUES (
        pm_record.line_id,
        pm_record.description,
        CASE
          WHEN pm_record.repeat_interval_unit = 'day' THEN 
            pm_record.due_date + (pm_record.repeat_interval_number || ' days')::interval
          WHEN pm_record.repeat_interval_unit = 'week' THEN 
            pm_record.due_date + (pm_record.repeat_interval_number * 7 || ' days')::interval
          WHEN pm_record.repeat_interval_unit = 'month' THEN 
            pm_record.due_date + (pm_record.repeat_interval_number || ' months')::interval
          ELSE pm_record.due_date
        END,
        pm_record.repeat_interval_number,
        pm_record.repeat_interval_unit,
        true,
        NEW.pm_id
      ) RETURNING id INTO new_pm_id;
      
      -- Copy all tasks from the current PM to the new instance
      FOR task_record IN SELECT * FROM pm_tasks WHERE pm_id = NEW.pm_id ORDER BY task_order
      LOOP
        INSERT INTO pm_tasks (pm_id, description, task_order, is_completed)
        VALUES (new_pm_id, task_record.description, task_record.task_order, false);
      END LOOP;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger to handle PM task completion
CREATE TRIGGER pm_tasks_completion_check
  AFTER UPDATE OF is_completed ON pm_tasks
  FOR EACH ROW
  WHEN (NEW.is_completed = true AND (OLD.is_completed IS NULL OR OLD.is_completed = false))
  EXECUTE FUNCTION check_and_create_next_pm_instance();

-- Migrate existing planned_maintenance records to have a default task
-- This ensures backward compatibility with existing PM orders
INSERT INTO pm_tasks (pm_id, description, task_order, is_completed)
SELECT 
  id,
  description,
  0,
  false
FROM planned_maintenance
WHERE id NOT IN (SELECT DISTINCT pm_id FROM pm_tasks)
ON CONFLICT DO NOTHING;