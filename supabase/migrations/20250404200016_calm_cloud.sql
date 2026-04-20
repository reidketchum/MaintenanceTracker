/*
  # Create initial database schema

  1. New Tables
    - `production_lines`
      - `id` (uuid, primary key)
      - `name` (text, not null)
    - `observations`
      - `id` (uuid, primary key)
      - `created_at` (timestamptz, default now())
      - `line_id` (uuid, foreign key to production_lines.id)
      - `description` (text, not null)
      - `image_url` (text, nullable)
      - `is_completed` (boolean, default false)
    - `planned_work`
      - `id` (uuid, primary key)
      - `created_at` (timestamptz, default now())
      - `line_id` (uuid, foreign key to production_lines.id)
      - `description` (text, not null)
      - `image_url` (text, nullable)
      - `is_completed` (boolean, default false)
      - `completed_at` (timestamptz, nullable)
    - `work_completed`
      - `id` (uuid, primary key)
      - `created_at` (timestamptz, default now())
      - `completed_at` (timestamptz, not null)
      - `line_id` (uuid, foreign key to production_lines.id)
      - `description` (text, not null)
      - `image_url` (text, nullable)
  
  2. Security
    - No row level security (as per requirements)
    - Public access for all tables
*/

-- Create production_lines table
CREATE TABLE IF NOT EXISTS production_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL
);

-- Create observations table
CREATE TABLE IF NOT EXISTS observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz DEFAULT now(),
  line_id uuid REFERENCES production_lines(id) NOT NULL,
  description text NOT NULL,
  image_url text,
  is_completed boolean DEFAULT false
);

-- Create planned_work table
CREATE TABLE IF NOT EXISTS planned_work (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz DEFAULT now(),
  line_id uuid REFERENCES production_lines(id) NOT NULL,
  description text NOT NULL,
  image_url text,
  is_completed boolean DEFAULT false,
  completed_at timestamptz
);

-- Create work_completed table
CREATE TABLE IF NOT EXISTS work_completed (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz DEFAULT now(),
  completed_at timestamptz NOT NULL,
  line_id uuid REFERENCES production_lines(id) NOT NULL,
  description text NOT NULL,
  image_url text
);

-- Seed production lines
INSERT INTO production_lines (name)
VALUES 
  ('F1'),
  ('F2'),
  ('F3/4'),
  ('F5'),
  ('F6'),
  ('F8'),
  ('F9'),
  ('F10'),
  ('B1'),
  ('B2'),
  ('B3');

-- Setup storage for images
INSERT INTO storage.buckets (id, name, public)
VALUES ('maintenance-images', 'maintenance-images', true);

-- Set up storage policy to allow public access
CREATE POLICY "Public Access"
  ON storage.objects FOR ALL
  TO public
  USING (bucket_id = 'maintenance-images');