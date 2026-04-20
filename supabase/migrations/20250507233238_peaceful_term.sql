/*
  # Add site configuration table
  
  1. New Tables
    - `site_config`
      - `key` (text, primary key)
      - `value` (text)
      - `description` (text)
      - `updated_at` (timestamptz)
  
  2. Security
    - Enable RLS
    - Add policies for managers to manage configurations
    - Add policy for public read access
*/

-- Create site_config table
CREATE TABLE IF NOT EXISTS site_config (
  key text PRIMARY KEY,
  value text,
  description text,
  updated_at timestamptz DEFAULT now()
);

-- Enable RLS
ALTER TABLE site_config ENABLE ROW LEVEL SECURITY;

-- Add policies
CREATE POLICY "Allow managers to manage site config"
  ON site_config
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.role = 'manager'
    )
  );

CREATE POLICY "Allow public to read site config"
  ON site_config
  FOR SELECT
  TO public
  USING (true);

-- Add initial notification email config
INSERT INTO site_config (key, value, description)
VALUES (
  'notification_email',
  '',
  'Email address where work order notifications will be sent'
);