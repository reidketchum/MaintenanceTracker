/*
  # Fix maintenance assignment SMS message
  
  1. Changes
    - Update all notification functions to use consistent message
    - Ensure maintenance users always get the exact message "A new work order has been assigned to you."
    - Leave manager notifications unchanged
*/

-- Update function to notify maintenance staff of assignments
CREATE OR REPLACE FUNCTION notify_maintenance_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_phone text;
  function_url text := 'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms';
  anon_key text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg';
BEGIN
  RAISE LOG 'notify_maintenance_assignment trigger fired for work order ID: %', NEW.id;

  -- Only proceed if assigned_to changed and is not null
  IF NEW.assigned_to IS NOT NULL AND 
     (OLD.assigned_to IS NULL OR OLD.assigned_to != NEW.assigned_to) THEN
    
    RAISE LOG 'Assignment changed from % to %', OLD.assigned_to, NEW.assigned_to;
    
    -- Get the assigned user's phone number
    SELECT phone_number INTO user_phone
    FROM users
    WHERE id = NEW.assigned_to;
    
    RAISE LOG 'Found phone number: % for user ID: %', user_phone, NEW.assigned_to;

    -- Send SMS if phone number exists and is not empty
    IF user_phone IS NOT NULL AND user_phone != '' THEN
      RAISE LOG 'Sending SMS to maintenance staff at phone: %', user_phone;
      
      -- Make direct HTTP request using http_request function with fixed message
      PERFORM supabase_functions.http_request(
        function_url,
        'POST',
        jsonb_build_object(
          'Content-type', 'application/json',
          'Authorization', 'Bearer ' || anon_key
        ),
        jsonb_build_object(
          'to', user_phone,
          'message', 'A new work order has been assigned to you.'
        ),
        5000
      );
    ELSE
      RAISE LOG 'No phone number found for user ID: %, skipping SMS', NEW.assigned_to;
    END IF;
  ELSE
    RAISE LOG 'No assignment change or new assigned_to is NULL, skipping';
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Error in maintenance assignment trigger: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Update the send_sms_hardcoded function to use the consistent message
CREATE OR REPLACE FUNCTION send_sms_hardcoded(
  phone_number text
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
BEGIN
  RAISE LOG 'SMS Hardcoded - Sending notification to %', phone_number;

  -- Direct HTTP POST using pg_net with exactly the requested message
  PERFORM pg_net.http_post(
    url := function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || anon_key
    ),
    body := jsonb_build_object(
      'to', phone_number,
      'message', 'A new work order has been assigned to you.'
    )::text,
    timeout_milliseconds := 30000
  );
  
  RAISE LOG 'SMS Hardcoded - Request sent to %', phone_number;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'SMS Hardcoded - Error sending SMS to %: %', phone_number, SQLERRM;
END;
$$;