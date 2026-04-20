/*
  # Add support for multiple images

  1. Changes
    - Modify tables to use text[] for image_urls instead of single image_url
    - Update existing tables:
      - observations
      - planned_work
      - work_completed

  2. Data Migration
    - Convert existing single image_url to array of image_urls
    - Preserve existing image data
*/

DO $$ 
BEGIN
  -- Add new image_urls column to observations
  ALTER TABLE observations 
  ADD COLUMN image_urls text[] DEFAULT '{}';

  -- Migrate existing image_url data
  UPDATE observations 
  SET image_urls = ARRAY[image_url]
  WHERE image_url IS NOT NULL;

  -- Add new image_urls column to planned_work
  ALTER TABLE planned_work 
  ADD COLUMN image_urls text[] DEFAULT '{}';

  -- Migrate existing image_url data
  UPDATE planned_work 
  SET image_urls = ARRAY[image_url]
  WHERE image_url IS NOT NULL;

  -- Add new image_urls column to work_completed
  ALTER TABLE work_completed 
  ADD COLUMN image_urls text[] DEFAULT '{}';

  -- Migrate existing image_url data
  UPDATE work_completed 
  SET image_urls = ARRAY[image_url]
  WHERE image_url IS NOT NULL;

  -- Drop old columns after migration
  ALTER TABLE observations DROP COLUMN image_url;
  ALTER TABLE planned_work DROP COLUMN image_url;
  ALTER TABLE work_completed DROP COLUMN image_url;
END $$;