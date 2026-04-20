/*
  # Fix maintenance stats counting

  1. Changes
    - Replace the existing get_maintenance_stats function with a corrected version
    - Use subqueries instead of joins to prevent duplicate counting
    - Add proper filtering for each count type
    - Ensure consistent date range handling

  2. Implementation Details
    - Each metric (observations, planned work, completed work) is calculated independently
    - Proper handling of line_id filtering
    - Consistent date range application
*/

-- Drop the existing function
DROP FUNCTION IF EXISTS get_maintenance_stats(timestamptz, uuid);

-- Create the improved function
CREATE OR REPLACE FUNCTION get_maintenance_stats(
  p_start_date timestamptz,
  p_line_id uuid DEFAULT NULL
)
RETURNS TABLE (
  observations_count bigint,
  planned_count bigint,
  completed_count bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    -- Count open observations
    (
      SELECT COUNT(*)::bigint
      FROM observations o
      WHERE (p_line_id IS NULL OR o.line_id = p_line_id)
        AND o.is_completed = false
        AND o.created_at >= p_start_date
    ) as observations_count,
    
    -- Count pending planned work
    (
      SELECT COUNT(*)::bigint
      FROM planned_work pw
      WHERE (p_line_id IS NULL OR pw.line_id = p_line_id)
        AND pw.is_completed = false
        AND pw.created_at >= p_start_date
    ) as planned_count,
    
    -- Count completed work
    (
      SELECT COUNT(*)::bigint
      FROM work_completed wc
      WHERE (p_line_id IS NULL OR wc.line_id = p_line_id)
        AND wc.completed_at >= p_start_date
    ) as completed_count;
$$;