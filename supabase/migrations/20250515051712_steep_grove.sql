-- Drop existing triggers first (to remove dependencies on the functions)
DROP TRIGGER IF EXISTS "New work order sms" ON work_orders;
DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;

-- Now we can safely drop the functions
DROP FUNCTION IF EXISTS notify_managers_new_work_order();
DROP FUNCTION IF EXISTS notify_maintenance_assignment();

-- Create improved function to notify managers of new work orders
CREATE OR REPLACE FUNCTION notify_managers_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_phone text;
  line_name text;
  function_url text;
BEGIN
  RAISE NOTICE 'notify_managers_new_work_order trigger fired for work order ID: %', NEW.id;

  -- Get the production line name
  SELECT name INTO line_name
  FROM production_lines
  WHERE id = NEW.line_id;

  -- Construct the edge function URL
  function_url := rtrim(current_setting('supabase.functions_url', true), '/') || '/send-sms';

  -- Send SMS to each manager with a phone number
  FOR manager_phone IN
    SELECT phone_number
    FROM users
    WHERE role = 'manager'
    AND phone_number IS NOT NULL
    AND phone_number != ''
  LOOP
    RAISE NOTICE 'Sending SMS to manager at phone: %', manager_phone;
    
    -- Make direct HTTP request to edge function
    PERFORM
      net.http_post(
        url := function_url,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || current_setting('supabase.anon_key', true)
        ),
        body := jsonb_build_object(
          'to', manager_phone,
          'message', format(
            'New work order created for %s: %s (Priority: %s)',
            line_name,
            NEW.description,
            NEW.priority
          )
        )
      );
  END LOOP;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Error in notify_managers_new_work_order: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create improved function to notify maintenance staff of assignments
CREATE OR REPLACE FUNCTION notify_maintenance_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_phone text;
  line_name text;
  function_url text;
BEGIN
  RAISE NOTICE 'notify_maintenance_assignment trigger fired for work order ID: %', NEW.id;

  -- Only proceed if assigned_to changed and is not null
  IF NEW.assigned_to IS NOT NULL AND 
     (OLD.assigned_to IS NULL OR OLD.assigned_to != NEW.assigned_to) THEN
    
    -- Get the assigned user's phone number
    SELECT phone_number INTO user_phone
    FROM users
    WHERE id = NEW.assigned_to;

    -- Get the production line name
    SELECT name INTO line_name
    FROM production_lines
    WHERE id = NEW.line_id;

    -- Construct the edge function URL
    function_url := rtrim(current_setting('supabase.functions_url', true), '/') || '/send-sms';

    -- Send SMS if phone number exists and is not empty
    IF user_phone IS NOT NULL AND user_phone != '' THEN
      RAISE NOTICE 'Sending SMS to maintenance staff at phone: %', user_phone;
      
      -- Make direct HTTP request to edge function
      PERFORM
        net.http_post(
          url := function_url,
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || current_setting('supabase.anon_key', true)
          ),
          body := jsonb_build_object(
            'to', user_phone,
            'message', format(
              'New work order assigned to you on %s: %s (Priority: %s)',
              line_name,
              NEW.description,
              NEW.priority
            )
          )
        );
    ELSE
      RAISE NOTICE 'No phone number found for user ID: %', NEW.assigned_to;
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Error in notify_maintenance_assignment: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create new triggers with descriptive names
CREATE TRIGGER "New work order sms"
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_managers_new_work_order();

CREATE TRIGGER work_order_assignment_notification
  AFTER UPDATE ON work_orders
  FOR EACH ROW
  WHEN (OLD.assigned_to IS DISTINCT FROM NEW.assigned_to)
  EXECUTE FUNCTION notify_maintenance_assignment();