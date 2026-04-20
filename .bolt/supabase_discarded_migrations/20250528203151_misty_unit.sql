-- Enable required extension
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Drop existing notification triggers
DROP TRIGGER IF EXISTS "New work order sms" ON work_orders;
DROP TRIGGER IF EXISTS "new work order" ON work_orders;
DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;
DROP TRIGGER IF EXISTS manager_work_order_notification ON work_orders;
DROP TRIGGER IF EXISTS work_order_email_notification ON work_orders;

-- Drop existing notification functions
DROP FUNCTION IF EXISTS notify_managers_new_work_order();
DROP FUNCTION IF EXISTS notify_maintenance_assignment();
DROP FUNCTION IF EXISTS notify_new_work_order();

-- Create function for email notifications
CREATE OR REPLACE FUNCTION notify_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  line_name text;
BEGIN
  -- Get the production line name
  SELECT name INTO line_name
  FROM production_lines
  WHERE id = NEW.line_id;

  -- Send email notification
  PERFORM
    net.http_post(
      url := 'https://volfeynuqpamwxgmuokp.supabase.co/functions/v1/resend-email',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZvbGZleW51cXBhbXd4Z211b2twIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM3OTY3MzUsImV4cCI6MjA1OTM3MjczNX0.i_zaHlPuYDhZ4NNpjih2V6Dl0wocIV3QNn7SMFLH_qg'
      ),
      body := jsonb_build_object(
        'record', jsonb_build_object(
          'id', NEW.id,
          'line_id', NEW.line_id,
          'line_name', line_name,
          'description', NEW.description,
          'machine', NEW.machine,
          'submitter', NEW.submitter,
          'status', NEW.status,
          'priority', NEW.priority,
          'created_at', NEW.created_at
        )
      )::text
    );
  
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Failed to send email notification: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create function to notify managers of new work orders
CREATE OR REPLACE FUNCTION notify_managers_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_phone text;
BEGIN
  -- Send SMS to each manager with a phone number
  FOR manager_phone IN
    SELECT phone_number
    FROM users
    WHERE role = 'manager'
    AND phone_number IS NOT NULL
    AND phone_number != ''
  LOOP
    -- Send SMS notification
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
    RAISE LOG 'Failed to send manager SMS notification: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create function to notify maintenance staff of assignments
CREATE OR REPLACE FUNCTION notify_maintenance_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_phone text;
BEGIN
  -- Only proceed if assigned_to changed and is not null
  IF NEW.assigned_to IS NOT NULL AND 
     (OLD.assigned_to IS NULL OR OLD.assigned_to != NEW.assigned_to) THEN
    
    -- Get the assigned user's phone number
    SELECT phone_number INTO user_phone
    FROM users
    WHERE id = NEW.assigned_to;

    -- Send SMS if phone number exists
    IF user_phone IS NOT NULL AND user_phone != '' THEN
      -- Send SMS notification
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
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Failed to send maintenance SMS notification: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create triggers for notifications
CREATE TRIGGER work_order_email_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order();

CREATE TRIGGER manager_work_order_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_managers_new_work_order();

CREATE TRIGGER work_order_assignment_notification
  AFTER UPDATE ON work_orders
  FOR EACH ROW
  WHEN ((old.assigned_to IS DISTINCT FROM new.assigned_to))
  EXECUTE FUNCTION notify_maintenance_assignment();