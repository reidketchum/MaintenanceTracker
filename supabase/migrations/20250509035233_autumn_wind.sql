-- Drop existing trigger and function
DROP TRIGGER IF EXISTS work_order_email_notification ON work_orders;
DROP FUNCTION IF EXISTS notify_new_work_order;

-- Create simplified notification function for Gmail
CREATE OR REPLACE FUNCTION notify_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Make HTTP request to Gmail edge function
  PERFORM
    net.http_post(
      url := rtrim(current_setting('supabase.functions_url', true), '/') || '/gmail-notification',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || current_setting('supabase.anon_key', true)
      ),
      body := jsonb_build_object('record', row_to_json(NEW))
    );
  
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error but don't prevent work order creation
    RAISE WARNING 'Failed to send email notification: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create the trigger
CREATE TRIGGER work_order_email_notification
  AFTER INSERT ON work_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_new_work_order();

-- Clean up old Resend configuration
DELETE FROM site_config WHERE key IN ('resend_api_key', 'work_order_sender_email');