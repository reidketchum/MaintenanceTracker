/*
  # Add maintenance stats function
  
  1. New Functions
    - `get_maintenance_stats`: A function that returns maintenance statistics for a given production line
      - Parameters:
        - p_line_id: UUID of the production line
        - p_start_date: Optional timestamp to filter records from
      - Returns:
        - observations_count: Number of open work orders
        - planned_count: Number of planned work items
        - completed_count: Number of completed work items

  2. Changes
    - Creates a new database function for fetching maintenance statistics
    - Function handles both time-windowed and all-time statistics
*/

CREATE OR REPLACE FUNCTION get_maintenance_stats(
  p_line_id UUID,
  p_start_date TIMESTAMPTZ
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
      WHERE line_id = p_line_id
        AND status != 'completed'
        AND (p_start_date IS NULL OR created_at >= p_start_date)
    ) as observations_count,
    (
      SELECT COUNT(*)::BIGINT
      FROM planned_work
      WHERE line_id = p_line_id
        AND is_completed = false
        AND (p_start_date IS NULL OR created_at >= p_start_date)
    ) as planned_count,
    (
      SELECT COUNT(*)::BIGINT
      FROM work_completed
      WHERE line_id = p_line_id
        AND (p_start_date IS NULL OR completed_at >= p_start_date)
    ) as completed_count;
END;
$$;