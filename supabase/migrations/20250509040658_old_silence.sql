/*
  # Add Gmail configuration entries

  1. Changes
    - Add Gmail configuration entries to site_config table
      - gmail_email: Email address for sending notifications
      - gmail_app_password: App password for Gmail authentication
    
  2. Security
    - Maintains existing RLS policies
    - Only managers can modify these settings
*/

-- Insert Gmail email configuration if it doesn't exist
DO $$ 
BEGIN 
  IF NOT EXISTS (
    SELECT 1 FROM site_config WHERE key = 'gmail_email'
  ) THEN
    INSERT INTO site_config (key, value, description)
    VALUES (
      'gmail_email',
      '',
      'Gmail email address used for sending notifications'
    );
  END IF;
END $$;

-- Insert Gmail app password configuration if it doesn't exist
DO $$ 
BEGIN 
  IF NOT EXISTS (
    SELECT 1 FROM site_config WHERE key = 'gmail_app_password'
  ) THEN
    INSERT INTO site_config (key, value, description)
    VALUES (
      'gmail_app_password',
      '',
      'Gmail app password for authentication (generate from Google Account settings)'
    );
  END IF;
END $$;