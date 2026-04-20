-- Ensure pg_net extension is properly enabled
DO $$
BEGIN
  -- First check if extension exists at all
  IF NOT EXISTS (
    SELECT 1 FROM pg_extension WHERE extname = 'pg_net'
  ) THEN
    -- Try to create it explicitly in public schema
    BEGIN
      CREATE EXTENSION pg_net WITH SCHEMA public;
      RAISE NOTICE 'pg_net extension created successfully in public schema';
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Failed to create pg_net extension: %', SQLERRM;
      
      -- Try to create it without specifying schema as fallback
      BEGIN
        CREATE EXTENSION pg_net;
        RAISE NOTICE 'pg_net extension created successfully without schema';
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'Complete failure creating pg_net extension: %', SQLERRM;
      END;
    END;
  ELSE
    RAISE NOTICE 'pg_net extension already exists';
  END IF;
END $$;

-- Store Supabase URL and key in site_config for reliable retrieval
INSERT INTO site_config (key, value, description)
VALUES 
  ('supabase_functions_url', 'https://volfeynuqpamwxgmuokp.supabase.co', 'Base URL for Supabase functions'),
  ('supabase_anon_key', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg', 'Supabase anonymous API key')
ON CONFLICT (key) DO UPDATE 
SET value = EXCLUDED.value;

-- Create a more reliable send_sms function with hardcoded values for direct execution
CREATE OR REPLACE FUNCTION send_sms_direct(
  phone_number text,
  message_text text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  function_url text := 'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms';
  anon_key text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg';
  request_id bigint;
  request_headers jsonb;
  request_body jsonb;
BEGIN
  -- Construct request headers and body
  request_headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || anon_key
  );
  
  request_body := jsonb_build_object(
    'to', phone_number,
    'message', message_text
  );

  RAISE LOG 'SMS Direct - Sending SMS to % using URL: %', phone_number, function_url;
  RAISE LOG 'SMS Direct - Request body: %', request_body;

  -- Execute pg_net.http_post directly without nested BEGIN block
  EXECUTE format(
    'SELECT http_request_id FROM pg_net.http_post(%L, %L, %L, %L)',
    function_url,
    request_headers,
    request_body::text,
    30000
  ) INTO request_id;
  
  RAISE LOG 'SMS Direct - Request sent with ID: %', request_id;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'SMS Direct - Error sending SMS to %: %', phone_number, SQLERRM;
END;
$$;

-- Update the main send_sms function to use the direct method as fallback
CREATE OR REPLACE FUNCTION send_sms(
  phone_number text,
  message_text text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Call the direct function immediately, bypassing all the variable settings
  -- that might be causing issues
  PERFORM send_sms_direct(phone_number, message_text);
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to send SMS to %: %', phone_number, SQLERRM;
END;
$$;

-- Create or replace the supabase_functions schema if needed
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'supabase_functions') THEN
    CREATE SCHEMA supabase_functions;
  END IF;
END $$;

-- Drop the existing function before recreating it to avoid parameter default issues
DROP FUNCTION IF EXISTS supabase_functions.http_request(text, text, jsonb, jsonb, integer);

-- Create the HTTP request function in supabase_functions schema
CREATE OR REPLACE FUNCTION supabase_functions.http_request(
  url text, 
  method text,
  headers jsonb,
  body jsonb,
  timeout_ms integer
)
RETURNS void 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  use_url text := url;
  use_headers jsonb := headers;
  use_body jsonb := body;
  use_timeout integer := timeout_ms;
BEGIN
  -- Hardcoded URL and credential for SMS function when called with the right URL
  IF url LIKE '%/send-sms' THEN
    RAISE LOG 'HTTP Request intercepted for send-sms, using direct implementation';
    
    -- Extract the phone number and message from the payload if possible
    -- Otherwise use defaults
    PERFORM send_sms_direct(
      COALESCE((body->>'to')::text, ''),
      COALESCE((body->>'message')::text, 'You have a new notification')
    );
  ELSE
    -- For other URLs, attempt to use pg_net normally
    EXECUTE format(
      'SELECT pg_net.http_post(%L, %L, %L, %L)',
      use_url,
      use_headers,
      use_body::text,
      use_timeout
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'HTTP request failed: %, URL: %', SQLERRM, url;
END;
$$;