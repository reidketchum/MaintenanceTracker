-- Drop existing trigger and function
DROP TRIGGER IF EXISTS work_order_email_notification ON work_orders;
DROP FUNCTION IF EXISTS notify_new_work_order;

-- Create simplified notification function
CREATE OR REPLACE FUNCTION notify_new_work_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Make HTTP request to edge function
  PERFORM
    net.http_post(
      url := rtrim(current_setting('supabase.functions_url', true), '/') || '/resend-email',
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

-- Remove Gmail OAuth configs
DELETE FROM site_config 
WHERE key IN (
  'gmail_oauth_client_id',
  'gmail_oauth_client_secret',
  'gmail_oauth_refresh_token'
);

-- Ensure Resend API key exists
INSERT INTO site_config (key, value, description)
VALUES (
  'resend_api_key',
  're_G8nsJGPy_NLjRToRoe94NmAh5BbHQPrqx',
  'API key for Resend email service'
)
ON CONFLICT (key) DO UPDATE 
SET value = EXCLUDED.value;

-- Ensure notification email exists
INSERT INTO site_config (key, value, description)
VALUES (
  'notification_email',
  'reidketchum@gmail.com',
  'Email address where work order notifications will be sent'
)
ON CONFLICT (key) DO UPDATE 
SET value = EXCLUDED.value;