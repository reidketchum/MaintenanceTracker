/*
  # Fix function parameter ambiguity

  1. Changes
    - Drop existing get_maintenance_stats function
    - Create new version with unambiguous parameter order
    - Add parameter descriptions in function definition
*/

-- Drop existing function (both versions if they exist)
DROP FUNCTION IF EXISTS get_maintenance_stats(UUID, TIMESTAMPTZ);
DROP FUNCTION IF EXISTS get_maintenance_stats(TIMESTAMPTZ, UUID);

-- Create new function with clear parameter order
CREATE OR REPLACE FUNCTION get_maintenance_stats(
  p_start_date TIMESTAMPTZ DEFAULT NULL, -- Start date for filtering (NULL for all-time)
  p_line_id UUID DEFAULT NULL           -- Production line ID (NULL for all lines)
)
RETURNS TABLE (
  observations_count BIGINT,
  planned_count BIGINT,
  completed_count BIGINT
) 
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT
    (
      SELECT COUNT(*)::BIGINT
      FROM work_orders
      WHERE (p_line_id IS NULL OR line_id = p_line_id)
        AND status != 'completed'
        AND (p_start_date IS NULL OR created_at >= p_start_date)
    ) as observations_count,
    (
      SELECT COUNT(*)::BIGINT
      FROM planned_work
      WHERE (p_line_id IS NULL OR line_id = p_line_id)
        AND is_completed = false
        AND (p_start_date IS NULL OR created_at >= p_start_date)
    ) as planned_count,
    (
      SELECT COUNT(*)::BIGINT
      FROM work_completed
      WHERE (p_line_id IS NULL OR line_id = p_line_id)
        AND (p_start_date IS NULL OR completed_at >= p_start_date)
    ) as completed_count;
END;
$$;