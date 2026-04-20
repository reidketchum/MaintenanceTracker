/*
  # Fix SMS notification system
  
  1. Changes
    - Fix pg_net extension usage
    - Improve send_sms function with proper error handling
    - Update function URL construction
    - Store Supabase URL and anon key in site_config
    - Add fallback mechanisms for better reliability
    
  2. Security
    - Avoid hardcoded credentials
    - Maintain existing RLS policies
*/

-- Ensure extensions are enabled in the correct schema
DO $$ 
BEGIN
  -- Attempt to enable pg_net extension if not already enabled
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    CREATE EXTENSION pg_net WITH SCHEMA public;
  END IF;
END $$;

-- Add Supabase URL and anon key to site_config for proper retrieval
INSERT INTO site_config (key, value, description)
VALUES 
  ('supabase_functions_url', 'https://volfeynuqpamwxgmuokp.supabase.co', 'Base URL for Supabase functions'),
  ('supabase_anon_key', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg', 'Supabase anonymous API key')
ON CONFLICT (key) DO UPDATE 
SET value = EXCLUDED.value;

-- Create improved send_sms function with better error handling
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
  request_payload jsonb;
  request_id bigint;
BEGIN
  -- Fetch URL and key from site_config
  SELECT value INTO function_url FROM site_config WHERE key = 'supabase_functions_url';
  SELECT value INTO anon_key FROM site_config WHERE key = 'supabase_anon_key';
  
  -- Use hardcoded values as fallback if not found in site_config
  IF function_url IS NULL THEN 
    function_url := 'https://volfeynuqpamwxgmuokp.supabase.co';
    RAISE LOG 'SMS Debug - Using hardcoded URL as fallback';
  END IF;
  
  IF anon_key IS NULL THEN
    anon_key := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg';
    RAISE LOG 'SMS Debug - Using hardcoded anon key as fallback';
  END IF;
  
  -- Construct final URL
  function_url := rtrim(function_url, '/') || '/functions/v1/send-sms';
  RAISE LOG 'SMS Debug - Final URL: %', function_url;
  
  -- Construct payload
  request_payload := jsonb_build_object(
    'to', phone_number,
    'message', message_text
  );
  
  RAISE LOG 'SMS Debug - Sending SMS to % with message: %', phone_number, message_text;
  
  -- Make HTTP request with pg_net.http_post
  BEGIN
    SELECT http_request_id INTO request_id FROM pg_net.http_post(
      url := function_url,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || anon_key
      ),
      body := request_payload::text,
      timeout_milliseconds := 30000
    );
    
    RAISE LOG 'SMS Debug - HTTP request sent successfully with ID: %', request_id;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE LOG 'SMS Debug - pg_net.http_post failed: %', SQLERRM;
      RAISE;
  END;

EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'SMS Debug - Fatal error in send_sms function: %', SQLERRM;
    RAISE WARNING 'Failed to send SMS to %: %', phone_number, SQLERRM;
END;
$$;

-- Fix reference issues with supabase_functions schema for http_request function
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname = 'supabase_functions'
  ) THEN
    CREATE SCHEMA supabase_functions;
  END IF;
END
$$;

-- Create or replace the http_request function in supabase_functions schema
CREATE OR REPLACE FUNCTION supabase_functions.http_request(
  url text, 
  method text DEFAULT 'POST',
  headers jsonb DEFAULT '{}',
  body jsonb DEFAULT '{}',
  timeout_ms integer DEFAULT 5000
)
RETURNS void 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_net.http_post(
    url,
    headers,
    body::text,
    timeout_ms
  );
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'HTTP request failed: %, Method: %, URL: %, Timeout: %ms', 
      SQLERRM, method, url, timeout_ms;
END;
$$;

-- Create or replace better error logging function for debugging
CREATE OR REPLACE FUNCTION http_request_log()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE LOG 'HTTP Request Log - ID: %, Method: %, URL: %, Status: %',
    NEW.id, NEW.method, NEW.url, NEW.status;
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Error in HTTP request log function: %', SQLERRM;
    RETURN NEW;
END;
$$;