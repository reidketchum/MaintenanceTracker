/*
  # Fix email trigger function

  1. Changes
    - Update URL construction to use proper environment variables
    - Add better error handling and logging
    - Ensure proper headers are sent
    - Add retry mechanism with exponential backoff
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
  auth_token text;
  payload jsonb;
  request_id bigint;
  max_retries constant int := 3;
  current_retry int := 0;
  success boolean := false;
  base_url text;
BEGIN
  -- Get the base URL from storage URL
  SELECT regexp_replace(
    current_setting('app.settings.storage.url', true),
    '/storage/v1$',
    ''
  ) INTO base_url;

  -- Construct the edge function URL
  edge_function_url := base_url || '/functions/v1/resend-email';
  auth_token := current_setting('app.settings.anon_key', true);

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

  -- Log the attempt
  RAISE NOTICE 'Attempting to send notification to: %', edge_function_url;

  -- Implement retry logic with exponential backoff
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
      RAISE NOTICE 'Email notification sent successfully on attempt %/%. Request ID: %', 
        current_retry + 1, max_retries, request_id;

    EXCEPTION
      WHEN OTHERS THEN
        -- Increment retry counter
        current_retry := current_retry + 1;
        
        IF current_retry < max_retries THEN
          -- Log retry attempt
          RAISE WARNING 'Failed to send notification (attempt %/%). Error: %. URL: %, Payload: %',
            current_retry, max_retries, SQLERRM, edge_function_url, payload;
          
          -- Exponential backoff: 1s, 2s, 4s
          PERFORM pg_sleep(power(2, current_retry - 1));
        ELSE
          RAISE WARNING 'Failed to send notification after % attempts. Final error: %',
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