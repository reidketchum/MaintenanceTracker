/*
  # Rebuild HTTP request function and update triggers
  
  1. Changes
    - Drop and recreate supabase_functions.http_request with correct parameter types
    - Update trigger functions to use properly typed parameters
    - Fix SMS notification functions
  
  2. Security
    - Maintain existing RLS policies
    - Functions run with security definer privileges
*/

-- Create the supabase_functions schema if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_namespace WHERE nspname = 'supabase_functions'
  ) THEN
    CREATE SCHEMA supabase_functions;
  END IF;
END $$;

-- Enable pg_net extension if not already enabled
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_extension WHERE extname = 'pg_net'
  ) THEN
    CREATE EXTENSION pg_net;
  END IF;
END $$;

-- Drop the existing http_request function before recreating it
DROP FUNCTION IF EXISTS supabase_functions.http_request(text, text, jsonb, jsonb, integer);

-- Create the http_request function with proper parameter types
CREATE OR REPLACE FUNCTION supabase_functions.http_request(
  url text, 
  method text,
  headers jsonb,
  body jsonb,
  timeout_ms integer
)
RETURNS void 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  request_id bigint;
BEGIN
  -- Log the function call for debugging
  RAISE LOG 'HTTP request called - URL: %, Method: %, Timeout: %ms', url, method, timeout_ms;
  
  -- Make the HTTP request using pg_net
  SELECT http_request_id INTO request_id FROM pg_net.http_post(
    url := url,
    headers := headers,
    body := body::text,
    timeout_milliseconds := timeout_ms
  );
  
  RAISE LOG 'HTTP request sent with ID: %', request_id;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'HTTP request failed: %, URL: %', SQLERRM, url;
END;
$$;

-- Drop existing notification triggers
DROP TRIGGER IF EXISTS work_order_manager_notification ON work_orders;
DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;

-- Update manager notification function with properly typed parameters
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
    RAISE LOG 'Sending notification to manager: %', manager_phone;

    -- Use supabase_functions.http_request with properly typed parameters
    PERFORM supabase_functions.http_request(
      'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms'::text, 
      'POST'::text,
      '{"Content-type":"application/json"}'::jsonb,
      jsonb_build_object(
        'to', manager_phone,
        'message', format('New work order created for %s: %s', line_name, substring(NEW.description, 1, 50))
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

-- Update maintenance assignment notification with properly typed parameters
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
  RAISE LOG 'notify_maintenance_assignment trigger fired for work order ID: %', NEW.id;

  -- Only proceed if assigned_to changed and is not null
  IF NEW.assigned_to IS NOT NULL AND 
     (OLD.assigned_to IS NULL OR OLD.assigned_to != NEW.assigned_to) THEN
    
    RAISE LOG 'Assignment changed from % to %', OLD.assigned_to, NEW.assigned_to;
    
    -- Get the assigned user's phone number
    SELECT phone_number INTO user_phone
    FROM users
    WHERE id = NEW.assigned_to;
    
    -- Get the production line name
    SELECT name INTO line_name
    FROM production_lines
    WHERE id = NEW.line_id;
    
    RAISE LOG 'Found phone number: % for user ID: %', user_phone, NEW.assigned_to;

    -- Send SMS if phone number exists
    IF user_phone IS NOT NULL THEN
      RAISE LOG 'Sending SMS to maintenance worker: %', user_phone;
      
      -- Use supabase_functions.http_request with properly typed parameters
      PERFORM supabase_functions.http_request(
        'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms'::text, 
        'POST'::text,
        '{"Content-type":"application/json"}'::jsonb,
        jsonb_build_object(
          'to', user_phone,
          'message', format('New work order assigned to you on %s: %s', line_name, substring(NEW.description, 1, 50))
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

-- Recreate the triggers
CREATE TRIGGER work_order_manager_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_managers_new_work_order();

CREATE TRIGGER work_order_assignment_notification
  AFTER UPDATE ON work_orders
  FOR EACH ROW
  WHEN ((old.assigned_to IS DISTINCT FROM new.assigned_to))
  EXECUTE FUNCTION notify_maintenance_assignment();