/*
  # Fix SMS notification triggers
  
  1. Changes
    - Replace pg_net direct usage with supabase_functions.http_request
    - Add simplified trigger implementation that uses hardcoded values
    - Fix manager and maintenance worker notification triggers
    
  2. Security
    - Maintain existing security settings with SECURITY DEFINER
    - Ensure proper search_path settings for security
*/

-- Drop existing notification triggers
DROP TRIGGER IF EXISTS work_order_manager_notification ON work_orders;
DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;
DROP TRIGGER IF EXISTS new_work_order_sms ON work_orders;

-- Create new triggers that use supabase_functions.http_request directly

-- Manager notification trigger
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
  LOOP
    RAISE LOG 'Manager notification SMS function executed for phone: %', manager_phone;

    -- Use supabase_functions.http_request which works with the test button
    PERFORM supabase_functions.http_request(
      'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms', 
      'POST',
      '{"Content-type":"application/json"}'::jsonb,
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

-- Create maintenance worker assignment notification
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
    IF user_phone IS NOT NULL THEN
      RAISE LOG 'Sending fixed SMS to maintenance worker: %', user_phone;
      
      -- Use supabase_functions.http_request which works with the test button
      PERFORM supabase_functions.http_request(
        'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms', 
        'POST',
        '{"Content-type":"application/json"}'::jsonb,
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

-- Create the triggers
CREATE TRIGGER work_order_manager_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_managers_new_work_order();

CREATE TRIGGER work_order_assignment_notification
  AFTER UPDATE ON work_orders
  FOR EACH ROW
  WHEN ((old.assigned_to IS DISTINCT FROM new.assigned_to))
  EXECUTE FUNCTION notify_maintenance_assignment();