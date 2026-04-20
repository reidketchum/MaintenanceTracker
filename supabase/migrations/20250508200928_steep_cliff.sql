/*
  # Add Other line to production_lines table
  
  1. Changes
    - Add a new line called "Other" to the production_lines table
    - This will be used for work orders in non-production areas
    
  2. Notes
    - Ensures the line exists for proper work order creation
    - Allows tracking maintenance work in areas like parking lots, break rooms, etc.
*/

-- Insert the Other line if it doesn't exist
INSERT INTO production_lines (name)
SELECT 'Other'
WHERE NOT EXISTS (
  SELECT 1 FROM production_lines WHERE name = 'Other'
);