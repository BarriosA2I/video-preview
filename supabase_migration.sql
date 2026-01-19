-- =============================================================================
-- VIDEO PREVIEW - Supabase Migration
-- =============================================================================
-- Run this in Supabase SQL Editor to create the videos table
-- https://supabase.com/dashboard/project/vdzvywmmtjvdxscwjppp/sql
-- =============================================================================

-- Create the videos table
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT 'Untitled Commercial',
  description TEXT DEFAULT 'AI-generated commercial',
  url TEXT NOT NULL,
  thumbnail TEXT,
  duration TEXT DEFAULT '0:30',
  tags TEXT[] DEFAULT ARRAY['commercial'],
  business_name TEXT DEFAULT '',
  industry TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_videos_created_at ON videos(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_videos_url ON videos(url);

-- Enable Row Level Security (RLS)
ALTER TABLE videos ENABLE ROW LEVEL SECURITY;

-- Policy: Allow anonymous read access
CREATE POLICY "Allow anonymous read" ON videos
  FOR SELECT USING (true);

-- Policy: Allow inserts/updates with anon key (for API)
CREATE POLICY "Allow anonymous insert" ON videos
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Allow anonymous update" ON videos
  FOR UPDATE USING (true) WITH CHECK (true);

-- Policy: Allow anonymous delete access (for cleanup)
CREATE POLICY "Allow anonymous delete" ON videos
  FOR DELETE USING (true);

-- Migrate existing videos from JSON (optional - run once)
-- You can manually insert existing videos or use the sync script
