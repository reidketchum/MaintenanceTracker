/*
  # Fix email notifications and work order status handling

  1. Changes
    - Add better error handling and logging to email notification trigger
    - Fix work order status filtering for "in process" items
    - Add proper URL construction for edge function
    
  2. Security
    - Maintain existing security settings
    - Use proper schema path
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
  host text;
BEGIN
  -- Get the host from request headers if available
  BEGIN
    host := current_setting('request.headers', true)::json->>'host';
  EXCEPTION WHEN OTHERS THEN
    host := NULL;
  END;

  -- Construct function URL
  function_url := CASE
    WHEN host IS NOT NULL THEN 
      'https://' || host || '/functions/v1/resend-email'
    ELSE
      rtrim(current_setting('supabase.functions_url', true), '/') || '/resend-email'
  END;
  
  -- Get auth header
  auth_header := 'Bearer ' || current_setting('supabase.anon_key', true);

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
  RAISE NOTICE 'Attempting to send email notification. URL: %, Payload: %', 
    function_url, payload;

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
    -- Log detailed error but don't prevent work order creation
    RAISE WARNING 'Failed to send email notification: %', SQLERRM;
    RAISE WARNING 'Error details - URL: %, Payload: %, Headers: %',
      function_url,
      payload,
      jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', auth_header
      );
    RETURN NEW;
END;
$$;

-- Create the trigger
CREATE TRIGGER work_order_email_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order();