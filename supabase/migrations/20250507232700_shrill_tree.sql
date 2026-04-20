/*
  # Add awaiting_review status to work orders
  
  1. Changes
    - Add new status value to work_order_status enum
    - Place it between in_progress and completed
*/

-- Add new status to the enum
ALTER TYPE work_order_status ADD VALUE IF NOT EXISTS 'awaiting_review' AFTER 'in_progress';