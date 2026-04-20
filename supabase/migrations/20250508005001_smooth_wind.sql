/*
  # Add Resend API key to site configuration
  
  1. Changes
    - Add Resend API key to site_config table
    - Set initial value
  
  2. Security
    - Uses existing RLS policies from site_config table
    - Only managers can view/modify the API key
*/

-- Add Resend API key to site_config if it doesn't exist
INSERT INTO site_config (key, value, description)
VALUES (
  'resend_api_key',
  're_G8nsJGPy_NLjRToRoe94NmAh5BbHQPrqx',
  'API key for Resend email service'
)
ON CONFLICT (key) DO UPDATE
SET value = EXCLUDED.value;