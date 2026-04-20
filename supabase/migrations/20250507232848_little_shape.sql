/*
  # Add database trigger for email notifications
  
  1. Changes
    - Create function to handle email notifications
    - Create trigger to call function on work order insert
    
  2. Security
    - Function runs with security definer privileges
    - Uses HTTP to call edge function
*/

-- Create the notification function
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
      body := jsonb_build_object('record', row_to_json(NEW))
    );
  
  RETURN NEW;
END;
$$;

-- Create the trigger
DROP TRIGGER IF EXISTS work_order_email_notification ON work_orders;
CREATE TRIGGER work_order_email_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order();