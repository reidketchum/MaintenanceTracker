-- Enable the pg_net extension if not already enabled
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Drop and recreate the send_sms function with fixed message
CREATE OR REPLACE FUNCTION send_sms(
  phone_number text,
  message_text text -- Keep parameter for compatibility but ignore it
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  function_url text;
  fixed_message text := 'A new work order has been assigned to you.';
BEGIN
  -- Construct the edge function URL
  function_url := rtrim(current_setting('supabase.functions_url', true), '/') || '/send-sms';
  
  RAISE NOTICE 'Attempting to send SMS to % using URL: %', phone_number, function_url;

  -- Make HTTP request to edge function using net.http_post with fixed message
  PERFORM
    net.http_post(
      url := function_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || current_setting('supabase.anon_key', true)
      ),
      body := jsonb_build_object(
        'to', phone_number,
        'message', fixed_message
      )
    );

  RAISE NOTICE 'SMS request sent successfully to: %', phone_number;

EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to send SMS to %: %. URL: %', phone_number, SQLERRM, function_url;
END;
$$;