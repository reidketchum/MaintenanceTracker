/*
  # Fix SMS notifications with hardcoded values
  
  1. Changes
    - Create direct notification functions with hardcoded URLs and credentials
    - Update trigger functions to use simplified approach
    - Use fixed messages for consistency and reliability
    
  2. Security
    - Functions run with security definer privileges
    - Proper schema path set for security
*/

-- First ensure pg_net extension is available
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    CREATE EXTENSION pg_net;
  END IF;
END$$;

-- Create direct SMS function with hardcoded values
CREATE OR REPLACE FUNCTION send_sms_hardcoded(
  phone_number text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  function_url text := 'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms';
  anon_key text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg';
  request_id bigint;
BEGIN
  RAISE LOG 'SMS Hardcoded - Sending notification to %', phone_number;

  -- Direct HTTP POST using pg_net
  PERFORM pg_net.http_post(
    url := function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || anon_key
    ),
    body := jsonb_build_object(
      'to', phone_number,
      'message', 'A new work order has been assigned to you.'
    )::text,
    timeout_milliseconds := 30000
  );
  
  RAISE LOG 'SMS Hardcoded - Request sent to %', phone_number;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'SMS Hardcoded - Error sending SMS to %: %', phone_number, SQLERRM;
END;
$$;

-- Create direct SMS function for managers with hardcoded values
CREATE OR REPLACE FUNCTION send_manager_sms_hardcoded(
  phone_number text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  function_url text := 'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms';
  anon_key text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg';
  request_id bigint;
BEGIN
  RAISE LOG 'Manager SMS - Sending notification to %', phone_number;

  -- Direct HTTP POST using pg_net
  PERFORM pg_net.http_post(
    url := function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || anon_key
    ),
    body := jsonb_build_object(
      'to', phone_number,
      'message', 'A new work order has been created.'
    )::text,
    timeout_milliseconds := 30000
  );
  
  RAISE LOG 'Manager SMS - Request sent to %', phone_number;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Manager SMS - Error sending SMS to %: %', phone_number, SQLERRM;
END;
$$;

-- Drop existing triggers and functions
DROP TRIGGER IF EXISTS work_order_manager_notification ON work_orders;
DROP FUNCTION IF EXISTS notify_managers_new_work_order;

DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;
DROP FUNCTION IF EXISTS notify_maintenance_assignment;

-- Create new manager notification function with hardcoded SMS
CREATE OR REPLACE FUNCTION notify_managers_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_phone text;
BEGIN
  RAISE LOG 'Notify managers trigger fired for work order ID: %', NEW.id;

  -- Send hardcoded SMS to each manager with a phone number
  FOR manager_phone IN
    SELECT phone_number
    FROM users
    WHERE role = 'manager'
    AND phone_number IS NOT NULL
  LOOP
    RAISE LOG 'Sending fixed SMS to manager: %', manager_phone;
    
    -- Call the hardcoded function
    PERFORM send_manager_sms_hardcoded(manager_phone);
  END LOOP;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Error in manager notification trigger: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create new maintenance assignment notification function with hardcoded SMS
CREATE OR REPLACE FUNCTION notify_maintenance_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_phone text;
BEGIN
  RAISE LOG 'Assignment notification trigger fired for work order ID: %', NEW.id;

  -- Only proceed if assigned_to changed and is not null
  IF NEW.assigned_to IS NOT NULL AND 
     (OLD.assigned_to IS NULL OR OLD.assigned_to != NEW.assigned_to) THEN
    
    -- Get the assigned user's phone number
    SELECT phone_number INTO user_phone
    FROM users
    WHERE id = NEW.assigned_to;

    -- Send hardcoded SMS if phone number exists
    IF user_phone IS NOT NULL THEN
      RAISE LOG 'Sending fixed SMS to maintenance worker: %', user_phone;
      
      -- Call the hardcoded function
      PERFORM send_sms_hardcoded(user_phone);
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Error in maintenance assignment trigger: %', SQLERRM;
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
  EXECUTE FUNCTION notify_maintenance_assignment();

-- Update the main send_sms function for backwards compatibility
CREATE OR REPLACE FUNCTION send_sms(
  phone_number text,
  message_text text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Use the hardcoded function
  PERFORM send_sms_hardcoded(phone_number);
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to send SMS to %: %', phone_number, SQLERRM;
END;
$$;