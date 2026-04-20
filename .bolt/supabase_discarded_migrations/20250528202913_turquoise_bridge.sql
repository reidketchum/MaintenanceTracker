/*
  # Fix SMS notification functions and triggers
  
  1. Changes
    - Drop problematic triggers and functions
    - Recreate notification functions with proper net.http_post usage
    - Create correct triggers for new work orders and assignments
    
  2. Security
    - Functions run with security definer privileges
    - Proper schema path set for security
*/

-- Enable required extension
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Drop existing problematic triggers
DROP TRIGGER IF EXISTS "New work order sms" ON work_orders;
DROP TRIGGER IF EXISTS "new work order" ON work_orders;
DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;
DROP TRIGGER IF EXISTS manager_work_order_notification ON work_orders;

-- Drop existing notification functions
DROP FUNCTION IF EXISTS notify_managers_new_work_order();
DROP FUNCTION IF EXISTS notify_maintenance_assignment();

-- Create improved function to notify managers of new work orders
CREATE OR REPLACE FUNCTION notify_managers_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_phone text;
  line_name text;
BEGIN
  RAISE LOG 'notify_managers_new_work_order trigger fired for work order ID: %', NEW.id;

  -- Get the production line name
  SELECT name INTO line_name
  FROM production_lines
  WHERE id = NEW.line_id;
  
  RAISE LOG 'Line name found: %, for line_id: %', line_name, NEW.line_id;

  -- Send SMS to each manager with a phone number
  FOR manager_phone IN
    SELECT phone_number
    FROM users
    WHERE role = 'manager'
    AND phone_number IS NOT NULL
    AND phone_number != ''
  LOOP
    RAISE LOG 'Sending notification to manager: %', manager_phone;

    -- Use net.http_post directly
    PERFORM
      net.http_post(
        url := 'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg'
        ),
        body := jsonb_build_object(
          'to', manager_phone,
          'message', 'A new work order has been created.'
        )::text
      );
  END LOOP;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Exception in manager notification trigger: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create improved function to notify maintenance staff of assignments
CREATE OR REPLACE FUNCTION notify_maintenance_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_phone text;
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

    -- Send SMS if phone number exists
    IF user_phone IS NOT NULL AND user_phone != '' THEN
      RAISE LOG 'Sending SMS to maintenance worker: %', user_phone;
      
      -- Use net.http_post directly
      PERFORM
        net.http_post(
          url := 'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/send-sms',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg'
          ),
          body := jsonb_build_object(
            'to', user_phone,
            'message', 'A new work order has been assigned to you.'
          )::text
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
    RAISE LOG 'Exception in maintenance assignment trigger: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create new triggers with proper names and conditions
CREATE TRIGGER manager_work_order_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_managers_new_work_order();

CREATE TRIGGER work_order_assignment_notification
  AFTER UPDATE ON work_orders
  FOR EACH ROW
  WHEN ((old.assigned_to IS DISTINCT FROM new.assigned_to))
  EXECUTE FUNCTION notify_maintenance_assignment();