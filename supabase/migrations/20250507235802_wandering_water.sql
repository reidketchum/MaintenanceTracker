/*
  # Fix email notification trigger

  1. Changes
    - Drop existing trigger and function
    - Create improved notification function that properly handles JSON data
    - Add error handling and logging
    - Ensure all fields are properly serialized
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
  payload jsonb;
BEGIN
  -- Build the payload without any JSON operators
  payload = jsonb_build_object(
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
      url := current_setting('supabase.functions_url', true) || '/resend-email',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || current_setting('supabase.anon_key', true)
      ),
      body := payload
    );
  
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error but don't prevent work order creation
    RAISE WARNING 'Failed to send email notification: % - Payload: %', SQLERRM, payload;
    RETURN NEW;
END;
$$;

-- Create the trigger
CREATE TRIGGER work_order_email_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order();