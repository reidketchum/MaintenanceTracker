/*
  # Add index for work orders performance

  1. Changes
    - Add index on created_at column for work_orders table to improve query performance
    - Index is created in descending order to match our common query pattern
    
  2. Notes
    - This will improve performance of queries that sort by created_at
    - No data modification, only adding an index
*/

CREATE INDEX IF NOT EXISTS work_orders_created_at_idx 
ON public.work_orders (created_at DESC);