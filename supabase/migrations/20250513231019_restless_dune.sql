/*
  # Fix SMS notification function
  
  1. Changes
    - Add proper error handling and logging
    - Fix URL construction for edge function
    - Add request timeout
    - Add detailed logging
*/

-- Drop and recreate the send_sms function with proper URL construction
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
  request_id bigint;
BEGIN
  -- Construct the edge function URL
  function_url := rtrim(current_setting('supabase.functions_url', true), '/') || '/send-sms';
  
  RAISE NOTICE 'Attempting to send SMS to % using URL: %', phone_number, function_url;

  -- Make HTTP request to edge function
  SELECT http_request_id INTO request_id FROM pg_net.http_post(
    url := function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('supabase.anon_key', true)
    )::jsonb,
    body := jsonb_build_object(
      'to', phone_number,
      'message', message_text
    )::text,
    timeout_milliseconds := 30000
  );

  RAISE NOTICE 'SMS request sent. Request ID: %', request_id;

EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to send SMS to %: %. URL: %', phone_number, SQLERRM, function_url;
END;
$$;