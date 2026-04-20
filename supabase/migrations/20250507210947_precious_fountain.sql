/*
  # Fix maintenance stats function

  1. Changes
    - Drop existing function if it exists
    - Recreate function with proper parameter handling
    - Add security definer for proper access control

  2. Function Details
    - Takes start date and line ID parameters
    - Returns counts for observations, planned work, and completed work
    - Handles NULL start date for all-time stats
*/

-- Drop existing function if it exists
DROP FUNCTION IF EXISTS get_maintenance_stats(timestamp with time zone, uuid);

-- Create new function with proper parameter handling
CREATE OR REPLACE FUNCTION get_maintenance_stats(
  p_start_date timestamp with time zone,
  p_line_id uuid
)
RETURNS TABLE (
  observations_count bigint,
  planned_count bigint,
  completed_count bigint
) 
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT
    (
      SELECT COUNT(*)::bigint
      FROM work_orders wo
      WHERE wo.line_id = p_line_id
      AND (p_start_date IS NULL OR wo.created_at >= p_start_date)
    ) as observations_count,
    (
      SELECT COUNT(*)::bigint
      FROM planned_work pw
      WHERE pw.line_id = p_line_id
      AND (p_start_date IS NULL OR pw.created_at >= p_start_date)
    ) as planned_count,
    (
      SELECT COUNT(*)::bigint
      FROM work_completed wc
      WHERE wc.line_id = p_line_id
      AND (p_start_date IS NULL OR wc.completed_at >= p_start_date)
    ) as completed_count;
END;
$$;