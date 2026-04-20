/*
  # Fix send_sms function URL construction
  
  1. Changes
    - Update send_sms function to properly construct the URL for HTTP requests
    - Add better error handling and logging
    - Fix URL construction using supabase.functions_url setting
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
BEGIN
  -- Construct the edge function URL
  function_url := rtrim(current_setting('supabase.functions_url', true), '/') || '/send-sms';
  
  RAISE NOTICE 'Sending SMS to % using URL: %', phone_number, function_url;

  -- Make HTTP request to edge function
  PERFORM
    net.http_post(
      url := function_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || current_setting('supabase.anon_key', true)
      ),
      body := jsonb_build_object(
        'to', phone_number,
        'message', message_text
      )
    );
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to send SMS to %: %. URL: %', phone_number, SQLERRM, function_url;
END;
$$;