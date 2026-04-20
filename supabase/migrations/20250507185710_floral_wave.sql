/*
  # Enhance work orders and add user management
  
  1. New Types
    - Priority levels for work orders
    - User roles for authentication
    - Work order status tracking
  
  2. New Tables
    - `users` table for maintenance staff and managers
    
  3. Changes to Existing Tables
    - Rename observations to work_orders
    - Add new fields to work_orders:
      - machine (text)
      - priority (enum)
      - submitter (uuid, references users)
      - assigned_to (uuid, references users)
      - status (enum)
*/

-- Create enum types
CREATE TYPE work_order_priority AS ENUM ('urgent', 'convenient', 'week');
CREATE TYPE work_order_status AS ENUM ('open', 'assigned', 'in_progress', 'completed');
CREATE TYPE user_role AS ENUM ('maintenance', 'manager');

-- Create users table
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  password text NOT NULL,
  role user_role NOT NULL,
  created_at timestamptz DEFAULT now()
);

-- Rename observations table to work_orders
ALTER TABLE observations RENAME TO work_orders;

-- Add new columns to work_orders
ALTER TABLE work_orders
  ADD COLUMN machine text,
  ADD COLUMN priority work_order_priority DEFAULT 'convenient',
  ADD COLUMN submitter uuid REFERENCES users(id),
  ADD COLUMN assigned_to uuid REFERENCES users(id),
  ADD COLUMN status work_order_status DEFAULT 'open';

-- Create index for faster lookups
CREATE INDEX work_orders_assigned_to_idx ON work_orders(assigned_to);
CREATE INDEX work_orders_submitter_idx ON work_orders(submitter);

-- Add some initial users for testing
INSERT INTO users (first_name, password, role) VALUES
  ('Manager', 'manager123', 'manager'),
  ('John', 'john123', 'maintenance'),
  ('Sarah', 'sarah123', 'maintenance'),
  ('Mike', 'mike123', 'maintenance');