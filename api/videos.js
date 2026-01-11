/**
 * =============================================================================
 * VIDEO PREVIEW API - Add/Update Videos
 * =============================================================================
 * Receives published commercials from GENESIS and stores in Supabase.
 *
 * POST /api/videos - Add a new video to the gallery
 * GET  /api/videos - List all videos
 *
 * Environment Variables:
 * - SUPABASE_URL: Supabase project URL
 * - SUPABASE_KEY: Supabase anon key
 * - VIDEO_PREVIEW_API_KEY: (optional) API key for POST requests
 *
 * Author: Barrios A2I | Version: 2.0.0 | January 2026
 * =============================================================================
 */

import { createClient } from '@supabase/supabase-js';

// Supabase client
const supabaseUrl = process.env.SUPABASE_URL || 'https://vdzvywmmtjvdxscwjppp.supabase.co';
const supabaseKey = process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || '';
const supabase = supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

// API key for authentication (set in Vercel environment)
const API_KEY = process.env.VIDEO_PREVIEW_API_KEY || '';

// Fallback: Load from videos.json if Supabase not configured
let fallbackVideos = null;

/**
 * Validate API key from Authorization header
 */
function validateApiKey(req) {
  // In development, skip validation if no key is set
  if (!API_KEY) {
    console.warn('VIDEO_PREVIEW_API_KEY not set - API is open');
    return true;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader) return false;

  const [type, token] = authHeader.split(' ');
  if (type !== 'Bearer') return false;

  return token === API_KEY;
}

/**
 * Read videos from Supabase or fallback
 */
async function readVideos() {
  // Try Supabase first
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('videos')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        return {
          videos: data.map(v => ({
            id: v.id,
            title: v.title,
            description: v.description,
            url: v.url,
            thumbnail: v.thumbnail,
            duration: v.duration,
            created: v.created_at?.split('T')[0],
            tags: v.tags || ['commercial'],
            business_name: v.business_name,
            industry: v.industry
          })),
          updated: new Date().toISOString()
        };
      }
      console.warn('Supabase read error:', error);
    } catch (err) {
      console.error('Supabase connection error:', err);
    }
  }

  // Fallback: Use static videos from initial deploy
  if (fallbackVideos) {
    return fallbackVideos;
  }

  // Try to import the static JSON
  try {
    const response = await fetch('https://video-preview-theta.vercel.app/videos.json');
    if (response.ok) {
      fallbackVideos = await response.json();
      return fallbackVideos;
    }
  } catch (e) {
    console.warn('Could not load fallback videos.json');
  }

  return { videos: [], updated: new Date().toISOString() };
}

/**
 * Write video to Supabase
 */
async function writeVideo(video) {
  if (!supabase) {
    console.error('Supabase not configured - cannot save video');
    return false;
  }

  try {
    const { error } = await supabase
      .from('videos')
      .upsert({
        id: video.id,
        title: video.title,
        description: video.description,
        url: video.url,
        thumbnail: video.thumbnail,
        duration: video.duration,
        tags: video.tags,
        business_name: video.business_name,
        industry: video.industry,
        created_at: video.created ? `${video.created}T00:00:00Z` : new Date().toISOString(),
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });

    if (error) {
      console.error('Supabase write error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Supabase write exception:', err);
    return false;
  }
}

/**
 * Generate a URL-safe ID from title
 */
function generateId(title, existingIds = []) {
  let baseId = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .substring(0, 50);

  // Ensure uniqueness
  let id = baseId;
  let counter = 1;
  while (existingIds.includes(id)) {
    id = `${baseId}_${counter}`;
    counter++;
  }

  return id || `video_${Date.now()}`;
}

/**
 * Main API handler
 */
export default async function handler(req, res) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  // Handle preflight
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  // ==========================================================================
  // GET - List all videos
  // ==========================================================================
  if (req.method === 'GET') {
    const data = await readVideos();
    res.status(200).json(data);
    return;
  }

  // ==========================================================================
  // POST - Add a new video
  // ==========================================================================
  if (req.method === 'POST') {
    // Validate API key
    if (!validateApiKey(req)) {
      res.status(401).json({ error: 'Unauthorized - Invalid or missing API key' });
      return;
    }

    // Check Supabase is configured
    if (!supabase) {
      res.status(503).json({
        error: 'Storage not configured',
        details: 'SUPABASE_URL and SUPABASE_KEY environment variables are required'
      });
      return;
    }

    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;

      // Validate required fields
      if (!body.url) {
        res.status(400).json({ error: 'Missing required field: url' });
        return;
      }

      // Read existing videos to check for duplicates
      const data = await readVideos();
      const existingIds = data.videos.map(v => v.id);

      // Check if video with same URL already exists
      const existingVideo = data.videos.find(v => v.url === body.url);
      if (existingVideo) {
        // Update existing video
        const updatedVideo = {
          ...existingVideo,
          title: body.title || existingVideo.title,
          description: body.description || existingVideo.description,
          thumbnail: body.thumbnail || existingVideo.thumbnail,
          duration: body.duration || existingVideo.duration,
          tags: body.tags || existingVideo.tags,
          business_name: body.business_name || existingVideo.business_name,
          industry: body.industry || existingVideo.industry
        };

        const success = await writeVideo(updatedVideo);
        if (!success) {
          res.status(500).json({ error: 'Failed to save video' });
          return;
        }

        res.status(200).json({
          success: true,
          action: 'updated',
          video: updatedVideo,
          gallery_url: `/gallery.html#${updatedVideo.id}`
        });
        return;
      }

      // Create new video entry
      const newVideo = {
        id: body.id || generateId(body.title || 'commercial', existingIds),
        title: body.title || 'Untitled Commercial',
        description: body.description || 'AI-generated commercial',
        url: body.url,
        thumbnail: body.thumbnail || null,
        duration: body.duration || '0:30',
        created: body.created || new Date().toISOString().split('T')[0],
        tags: body.tags || ['commercial'],
        business_name: body.business_name || '',
        industry: body.industry || ''
      };

      const success = await writeVideo(newVideo);
      if (!success) {
        res.status(500).json({ error: 'Failed to save video' });
        return;
      }

      console.log(`Added video: ${newVideo.id} - ${newVideo.title}`);

      res.status(201).json({
        success: true,
        action: 'created',
        video: newVideo,
        gallery_url: `/gallery.html#${newVideo.id}`
      });
      return;

    } catch (error) {
      console.error('Error processing video:', error);
      res.status(500).json({ error: 'Internal server error', details: error.message });
      return;
    }
  }

  // ==========================================================================
  // Method not allowed
  // ==========================================================================
  res.status(405).json({ error: 'Method not allowed' });
}
