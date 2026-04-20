-- Updated function to notify managers of new work orders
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
  RAISE NOTICE 'notify_managers_new_work_order trigger fired for work order ID: %', NEW.id;

  -- Get the production line name
  SELECT name INTO line_name
  FROM production_lines
  WHERE id = NEW.line_id;

  -- Send SMS to each manager with a phone number
  FOR manager_phone IN
    SELECT phone_number
    FROM users
    WHERE role = 'manager'
    AND phone_number IS NOT NULL
  LOOP
    PERFORM send_sms(
      manager_phone,
      format(
        'New work order created for %s: %s (Priority: %s)',
        line_name,
        NEW.description,
        NEW.priority
      )
    );
  END LOOP;

  RETURN NEW;
END;
$$;

-- Updated function to notify maintenance staff of assignments
CREATE OR REPLACE FUNCTION notify_maintenance_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_phone text;
  line_name text;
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

    -- Send SMS if phone number exists
    IF user_phone IS NOT NULL THEN
      PERFORM send_sms(
        user_phone,
        format(
          'New work order assigned to you on %s: %s (Priority: %s)',
          line_name,
          NEW.description,
          NEW.priority
        )
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
