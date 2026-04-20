/*
  # Add debugging logs to SMS functions
  
  1. Changes
    - Add RAISE LOG statements to track URL construction
    - Log environment variable values
    - Add detailed error logging
*/

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Drop and recreate the send_sms function with debug logging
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
  functions_url_setting text;
  anon_key_setting text;
BEGIN
  -- Get and log the settings
  functions_url_setting := current_setting('supabase.functions_url', true);
  anon_key_setting := current_setting('supabase.anon_key', true);
  
  RAISE LOG 'SMS Debug - Settings retrieved:';
  RAISE LOG 'functions_url_setting: %', functions_url_setting;
  RAISE LOG 'anon_key_setting length: %', length(anon_key_setting);
  
  -- Construct and log the URL
  function_url := rtrim(functions_url_setting, '/') || '/send-sms';
  RAISE LOG 'SMS Debug - Constructed URL: %', function_url;
  
  -- Log the attempt
  RAISE LOG 'SMS Debug - Attempting to send SMS to % using URL: %', phone_number, function_url;

  -- Make HTTP request to edge function
  PERFORM
    net.http_post(
      url := function_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || anon_key_setting
      ),
      body := jsonb_build_object(
        'to', phone_number,
        'message', 'A new work order has been assigned to you.'
      )
    );

  RAISE LOG 'SMS Debug - Request sent successfully to: %', phone_number;

EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'SMS Debug - Error details:';
    RAISE LOG 'Error message: %', SQLERRM;
    RAISE LOG 'URL construction:';
    RAISE LOG ' - functions_url_setting: %', functions_url_setting;
    RAISE LOG ' - function_url: %', function_url;
    RAISE LOG ' - phone_number: %', phone_number;
    RAISE WARNING 'Failed to send SMS to %: %. URL: %', phone_number, SQLERRM, function_url;
END;
$$;