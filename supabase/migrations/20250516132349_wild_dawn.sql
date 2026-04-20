-- Add 'pm' to work_order_priority enum
ALTER TYPE work_order_priority ADD VALUE IF NOT EXISTS 'pm' AFTER 'week';

-- Create planned_maintenance table
CREATE TABLE IF NOT EXISTS planned_maintenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz DEFAULT now(),
  line_id uuid REFERENCES production_lines(id) NOT NULL,
  description text NOT NULL,
  due_date timestamptz NOT NULL,
  repeat_interval_number integer,
  repeat_interval_unit text CHECK (repeat_interval_unit IN ('day', 'week', 'month')),
  work_order_id uuid REFERENCES work_orders(id),
  is_active boolean DEFAULT true,
  last_run timestamptz,
  next_run timestamptz
);

-- Enable RLS
ALTER TABLE planned_maintenance ENABLE ROW LEVEL SECURITY;

-- Create policies
CREATE POLICY "Managers can manage planned maintenance"
  ON planned_maintenance
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.role = 'manager'
    )
  );

-- Create indexes
CREATE INDEX planned_maintenance_due_date_idx ON planned_maintenance(due_date);
CREATE INDEX planned_maintenance_next_run_idx ON planned_maintenance(next_run);
CREATE INDEX planned_maintenance_line_id_idx ON planned_maintenance(line_id);

-- Create function to calculate next run date
CREATE OR REPLACE FUNCTION calculate_next_run()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.next_run := CASE
    WHEN NEW.repeat_interval_unit = 'day' THEN 
      NEW.due_date + (NEW.repeat_interval_number || ' days')::interval
    WHEN NEW.repeat_interval_unit = 'week' THEN 
      NEW.due_date + (NEW.repeat_interval_number * 7 || ' days')::interval
    WHEN NEW.repeat_interval_unit = 'month' THEN 
      NEW.due_date + (NEW.repeat_interval_number || ' months')::interval
    ELSE NULL
  END;
  RETURN NEW;
END;
$$;

-- Create trigger to update next_run
CREATE TRIGGER update_next_run
  BEFORE INSERT OR UPDATE OF due_date, repeat_interval_number, repeat_interval_unit
  ON planned_maintenance
  FOR EACH ROW
  EXECUTE FUNCTION calculate_next_run();

-- Create function to create work orders from planned maintenance
CREATE OR REPLACE FUNCTION create_work_orders_from_planned_maintenance()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pm_record RECORD;
BEGIN
  -- Find planned maintenance tasks that are due
  FOR pm_record IN
    SELECT *
    FROM planned_maintenance
    WHERE is_active = true
      AND work_order_id IS NULL
      AND due_date <= now()
  LOOP
    -- Create work order
    INSERT INTO work_orders (
      line_id,
      description,
      priority,
      status
    ) VALUES (
      pm_record.line_id,
      pm_record.description,
      'pm',
      'open'
    ) RETURNING id INTO pm_record.work_order_id;

    -- Update planned maintenance record
    UPDATE planned_maintenance
    SET 
      work_order_id = pm_record.work_order_id,
      last_run = now(),
      -- If repeating, update due date for next occurrence
      due_date = CASE
        WHEN repeat_interval_unit = 'day' THEN due_date + (repeat_interval_number || ' days')::interval
        WHEN repeat_interval_unit = 'week' THEN due_date + (repeat_interval_number * 7 || ' days')::interval
        WHEN repeat_interval_unit = 'month' THEN due_date + (repeat_interval_number || ' months')::interval
        ELSE due_date
      END
    WHERE id = pm_record.id;
  END LOOP;
END;
$$;