/*
  # Fix Work Orders RLS Policies

  1. Changes
    - Fix the SELECT policy to allow authenticated users to view work orders
    - Update INSERT policy to ensure proper authorization
    - Ensure RLS is enabled on the table
  
  2. Security
    - Maintains existing role-based access control
    - Ensures proper authentication checks
*/

-- Drop existing policies to recreate them properly
DROP POLICY IF EXISTS "anyone can view all work orders" ON work_orders;
DROP POLICY IF EXISTS "Users can create work orders" ON work_orders;
DROP POLICY IF EXISTS "Maintenance staff can view assigned work orders" ON work_orders;
DROP POLICY IF EXISTS "Maintenance staff can update assigned work orders" ON work_orders;
DROP POLICY IF EXISTS "Managers can update any work order" ON work_orders;
DROP POLICY IF EXISTS "Managers can delete work orders" ON work_orders;

-- Enable RLS
ALTER TABLE work_orders ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to view all work orders
CREATE POLICY "Users can view all work orders"
ON work_orders
FOR SELECT
TO authenticated
USING (true);

-- Allow authenticated users to create work orders
CREATE POLICY "Users can create work orders"
ON work_orders
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = submitter
);

-- Allow maintenance staff to update their assigned work orders
CREATE POLICY "Maintenance staff can update assigned work orders"
ON work_orders
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid()
    AND users.role = 'maintenance'
    AND work_orders.assigned_to = users.id
  )
);

-- Allow managers to update any work order
CREATE POLICY "Managers can update any work order"
ON work_orders
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid()
    AND users.role = 'manager'
  )
);

-- Allow managers to delete work orders
CREATE POLICY "Managers can delete work orders"
ON work_orders
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid()
    AND users.role = 'manager'
  )
);