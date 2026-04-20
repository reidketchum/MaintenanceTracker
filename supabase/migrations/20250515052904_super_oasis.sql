/*
  # Fix SMS notification triggers
  
  1. Changes
    - Drop and recreate triggers to avoid conflicts
    - Use http_request for direct edge function calls
    - Fix conditional trigger execution
*/

-- Drop ALL existing triggers first (to avoid dependency and existing trigger errors)
DROP TRIGGER IF EXISTS "New work order sms" ON work_orders;
DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;
DROP TRIGGER IF EXISTS work_order_assignment_trigger ON work_orders;
DROP TRIGGER IF EXISTS work_order_review_notification ON work_orders;

-- Create new manager notification trigger that directly calls the edge function
CREATE TRIGGER "New work order sms"
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION supabase_functions.http_request(
    'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms', 
    'POST',
    '{"Content-type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg"}',
    '{}',
    '5000'
  );

-- Recreate the assignment status function
CREATE OR REPLACE FUNCTION handle_work_order_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
$$;

-- Create the trigger to update status on assignment
CREATE TRIGGER work_order_assignment_trigger
  BEFORE UPDATE ON work_orders
  FOR EACH ROW
  WHEN (OLD.assigned_to IS DISTINCT FROM NEW.assigned_to)
  EXECUTE FUNCTION handle_work_order_assignment();

-- Create the trigger that sends SMS notifications on assignment
CREATE TRIGGER work_order_assignment_notification
  AFTER UPDATE ON work_orders
  FOR EACH ROW
  WHEN (OLD.assigned_to IS DISTINCT FROM NEW.assigned_to)
  EXECUTE FUNCTION supabase_functions.http_request(
    'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms',
    'POST',
    '{"Content-type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg"}',
    '{}',
    '5000'
  );

-- Create the review notification trigger if it doesn't exist already
-- Note: We need to ensure the notify_managers_work_order_review function exists
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'notify_managers_work_order_review') THEN
    CREATE TRIGGER work_order_review_notification
      AFTER UPDATE ON work_orders
      FOR EACH ROW
      EXECUTE FUNCTION notify_managers_work_order_review();
  END IF;
END
$$;