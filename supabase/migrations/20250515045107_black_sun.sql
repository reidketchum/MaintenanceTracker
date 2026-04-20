/*
  # Fix HTTP Request Function and Notification Triggers
  
  1. Changes
    - Create supabase_functions schema if it doesn't exist
    - Create http_request function with proper parameter types
    - Update notification triggers to use supabase_functions.http_request
    - Fix SMS notification triggers
    
  2. Security
    - Function runs with security definer privileges
    - Proper schema path is set
*/

-- Create schema if it doesn't exist
CREATE SCHEMA IF NOT EXISTS supabase_functions;

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Drop existing function if it exists (both versions)
DROP FUNCTION IF EXISTS supabase_functions.http_request(text, text, jsonb, jsonb, integer);

-- Create the http_request function in supabase_functions schema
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
  request_id bigint;
BEGIN
  -- Log the request details
  RAISE NOTICE 'Making HTTP request to %', url;
  
  -- Make HTTP request using pg_net
  SELECT http_request_id INTO request_id FROM pg_net.http_request(
    method := method,
    url := url,
    headers := headers::jsonb,
    body := body::text,
    timeout_milliseconds := timeout_ms
  );
  
  -- Log success
  RAISE NOTICE 'HTTP request sent. Request ID: %', request_id;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error but don't fail
    RAISE WARNING 'Failed to make HTTP request: %', SQLERRM;
END;
$$;

-- Drop existing triggers
DROP TRIGGER IF EXISTS "New work order sms" ON work_orders;
DROP TRIGGER IF EXISTS "new work order" ON work_orders;

-- Create new triggers with proper function calls
CREATE TRIGGER "New work order sms"
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION supabase_functions.http_request(
    'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms',
    'POST',
    '{"Content-type":"application/json"}',
    '{}',
    '5000'
  );

CREATE TRIGGER "new work order"
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION supabase_functions.http_request(
    'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/resend-email',
    'POST',
    '{"Content-type":"application/json"}',
    '{}',
    '5000'
  );