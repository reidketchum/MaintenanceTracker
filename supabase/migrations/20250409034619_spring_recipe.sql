/*
  # Add image_url column to planned_work table

  1. Changes
    - Add `image_url` column to `planned_work` table
    - Update the `image_urls` array column to be nullable
      (since we're transitioning to using a single image URL)

  Note: We're keeping the existing `image_urls` array column temporarily
  to ensure backward compatibility and allow for data migration if needed.
*/

DO $$ 
BEGIN
  -- Add image_url column if it doesn't exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'planned_work' AND column_name = 'image_url'
  ) THEN
    ALTER TABLE planned_work ADD COLUMN image_url text;
  END IF;

  -- Make image_urls nullable to support transition
  ALTER TABLE planned_work ALTER COLUMN image_urls DROP NOT NULL;
END $$;