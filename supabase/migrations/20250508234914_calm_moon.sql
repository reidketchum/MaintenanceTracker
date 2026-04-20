/*
  # Update Resend API key
  
  1. Changes
    - Set the Resend API key value in site_config table
    - Use UPSERT to handle existing key
*/

UPDATE site_config 
SET value = 're_G8nsJGPy_NLjRToRoe94NmAh5BbHQPrqx'
WHERE key = 'resend_api_key';

-- Insert if not exists
INSERT INTO site_config (key, value, description)
VALUES (
  'resend_api_key',
  're_G8nsJGPy_NLjRToRoe94NmAh5BbHQPrqx',
  'API key for Resend email service'
)
ON CONFLICT (key) DO UPDATE 
SET value = EXCLUDED.value;