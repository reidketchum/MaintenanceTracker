/*
  # Add phone number and notification settings
  
  1. Changes
    - Add phone_number column to users table
    - Add notification preferences to site_config table
    - Add functions and triggers for SMS notifications
    
  2. Security
    - Maintains existing RLS policies
    - Functions run with security definer privileges
*/

-- Add phone number to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number text;

-- Add Twilio configuration to site_config
INSERT INTO site_config (key, value, description)
VALUES 
  ('twilio_account_sid', NULL, 'Twilio Account SID for SMS notifications'),
  ('twilio_auth_token', NULL, 'Twilio Auth Token for SMS notifications'),
  ('twilio_phone_number', NULL, 'Twilio Phone Number for sending SMS')
ON CONFLICT (key) DO NOTHING;

-- Create function to send SMS via edge function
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
  PERFORM
    net.http_post(
      url := rtrim(current_setting('supabase.functions_url', true), '/') || '/send-sms',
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
    RAISE WARNING 'Failed to send SMS to %: %', phone_number, SQLERRM;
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
  line_name text;
BEGIN
  -- Get the production line name
  SELECT name INTO line_name
  FROM production_lines
  WHERE id = NEW.line_id;

  -- Send SMS to each manager with a phone number
  FOR manager_phone IN
    SELECT phone_number
    FROM users
    WHERE role = 'manager'
    AND phone_number IS NOT NULL
  LOOP
    PERFORM send_sms(
      manager_phone,
      format(
        'New work order created for %s: %s (Priority: %s)',
        line_name,
        NEW.description,
        NEW.priority
      )
    );
  END LOOP;

  RETURN NEW;
END;
$$;

-- Create function to notify managers of work orders ready for review
CREATE OR REPLACE FUNCTION notify_managers_work_order_review()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  manager_phone text;
  line_name text;
BEGIN
  -- Only proceed if status changed to awaiting_review
  IF NEW.status = 'awaiting_review' AND OLD.status != 'awaiting_review' THEN
    -- Get the production line name
    SELECT name INTO line_name
    FROM production_lines
    WHERE id = NEW.line_id;

    -- Send SMS to each manager with a phone number
    FOR manager_phone IN
      SELECT phone_number
      FROM users
      WHERE role = 'manager'
      AND phone_number IS NOT NULL
    LOOP
      PERFORM send_sms(
        manager_phone,
        format(
          'Work order ready for review on %s: %s',
          line_name,
          NEW.description
        )
      );
    END LOOP;
  END IF;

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
  line_name text;
BEGIN
  -- Only proceed if assigned_to changed and is not null
  IF NEW.assigned_to IS NOT NULL AND 
     (OLD.assigned_to IS NULL OR OLD.assigned_to != NEW.assigned_to) THEN
    
    -- Get the assigned user's phone number
    SELECT phone_number INTO user_phone
    FROM users
    WHERE id = NEW.assigned_to;

    -- Get the production line name
    SELECT name INTO line_name
    FROM production_lines
    WHERE id = NEW.line_id;

    -- Send SMS if phone number exists
    IF user_phone IS NOT NULL THEN
      PERFORM send_sms(
        user_phone,
        format(
          'New work order assigned to you on %s: %s (Priority: %s)',
          line_name,
          NEW.description,
          NEW.priority
        )
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Create triggers
DROP TRIGGER IF EXISTS work_order_manager_notification ON work_orders;
CREATE TRIGGER work_order_manager_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_managers_new_work_order();

DROP TRIGGER IF EXISTS work_order_review_notification ON work_orders;
CREATE TRIGGER work_order_review_notification
  AFTER UPDATE ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_managers_work_order_review();

DROP TRIGGER IF EXISTS work_order_assignment_notification ON work_orders;
CREATE TRIGGER work_order_assignment_notification
  AFTER UPDATE ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_maintenance_assignment();