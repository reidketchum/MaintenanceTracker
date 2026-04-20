/*
  # Add Resend API key configuration

  1. Changes
    - Add Resend API key entry to site_config table
    - Add description for the configuration entry

  2. Security
    - Maintains existing RLS policies on site_config table
*/

INSERT INTO site_config (key, value, description)
VALUES (
  'resend_api_key',
  NULL,
  'API key for Resend email service. Required for sending email notifications.'
)
ON CONFLICT (key) DO NOTHING;