/*
  # Fix email notification trigger

  1. Changes
    - Update function to use correct Supabase Functions URL
    - Fix authorization header format
    - Improve error handling and logging
    - Add proper type casting for enum values
    - Set explicit search path for security
*/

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
BEGIN
  -- Get the function URL and auth key
  function_url := rtrim(current_setting('supabase.functions_url', true), '/') || '/resend-email';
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

  -- Make HTTP request to edge function
  PERFORM
    net.http_post(
      url := function_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', auth_header
      ),
      body := payload
    );
  
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error details but don't prevent work order creation
    RAISE WARNING 'Failed to send email notification: %', SQLERRM;
    RAISE WARNING 'Function URL: %, Payload: %', function_url, payload;
    RETURN NEW;
END;
$$;

-- Create the trigger
CREATE TRIGGER work_order_email_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order();