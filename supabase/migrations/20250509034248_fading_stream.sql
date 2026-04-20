/*
  # Update email configuration
  
  1. Changes
    - Update notification email configuration
    - Remove old Resend API key
    - Clean up email configuration
*/

-- Update notification email
UPDATE site_config 
SET value = 'reidketchum@gmail.com'
WHERE key = 'notification_email';

-- Remove Resend API key as it's no longer needed
DELETE FROM site_config 
WHERE key = 'resend_api_key';

-- Remove old sender email config
DELETE FROM site_config 
WHERE key = 'work_order_sender_email';

-- Ensure notification email exists
INSERT INTO site_config (key, value, description)
VALUES (
  'notification_email',
  'reidketchum@gmail.com',
  'Email address where work order notifications will be sent'
)
ON CONFLICT (key) DO NOTHING;