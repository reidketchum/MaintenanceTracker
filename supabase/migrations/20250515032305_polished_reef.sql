/*
  # Debug SMS sending function
  
  1. Changes
    - Add extensive debug logging to send_sms function
    - Fix URL construction with fallback options
    - Properly handle authentication
    - Add explicit HTTPS port
    
  2. Security
    - Maintains all existing security settings
*/

-- Drop and recreate the send_sms function with extensive debugging
CREATE OR REPLACE FUNCTION send_sms(
  phone_number text,
  message_text text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  function_url text;
  anon_key text;
  functions_base_url text;
  request_url text;
  host text;
  request_payload jsonb;
  request_id bigint;
BEGIN
  -- Debugging: Log start of function execution
  RAISE LOG 'SMS Debug - Function execution started for phone: %', phone_number;
  
  -- Try to get the host from request headers
  BEGIN
    host := current_setting('request.headers', true)::json->>'host';
    RAISE LOG 'SMS Debug - Host from request headers: %', host;
  EXCEPTION WHEN OTHERS THEN
    host := NULL;
    RAISE LOG 'SMS Debug - Error getting host from request headers: %', SQLERRM;
  END;
  
  -- Try different methods to get the functions URL
  -- Method 1: Try supabase.functions_url setting
  BEGIN
    functions_base_url := current_setting('supabase.functions_url', true);
    RAISE LOG 'SMS Debug - Method 1: supabase.functions_url = %', functions_base_url;
  EXCEPTION WHEN OTHERS THEN
    functions_base_url := NULL;
    RAISE LOG 'SMS Debug - Error getting supabase.functions_url: %', SQLERRM;
  END;
  
  -- Method 2: Try constructing URL from host
  IF functions_base_url IS NULL OR functions_base_url = '' THEN
    IF host IS NOT NULL THEN
      functions_base_url := 'https://' || host;
      RAISE LOG 'SMS Debug - Method 2: Using host to construct URL: %', functions_base_url;
    ELSE
      -- Method 3: Hardcoded project URL as fallback
      functions_base_url := 'https://volfeynuqpamwxgmuokp.supabase.co';
      RAISE LOG 'SMS Debug - Method 3: Using hardcoded URL as fallback: %', functions_base_url;
    END IF;
  END IF;
  
  -- Try to get the anon key
  BEGIN
    anon_key := current_setting('supabase.anon_key', true);
    RAISE LOG 'SMS Debug - Anon key retrieved (truncated): %...', substring(anon_key from 1 for 10);
  EXCEPTION WHEN OTHERS THEN
    -- Fallback to hardcoded key (for debugging only)
    anon_key := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg';
    RAISE LOG 'SMS Debug - Error getting anon key, using fallback: %', SQLERRM;
  END;
  
  -- Construct final URL
  function_url := rtrim(functions_base_url, '/') || '/functions/v1/send-sms';
  RAISE LOG 'SMS Debug - Final constructed URL: %', function_url;
  
  -- Construct payload
  request_payload := jsonb_build_object(
    'to', phone_number,
    'message', message_text
  );
  RAISE LOG 'SMS Debug - Request payload: %', request_payload;

  -- Construct headers
  RAISE LOG 'SMS Debug - Using authorization header: Bearer %...', substring(anon_key from 1 for 10);
  
  -- Make HTTP request to edge function with explicit HTTP headers
  BEGIN
    SELECT http_request_id INTO request_id FROM pg_net.http_post(
      url := function_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || anon_key
      )::jsonb,
      body := request_payload::text,
      timeout_milliseconds := 30000
    );
    
    RAISE LOG 'SMS Debug - HTTP request sent successfully with ID: %', request_id;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE LOG 'SMS Debug - HTTP request failed: %', SQLERRM;
      RAISE LOG 'SMS Debug - URL: %, Headers: %, Payload: %',
        function_url,
        jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || substring(anon_key from 1 for 10) || '...'
        ),
        request_payload;
      -- Re-raise exception to be caught by outer handler
      RAISE;
  END;

EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'SMS Debug - Fatal error in send_sms function: %', SQLERRM;
    RAISE WARNING 'Failed to send SMS to %: %', phone_number, SQLERRM;
END;
$$;

-- Create HTTP extension trigger to log errors for debugging
CREATE OR REPLACE FUNCTION http_request_log()
RETURNS TRIGGER AS $$
BEGIN
  RAISE LOG 'HTTP Request DEBUG - ID: %, Method: %, URL: %, Status: %',
    NEW.id, NEW.method, NEW.url, NEW.status;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Add trigger to log all HTTP requests (if not exists)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger 
    WHERE tgname = 'log_http_requests'
  ) THEN
    CREATE TRIGGER log_http_requests
    AFTER INSERT ON pg_net.http_request
    FOR EACH ROW
    EXECUTE FUNCTION http_request_log();
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Could not create HTTP request logging trigger: %', SQLERRM;
END
$$;

-- Add new trigger for work orders that uses HTTP_REQUEST directly to avoid the null URL
CREATE OR REPLACE FUNCTION notify_new_work_order_sms()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_phone text;
  line_name text;
  message_text text;
  function_url text := 'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms';
  anon_key text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg';
BEGIN
  RAISE LOG 'New work order SMS trigger fired for ID: %', NEW.id;

  -- Get the production line name
  SELECT name INTO line_name
  FROM production_lines
  WHERE id = NEW.line_id;
  
  RAISE LOG 'Line name for SMS trigger: %', line_name;

  -- Manually create and execute HTTP request for each manager with a phone number
  FOR manager_phone IN
    SELECT phone_number
    FROM users
    WHERE role = 'manager'
    AND phone_number IS NOT NULL
  LOOP
    RAISE LOG 'Sending SMS notification to manager phone: %', manager_phone;
    
    -- Using pg_net.http_post directly with hardcoded URL
    PERFORM pg_net.http_post(
      url := function_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || anon_key
      ),
      body := jsonb_build_object(
        'to', manager_phone,
        'message', format(
          'New work order created for %s: %s (Priority: %s)',
          line_name,
          NEW.description,
          NEW.priority
        )
      )::text,
      timeout_milliseconds := 30000
    );
  END LOOP;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Error in new work order SMS trigger: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create new trigger using the direct HTTP approach
DROP TRIGGER IF EXISTS new_work_order_sms ON work_orders;
CREATE TRIGGER new_work_order_sms
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order_sms();