/*
  # Fix pg_net extension and SMS notifications
  
  1. Changes
    - Enable pg_net extension
    - Update send_sms function to use net.http_post instead of pg_net
    - Add better error handling and logging
*/

-- Enable the pg_net extension
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Drop and recreate the send_sms function to use net.http_post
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
  
  RAISE NOTICE 'Attempting to send SMS to % using URL: %', phone_number, function_url;

  -- Make HTTP request to edge function using net.http_post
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

  RAISE NOTICE 'SMS request sent successfully to: %', phone_number;

EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to send SMS to %: %. URL: %', phone_number, SQLERRM, function_url;
END;
$$;