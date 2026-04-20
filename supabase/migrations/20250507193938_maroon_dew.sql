/*
  # Update users table and seed maintenance staff
  
  1. Changes
    - Add unique constraint on first_name
    - Clear existing data with proper CASCADE handling
    - Seed predefined maintenance users and admin
    
  2. Security
    - Maintains existing RLS policies
    - Preserves foreign key relationships
*/

-- Add unique constraint to first_name if it doesn't exist
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'users_first_name_key'
  ) THEN
    ALTER TABLE users
    ADD CONSTRAINT users_first_name_key UNIQUE (first_name);
  END IF;
END $$;

-- Remove existing data with CASCADE to handle foreign key constraints
TRUNCATE TABLE users, work_orders CASCADE;

-- Add predefined maintenance users and admin
INSERT INTO users (first_name, password, role) VALUES
  ('Admin', 'admin123', 'manager'),
  ('Johnny', 'password123', 'maintenance'),
  ('Tanner', 'password123', 'maintenance'),
  ('Ed', 'password123', 'maintenance'),
  ('Will', 'password123', 'maintenance'),
  ('Tim', 'password123', 'maintenance'),
  ('Brian', 'password123', 'maintenance'),
  ('Danny', 'password123', 'maintenance'),
  ('Scott', 'password123', 'maintenance'),
  ('Tommy', 'password123', 'maintenance');