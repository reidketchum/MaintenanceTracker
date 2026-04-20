/*
  # Fix SMS notifications with hardcoded messages

  1. Changes
    - Replace functions that use pg_net with ones that use supabase_functions.http_request
    - Create separate functions for manager and maintenance worker notifications
    - Add hardcoded messages to simplify the notification process
    - Update notification triggers to use the new functions

  2. Implementation Details
    - Uses the same format as the working test button
    - Removes dependencies on pg_net extension
    - Includes comprehensive error logging
*/

-- Drop existing notification triggers
DROP TRIGGER IF EXISTS work_order_manager_notification ON work_orders;
DROP TRIGGER IF EXISTS new_work_order_sms ON work_orders;
DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;

-- Drop existing notification functions
DROP FUNCTION IF EXISTS notify_managers_new_work_order();
DROP FUNCTION IF EXISTS notify_new_work_order_sms();
DROP FUNCTION IF EXISTS notify_maintenance_assignment();

-- Create manager notification function with hardcoded message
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
    BEGIN
      -- Use supabase_functions.http_request which is working with the test button
      PERFORM supabase_functions.http_request(
        'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms', 
        'POST',
        '{"Content-type":"application/json"}',
        jsonb_build_object(
          'to', manager_phone,
          'message', 'A new work order has been created.'
        ),
        '5000'
      );
      
      RAISE LOG 'Manager notification SMS function executed for phone: %', manager_phone;
    EXCEPTION 
      WHEN OTHERS THEN
        RAISE LOG 'Exception in manager notification SMS: %', SQLERRM;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

-- Create maintenance worker assignment notification with hardcoded message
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
      BEGIN
        -- Use supabase_functions.http_request which is working with the test button
        PERFORM supabase_functions.http_request(
          'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms', 
          'POST',
          '{"Content-type":"application/json"}',
          jsonb_build_object(
            'to', user_phone,
            'message', 'A new work order has been assigned to you.'
          ),
          '5000'
        );
        
        RAISE LOG 'Maintenance assignment SMS function executed for phone: %', user_phone;
      EXCEPTION 
        WHEN OTHERS THEN
          RAISE LOG 'Exception in maintenance assignment SMS: %', SQLERRM;
      END;
    ELSE
      RAISE LOG 'No phone number found for user ID: %, skipping SMS', NEW.assigned_to;
    END IF;
  ELSE
    RAISE LOG 'No assignment change or new assigned_to is NULL, skipping';
  END IF;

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