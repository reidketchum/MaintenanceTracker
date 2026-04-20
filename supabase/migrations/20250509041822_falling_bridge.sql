/*
  # Add Gmail OAuth configuration
  
  1. Changes
    - Add new site_config entries for Gmail OAuth credentials
    - Remove old Gmail app password configuration
    - Update notification email configuration
    
  2. Security
    - Maintains existing RLS policies from site_config table
*/

-- Remove old Gmail credentials
DELETE FROM site_config 
WHERE key IN ('gmail_email', 'gmail_app_password');

-- Add OAuth configuration entries
INSERT INTO site_config (key, value, description)
VALUES 
  ('gmail_oauth_client_id', NULL, 'Gmail OAuth 2.0 client ID'),
  ('gmail_oauth_client_secret', NULL, 'Gmail OAuth 2.0 client secret'),
  ('gmail_oauth_refresh_token', NULL, 'Gmail OAuth 2.0 refresh token')
ON CONFLICT (key) DO NOTHING;

-- Ensure notification email exists
INSERT INTO site_config (key, value, description)
VALUES (
  'notification_email',
  'reidketchum@gmail.com',
  'Email address where work order notifications will be sent'
)
ON CONFLICT (key) DO NOTHING;