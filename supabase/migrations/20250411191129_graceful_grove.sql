/*
  # Update maintenance stats function to support all-time stats
  
  1. Changes
    - Allow null start_date parameter for all-time stats
    - Optimize query performance with separate counts
    - Add parameter descriptions
*/

-- Drop the existing function
DROP FUNCTION IF EXISTS get_maintenance_stats(timestamptz, uuid);

-- Create the improved function
CREATE OR REPLACE FUNCTION get_maintenance_stats(
  p_start_date timestamptz DEFAULT NULL, -- NULL means all-time stats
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
        AND (p_start_date IS NULL OR o.created_at >= p_start_date)
    ) as observations_count,
    
    -- Count pending planned work
    (
      SELECT COUNT(*)::bigint
      FROM planned_work pw
      WHERE (p_line_id IS NULL OR pw.line_id = p_line_id)
        AND pw.is_completed = false
        AND (p_start_date IS NULL OR pw.created_at >= p_start_date)
    ) as planned_count,
    
    -- Count completed work
    (
      SELECT COUNT(*)::bigint
      FROM work_completed wc
      WHERE (p_line_id IS NULL OR wc.line_id = p_line_id)
        AND (p_start_date IS NULL OR wc.completed_at >= p_start_date)
    ) as completed_count;
$$;