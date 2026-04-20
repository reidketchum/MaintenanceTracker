/*
  # Fix work orders RLS policies

  1. Changes
    - Drop existing INSERT policy that's not working correctly
    - Add new INSERT policy with proper security checks
    - Ensure authenticated users can create work orders with themselves as submitter

  2. Security
    - Allow authenticated users to create work orders
    - Ensure users can only set themselves as submitter
    - Maintain existing policies for other operations
*/

-- Drop the existing INSERT policy
DROP POLICY IF EXISTS "Anyone can create work orders" ON work_orders;

-- Create new INSERT policy with proper security checks
CREATE POLICY "Users can create work orders" 
ON work_orders
FOR INSERT 
TO authenticated
WITH CHECK (
  -- Ensure the submitter matches the authenticated user's ID
  auth.uid() = submitter
);