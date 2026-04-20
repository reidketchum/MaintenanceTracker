/*
  # Set default password for all users

  1. Changes
    - Updates all existing users to have password 'tekpak'
    - Sets 'tekpak' as the default password for new users
*/

-- Update existing users to have password 'tekpak'
UPDATE users
SET password = 'tekpak';

-- Set default password for new users
ALTER TABLE users 
ALTER COLUMN password SET DEFAULT 'tekpak';