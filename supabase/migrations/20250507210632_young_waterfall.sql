/*
  # Fix work order assignment status

  1. Changes
    - Add trigger to automatically set status to 'assigned' when assigned_to is set
    - Add trigger to set status to 'open' when assigned_to is cleared
  
  2. Security
    - Triggers run with security definer to ensure they work regardless of RLS
*/

-- Create function to handle work order assignment status
CREATE OR REPLACE FUNCTION handle_work_order_assignment()
RETURNS TRIGGER AS $$
BEGIN
  -- If assigned_to is being set (not null), set status to 'assigned'
  IF NEW.assigned_to IS NOT NULL AND OLD.assigned_to IS NULL THEN
    NEW.status := 'assigned';
  -- If assigned_to is being cleared (set to null), set status to 'open'
  ELSIF NEW.assigned_to IS NULL AND OLD.assigned_to IS NOT NULL THEN
    NEW.status := 'open';
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger to automatically update status on assignment
DROP TRIGGER IF EXISTS work_order_assignment_trigger ON work_orders;
CREATE TRIGGER work_order_assignment_trigger
  BEFORE UPDATE ON work_orders
  FOR EACH ROW
  WHEN (OLD.assigned_to IS DISTINCT FROM NEW.assigned_to)
  EXECUTE FUNCTION handle_work_order_assignment();