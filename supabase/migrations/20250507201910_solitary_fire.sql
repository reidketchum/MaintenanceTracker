/*
  # Add Row Level Security Policies

  1. Security Changes
    - Enable RLS on work_orders table
    - Add policies for:
      - Managers can view all work orders
      - Maintenance staff can view work orders assigned to them
      - Anyone can create work orders
      - Managers can update any work order
      - Maintenance staff can update work orders assigned to them
      - Managers can delete work orders
*/

-- Enable RLS
ALTER TABLE work_orders ENABLE ROW LEVEL SECURITY;

-- Policy for managers to view all work orders
CREATE POLICY "Managers can view all work orders"
ON work_orders
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid()
    AND users.role = 'manager'
  )
);

-- Policy for maintenance staff to view their assigned work orders
CREATE POLICY "Maintenance staff can view assigned work orders"
ON work_orders
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid()
    AND users.role = 'maintenance'
    AND (work_orders.assigned_to = users.id)
  )
);

-- Policy for creating work orders (anyone authenticated can create)
CREATE POLICY "Anyone can create work orders"
ON work_orders
FOR INSERT
TO authenticated
WITH CHECK (true);

-- Policy for managers to update any work order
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

-- Policy for maintenance staff to update their assigned work orders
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

-- Policy for managers to delete work orders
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