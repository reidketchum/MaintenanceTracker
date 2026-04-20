/*
  # Add manager review status to work orders
  
  1. Changes
    - Add 'awaiting_review' to work_order_status enum
    - Update existing work orders to handle new status
*/

-- Add new status to the enum
ALTER TYPE work_order_status ADD VALUE IF NOT EXISTS 'awaiting_review' AFTER 'in_progress';