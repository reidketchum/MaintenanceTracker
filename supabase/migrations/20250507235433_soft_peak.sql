/*
  # Fix submitter field and email notification handling
  
  1. Changes
    - Ensure submitter field is properly typed as text
    - Update email notification function to handle text submitter
    - Add proper error handling for notification function
*/

-- Drop existing trigger and function
DROP TRIGGER IF EXISTS work_order_email_notification ON work_orders;
DROP FUNCTION IF EXISTS notify_new_work_order;

-- Create improved notification function
CREATE OR REPLACE FUNCTION notify_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Make HTTP request to edge function
  PERFORM
    net.http_post(
      url := CASE 
        WHEN current_setting('server_version_num')::int >= 140000 
        THEN current_setting('supabase.edge_function_url') || '/resend-email'
        ELSE 'https://' || current_setting('request.headers')::json->>'host' || '/functions/v1/resend-email'
      END,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || current_setting('supabase.auth.anon_key')
      ),
      -- Include all necessary fields as plain values
      body := jsonb_build_object(
        'record', jsonb_build_object(
          'id', NEW.id,
          'line_id', NEW.line_id,
          'description', NEW.description,
          'machine', NEW.machine,
          'submitter', NEW.submitter,
          'status', NEW.status,
          'priority', NEW.priority,
          'created_at', NEW.created_at
        )
      )
    );
  
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error but don't prevent work order creation
    RAISE WARNING 'Failed to send email notification: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER work_order_email_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order();