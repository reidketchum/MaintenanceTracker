/*
  # Add indexes and fix work order queries
  
  1. Changes
    - Add index on assigned_to and status columns for better query performance
    - Add index on created_at for sorting optimization
    
  2. Notes
    - These indexes will improve performance of filtered queries
    - Helps with realtime subscription filtering
*/

-- Add combined index for assigned work orders
CREATE INDEX IF NOT EXISTS work_orders_assigned_status_idx 
ON work_orders (assigned_to, status);

-- Add index for sorting by created_at
CREATE INDEX IF NOT EXISTS work_orders_created_at_idx 
ON work_orders (created_at DESC);

-- Add index for status filtering
CREATE INDEX IF NOT EXISTS work_orders_status_idx
ON work_orders (status);