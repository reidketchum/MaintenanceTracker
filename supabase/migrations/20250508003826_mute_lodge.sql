/*
  # Fix email notifications for new work orders
  
  1. Changes
    - Update trigger function to use correct environment variables
    - Add better error handling and logging
    - Fix URL construction for edge function
    - Ensure proper JSON payload formatting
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
  edge_function_url text;
  payload jsonb;
  request_id bigint;
BEGIN
  -- Get the edge function URL
  edge_function_url := rtrim(current_setting('app.settings.project_url', true), '/') 
    || '/functions/v1/resend-email';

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

  -- Make HTTP request to edge function
  SELECT http_request_id INTO request_id FROM pg_net.http_post(
    url := edge_function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', format('Bearer %s', current_setting('app.settings.service_key', true))
    )::jsonb,
    body := payload::text,
    timeout_milliseconds := 10000
  );

  -- Log success
  RAISE NOTICE 'Email notification request sent. Request ID: %, URL: %', 
    request_id, edge_function_url;
  
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error but don't prevent work order creation
    RAISE WARNING 'Failed to send email notification: %', SQLERRM;
    RAISE WARNING 'Error details - URL: %, Payload: %', edge_function_url, payload;
    RETURN NEW;
END;
$$;

-- Create the trigger
CREATE TRIGGER work_order_email_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order();