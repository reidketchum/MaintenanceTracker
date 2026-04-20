/*
  # Fix email configuration and retrieval
  
  1. Changes
    - Ensure all required email configuration exists
    - Set proper default values
    - Add descriptions for clarity
*/

-- First ensure the notification email exists
INSERT INTO site_config (key, value, description)
VALUES (
  'notification_email',
  'reidketchum@gmail.com',
  'Email address where work order notifications will be sent'
)
ON CONFLICT (key) DO UPDATE 
SET value = EXCLUDED.value;

-- Ensure the sender email exists
INSERT INTO site_config (key, value, description)
VALUES (
  'work_order_sender_email',
  'Work Orders <notifications@tekpak.dev>',
  'Email address used as sender for work order notifications'
)
ON CONFLICT (key) DO UPDATE 
SET value = EXCLUDED.value;

-- Update Resend API key if not already set
INSERT INTO site_config (key, value, description)
VALUES (
  'resend_api_key',
  're_G8nsJGPy_NLjRToRoe94NmAh5BbHQPrqx',
  'API key for Resend email service'
)
ON CONFLICT (key) DO UPDATE 
SET value = EXCLUDED.value 
WHERE site_config.value IS NULL;