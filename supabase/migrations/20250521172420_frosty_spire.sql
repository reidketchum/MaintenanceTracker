/*
  # Add user deactivation functionality
  
  1. Changes
    - Add is_active column to users table
    - Set default value to true for new users
    - Update existing users to be active
    - Add RLS policies to prevent deactivated users from accessing data
*/

-- Add is_active column to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;

-- Update existing users to be active
UPDATE users SET is_active = true WHERE is_active IS NULL;

-- Update RLS policies to check for active status
CREATE POLICY "Maintenance staff can only view assigned work orders when active"
  ON work_orders
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.role = 'maintenance'
      AND users.is_active = true
      AND work_orders.assigned_to = users.id
    )
  );

CREATE POLICY "Maintenance staff can only update assigned work orders when active"
  ON work_orders
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.role = 'maintenance'
      AND users.is_active = true
      AND work_orders.assigned_to = users.id
    )
  );