/*
  # Fix email notifications
  
  1. Changes
    - Update trigger function to use correct URL construction
    - Add better error handling and logging
    - Fix payload construction
    - Ensure proper environment variable usage
*/

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Drop existing trigger and function
DROP TRIGGER IF EXISTS work_order_email_notification ON work_orders;
DROP FUNCTION IF EXISTS notify_new_work_order;

-- Create improved notification function
CREATE OR REPLACE FUNCTION notify_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  function_url text;
  auth_header text;
  payload jsonb;
  request_id bigint;
BEGIN
  -- Get the function URL using the correct setting
  function_url := rtrim(current_setting('app.settings.function_base_url', true), '/') || '/resend-email';
  
  -- Get auth header from the correct setting
  auth_header := 'Bearer ' || current_setting('app.settings.anon_key', true);

  -- Build the payload
  payload := jsonb_build_object(
    'record', jsonb_build_object(
      'id', NEW.id,
      'line_id', NEW.line_id,
      'description', NEW.description,
      'machine', NEW.machine,
      'submitter', NEW.submitter,
      'status', NEW.status::text,
      'priority', NEW.priority::text,
      'created_at', NEW.created_at
    )
  );

  -- Log attempt
  RAISE NOTICE 'Attempting to send email notification to: %', function_url;

  -- Make HTTP request to edge function
  SELECT http_request_id INTO request_id FROM pg_net.http_post(
    url := function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', auth_header
    )::jsonb,
    body := payload::text
  );

  -- Log success
  RAISE NOTICE 'Email notification request sent. Request ID: %', request_id;
  
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error but don't prevent work order creation
    RAISE WARNING 'Failed to send email notification: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create the trigger
CREATE TRIGGER work_order_email_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order();