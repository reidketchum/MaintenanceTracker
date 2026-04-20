/*
  # Add Resend configuration settings
  
  1. Changes
    - Add Resend API key to site_config if not exists
    - Add notification email configuration
    - Add sender email configuration
    
  2. Security
    - Uses existing RLS policies from site_config table
*/

-- Add Resend API key if it doesn't exist
INSERT INTO site_config (key, value, description)
VALUES 
  ('resend_api_key', 're_G8nsJGPy_NLjRToRoe94NmAh5BbHQPrqx', 'API key for Resend email service'),
  ('notification_email', '', 'Email address where work order notifications will be sent'),
  ('work_order_sender_email', '', 'Email address used as the sender for work order notifications')
ON CONFLICT (key) DO NOTHING;