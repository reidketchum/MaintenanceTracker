/*
  # Add detailed debugging to SMS notification functions
  
  1. Changes
    - Add RAISE NOTICE statements to log data before SMS sending
    - Add logging for phone numbers and message details 
    - Improve error reporting in trigger functions
    
  2. Implementation
    - Updates notify_managers_new_work_order with detailed logging
    - Updates notify_maintenance_assignment with detailed logging
    - Preserves all existing functionality
*/

-- Update function to notify managers of new work orders with more detailed logging
CREATE OR REPLACE FUNCTION notify_managers_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_phone text;
  line_name text;
  message_text text;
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
    message_text := format(
      'New work order created for %s: %s (Priority: %s)',
      line_name,
      NEW.description,
      NEW.priority
    );
    
    RAISE LOG 'DEBUG: Preparing to send SMS to manager: %, Line: %, Desc: %, Priority: %', 
      manager_phone, line_name, NEW.description, NEW.priority;
    RAISE LOG 'DEBUG: Full message text: %', message_text;

    BEGIN
      PERFORM send_sms(
        manager_phone,
        message_text
      );
      RAISE LOG 'DEBUG: send_sms function called for manager: %', manager_phone;
    EXCEPTION 
      WHEN OTHERS THEN
        RAISE LOG 'DEBUG: Exception in send_sms call for manager %: %', manager_phone, SQLERRM;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

-- Update function to notify maintenance staff of assignments with more detailed logging
CREATE OR REPLACE FUNCTION notify_maintenance_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_phone text;
  line_name text;
  message_text text;
BEGIN
  RAISE LOG 'notify_maintenance_assignment trigger fired for work order ID: %', NEW.id;

  -- Only proceed if assigned_to changed and is not null
  IF NEW.assigned_to IS NOT NULL AND 
     (OLD.assigned_to IS NULL OR OLD.assigned_to != NEW.assigned_to) THEN
    
    RAISE LOG 'DEBUG: Assignment changed from % to %', OLD.assigned_to, NEW.assigned_to;
    
    -- Get the assigned user's phone number
    SELECT phone_number INTO user_phone
    FROM users
    WHERE id = NEW.assigned_to;
    
    RAISE LOG 'DEBUG: Found phone number: % for user ID: %', user_phone, NEW.assigned_to;

    -- Get the production line name
    SELECT name INTO line_name
    FROM production_lines
    WHERE id = NEW.line_id;
    
    RAISE LOG 'DEBUG: Found line name: % for line ID: %', line_name, NEW.line_id;

    -- Send SMS if phone number exists
    IF user_phone IS NOT NULL THEN
      message_text := format(
        'New work order assigned to you on %s: %s (Priority: %s)',
        line_name,
        NEW.description,
        NEW.priority
      );
      
      RAISE LOG 'DEBUG: Sending SMS to maintenance user: %, Line: %, Desc: %, Priority: %', 
        user_phone, line_name, NEW.description, NEW.priority;
      RAISE LOG 'DEBUG: Full message text: %', message_text;
      
      BEGIN
        PERFORM send_sms(
          user_phone,
          message_text
        );
        RAISE LOG 'DEBUG: send_sms function called for user: %', user_phone;
      EXCEPTION 
        WHEN OTHERS THEN
          RAISE LOG 'DEBUG: Exception in send_sms call for user %: %', user_phone, SQLERRM;
      END;
    ELSE
      RAISE LOG 'DEBUG: No phone number found for user ID: %, skipping SMS', NEW.assigned_to;
    END IF;
  ELSE
    RAISE LOG 'DEBUG: No assignment change or new assigned_to is NULL, skipping';
  END IF;

  RETURN NEW;
END;
$$;