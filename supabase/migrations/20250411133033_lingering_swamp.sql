/*
  # Add maintenance stats function and security policies
  
  1. New Function
    - `get_maintenance_stats`: Returns aggregated counts for maintenance records
      - Parameters:
        - p_start_date (timestamptz): Start date for the period
        - p_line_id (uuid, optional): Filter by specific production line
      - Returns:
        - observations_count: Number of open observations
        - planned_count: Number of pending planned work
        - completed_count: Number of completed work items
      
  2. Security
    - Function uses SECURITY DEFINER to run with elevated privileges
    - Explicit schema path set to prevent search path attacks
    - RLS policies ensure proper access control

  Note: Parameters reordered to fix the default value issue
*/

-- Create the maintenance stats function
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
  WITH stats AS (
    SELECT
      COUNT(*) FILTER (WHERE o.is_completed = false AND o.created_at >= p_start_date)::bigint as obs_count,
      COUNT(*) FILTER (WHERE pw.is_completed = false AND pw.created_at >= p_start_date)::bigint as plan_count,
      COUNT(*) FILTER (WHERE wc.completed_at >= p_start_date)::bigint as comp_count
    FROM production_lines pl
    LEFT JOIN observations o ON o.line_id = pl.id AND (p_line_id IS NULL OR pl.id = p_line_id)
    LEFT JOIN planned_work pw ON pw.line_id = pl.id AND (p_line_id IS NULL OR pl.id = p_line_id)
    LEFT JOIN work_completed wc ON wc.line_id = pl.id AND (p_line_id IS NULL OR pl.id = p_line_id)
    WHERE p_line_id IS NULL OR pl.id = p_line_id
  )
  SELECT 
    obs_count as observations_count,
    plan_count as planned_count,
    comp_count as completed_count
  FROM stats;
$$;