/*
  # Update email configuration
  
  1. Changes
    - Add Resend API key to site_config if it doesn't exist
    - Update trigger to use correct function URL
*/

-- Add Resend API key to site_config if it doesn't exist
INSERT INTO site_config (key, value, description)
VALUES (
  'resend_api_key',
  're_G8nsJGPy_NLjRToRoe94NmAh5BbHQPrqx',
  'API key for Resend email service'
)
ON CONFLICT (key) DO UPDATE
SET value = EXCLUDED.value;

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
  auth_token text;
  payload jsonb;
  request_id bigint;
  max_retries constant int := 3;
  current_retry int := 0;
  success boolean := false;
BEGIN
  -- Get the edge function URL and auth token
  edge_function_url := rtrim(current_setting('supabase.functions_url', true), '/') 
    || '/resend-email';
  auth_token := current_setting('supabase.anon_key', true);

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

  -- Implement retry logic
  WHILE current_retry < max_retries AND NOT success LOOP
    BEGIN
      -- Make HTTP request to edge function
      SELECT http_request_id INTO request_id FROM pg_net.http_post(
        url := edge_function_url,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', format('Bearer %s', auth_token)
        )::jsonb,
        body := payload::text,
        timeout_milliseconds := 30000
      );

      -- If we get here, the request was successful
      success := true;
      
      -- Log success
      RAISE NOTICE 'Email notification request sent successfully on attempt %/%. Request ID: %', 
        current_retry + 1, max_retries, request_id;

    EXCEPTION
      WHEN OTHERS THEN
        -- Increment retry counter
        current_retry := current_retry + 1;
        
        IF current_retry < max_retries THEN
          RAISE WARNING 'Failed to send email notification (attempt %/%). Retrying... Error: %',
            current_retry, max_retries, SQLERRM;
          -- Wait before retrying
          PERFORM pg_sleep(1);
        ELSE
          RAISE WARNING 'Failed to send email notification after % attempts. Final error: %',
            max_retries, SQLERRM;
        END IF;
    END;
  END LOOP;
  
  RETURN NEW;
END;
$$;

-- Create the trigger
CREATE TRIGGER work_order_email_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order();