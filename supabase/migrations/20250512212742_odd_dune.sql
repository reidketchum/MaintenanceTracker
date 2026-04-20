/*
  # Add Twilio configuration settings
  
  1. Changes
    - Add Twilio configuration entries to site_config table
    - Add descriptions for each setting
    
  2. Security
    - Uses existing RLS policies from site_config table
    - Only managers can modify these settings
*/

-- Add Twilio configuration entries
INSERT INTO site_config (key, value, description)
VALUES 
  ('twilio_account_sid', NULL, 'Twilio Account SID for sending SMS notifications'),
  ('twilio_auth_token', NULL, 'Twilio Auth Token for authentication'),
  ('twilio_phone_number', NULL, 'Twilio Phone Number for sending SMS messages')
ON CONFLICT (key) DO NOTHING;