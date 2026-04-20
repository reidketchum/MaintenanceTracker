-- Drop existing SMS notification triggers
DROP TRIGGER IF EXISTS "New work order sms" ON work_orders;
DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;
DROP TRIGGER IF EXISTS "manager_work_order_notification" ON work_orders;
-- Explicitly drop the existing trigger that's causing the error
DROP TRIGGER IF EXISTS work_order_assignment_trigger ON work_orders;

-- Create the http_request function in supabase_functions schema if it doesn't exist
CREATE OR REPLACE FUNCTION supabase_functions.http_request(
  url text,
  method text,
  headers jsonb,
  body jsonb,
  timeout_ms text
)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  -- This function is a stub that will be replaced by Supabase's internal implementation
  RAISE LOG 'HTTP request called: URL=%, Method=%', url, method;
END
$$;

-- Create a new trigger for sending SMS notifications to managers for new work orders
CREATE TRIGGER "New work order sms" 
AFTER INSERT ON public.work_orders 
FOR EACH ROW 
EXECUTE FUNCTION supabase_functions.http_request(
  'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms', 
  'POST', 
  '{"Content-type":"application/json"}', 
  '{}', 
  '5000'
);

-- Create a function to handle work order assignment status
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

-- Create the trigger to automatically update status on assignment
CREATE TRIGGER work_order_assignment_trigger
  BEFORE UPDATE ON work_orders
  FOR EACH ROW
  WHEN (OLD.assigned_to IS DISTINCT FROM NEW.assigned_to)
  EXECUTE FUNCTION handle_work_order_assignment();

-- Create function to notify maintenance staff of assignments
CREATE OR REPLACE FUNCTION notify_maintenance_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_phone text;
BEGIN
  RAISE LOG 'notify_maintenance_assignment trigger fired for work order ID: %', NEW.id;

  -- Only proceed if assigned_to changed and is not null
  IF NEW.assigned_to IS NOT NULL AND 
     (OLD.assigned_to IS NULL OR OLD.assigned_to != NEW.assigned_to) THEN
    
    RAISE LOG 'Assignment changed from % to %', OLD.assigned_to, NEW.assigned_to;
    
    -- Get the assigned user's phone number
    SELECT phone_number INTO user_phone
    FROM users
    WHERE id = NEW.assigned_to;
    
    RAISE LOG 'Found phone number: % for user ID: %', user_phone, NEW.assigned_to;

    -- Send SMS if phone number exists
    IF user_phone IS NOT NULL AND user_phone != '' THEN
      RAISE LOG 'Sending SMS to maintenance worker: %', user_phone;
      
      -- Use direct HTTP request to edge function
      PERFORM
        net.http_post(
          url := 'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg'
          ),
          body := jsonb_build_object(
            'to', user_phone,
            'message', 'A new work order has been assigned to you.'
          )
        );
    ELSE
      RAISE LOG 'No phone number found for user ID: %, skipping SMS', NEW.assigned_to;
    END IF;
  ELSE
    RAISE LOG 'No assignment change or new assigned_to is NULL, skipping';
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Exception in maintenance assignment trigger: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create the trigger for maintenance assignment notifications
CREATE TRIGGER work_order_assignment_notification
  AFTER UPDATE ON work_orders
  FOR EACH ROW
  WHEN ((old.assigned_to IS DISTINCT FROM new.assigned_to))
  EXECUTE FUNCTION notify_maintenance_assignment();

-- Create function to notify managers of new work orders
CREATE OR REPLACE FUNCTION notify_managers_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_phone text;
  line_name text;
BEGIN
  RAISE LOG 'notify_managers_new_work_order trigger fired for work order ID: %', NEW.id;

  -- Get the production line name
  SELECT name INTO line_name
  FROM production_lines
  WHERE id = NEW.line_id;
  
  RAISE LOG 'Line name found: %, for line_id: %', line_name, NEW.line_id;

  -- Send SMS to each manager with a phone number
  FOR manager_phone IN
    SELECT phone_number
    FROM users
    WHERE role = 'manager'
    AND phone_number IS NOT NULL
    AND phone_number != ''
  LOOP
    RAISE LOG 'Sending notification to manager: %', manager_phone;

    -- Use direct HTTP request to edge function
    PERFORM
      net.http_post(
        url := 'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg'
        ),
        body := jsonb_build_object(
          'to', manager_phone,
          'message', 'A new work order has been created.'
        )
      );
  END LOOP;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Exception in manager notification trigger: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create new trigger for manager notifications separately
CREATE TRIGGER "manager_work_order_notification"
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_managers_new_work_order();

-- Add tools_accounted_for column if it doesn't exist
DO $$ 
BEGIN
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