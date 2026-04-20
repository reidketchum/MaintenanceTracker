-- Add tools_accounted_for column if it doesn't exist (making sure we use the right name for Supabase)
DO $$ 
BEGIN
  -- Check if the column exists already
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'work_orders' AND column_name = 'tools_accounted_for'
  ) THEN
    -- Add the column with default value of false
    ALTER TABLE work_orders ADD COLUMN tools_accounted_for boolean DEFAULT false;
    
    -- Set existing completed work orders to have tools_accounted_for = true
    UPDATE work_orders
    SET tools_accounted_for = true
    WHERE status = 'completed' AND work_completed IS NOT NULL;
  END IF;
END $$;

-- Drop existing notification triggers to ensure clean setup
DROP TRIGGER IF EXISTS "New work order sms" ON work_orders;
DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;

-- Create function for notifying managers of new work orders - ONLY MANAGERS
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
    RAISE LOG 'Manager notification SMS function executed for phone: %', manager_phone;
    
    -- Use supabase_functions.http_request which works with the test button
    PERFORM supabase_functions.http_request(
      'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms', 
      'POST',
      '{"Content-type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg"}'::jsonb,
      jsonb_build_object(
        'to', manager_phone,
        'message', 'A new work order has been created.'
      ),
      5000
    );
  END LOOP;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Exception in manager notification trigger: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create function for notifying maintenance staff of assignments - ONLY ASSIGNED USER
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
      
      -- Use supabase_functions.http_request with standard message
      PERFORM supabase_functions.http_request(
        'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms', 
        'POST',
        '{"Content-type":"application/json","Authorization":"Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg"}'::jsonb,
        jsonb_build_object(
          'to', user_phone,
          'message', 'A new work order has been assigned to you.'
        ),
        5000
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

-- Create the trigger for new work orders (sends to managers)
CREATE TRIGGER "New work order sms"
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_managers_new_work_order();

-- Create the trigger for work order assignments (sends to maintenance staff)
CREATE TRIGGER work_order_assignment_notification
  AFTER UPDATE ON work_orders
  FOR EACH ROW
  WHEN ((old.assigned_to IS DISTINCT FROM new.assigned_to))
  EXECUTE FUNCTION notify_maintenance_assignment();