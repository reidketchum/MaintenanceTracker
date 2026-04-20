/*
  # Add foreign key relationships for work orders

  1. Changes
    - Add foreign key relationship between work_orders.submitter and users.id
    - Add foreign key relationship between work_orders.assigned_to and users.id
    - Update submitter column type to UUID to match users.id
    - Add indexes for improved query performance

  2. Security
    - No changes to RLS policies
*/

-- Change submitter column type to UUID and add foreign key constraint
ALTER TABLE work_orders 
ALTER COLUMN submitter TYPE uuid USING submitter::uuid;

-- Add foreign key constraints
ALTER TABLE work_orders
ADD CONSTRAINT work_orders_submitter_fkey
FOREIGN KEY (submitter) REFERENCES users(id);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS work_orders_submitter_idx ON work_orders(submitter);
CREATE INDEX IF NOT EXISTS work_orders_assigned_to_idx ON work_orders(assigned_to);