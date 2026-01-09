/**
 * =============================================================================
 * VIDEO PREVIEW API - Add/Update Videos
 * =============================================================================
 * Receives published commercials from GENESIS and updates videos.json
 *
 * POST /api/videos - Add a new video to the gallery
 * GET  /api/videos - List all videos
 *
 * Security: Validates API key from Authorization header
 *
 * Author: Barrios A2I | Version: 1.0.0 | January 2026
 * =============================================================================
 */

import { promises as fs } from 'fs';
import path from 'path';

// Path to videos.json (relative to project root)
const VIDEOS_FILE = path.join(process.cwd(), 'videos.json');

// API key for authentication (set in Vercel environment)
const API_KEY = process.env.VIDEO_PREVIEW_API_KEY || '';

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
 * Read videos from JSON file
 */
async function readVideos() {
  try {
    const data = await fs.readFile(VIDEOS_FILE, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading videos.json:', error);
    return { videos: [], updated: new Date().toISOString() };
  }
}

/**
 * Write videos to JSON file
 */
async function writeVideos(data) {
  try {
    data.updated = new Date().toISOString();
    await fs.writeFile(VIDEOS_FILE, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('Error writing videos.json:', error);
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

  return id;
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

    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;

      // Validate required fields
      if (!body.url) {
        res.status(400).json({ error: 'Missing required field: url' });
        return;
      }

      // Read existing videos
      const data = await readVideos();
      const existingIds = data.videos.map(v => v.id);

      // Check if video with same URL already exists
      const existingVideo = data.videos.find(v => v.url === body.url);
      if (existingVideo) {
        // Update existing video
        Object.assign(existingVideo, {
          title: body.title || existingVideo.title,
          description: body.description || existingVideo.description,
          thumbnail: body.thumbnail || existingVideo.thumbnail,
          duration: body.duration || existingVideo.duration,
          tags: body.tags || existingVideo.tags,
          business_name: body.business_name || existingVideo.business_name,
          industry: body.industry || existingVideo.industry,
          updated: new Date().toISOString().split('T')[0]
        });

        // Save
        const success = await writeVideos(data);
        if (!success) {
          res.status(500).json({ error: 'Failed to save video' });
          return;
        }

        res.status(200).json({
          success: true,
          action: 'updated',
          video: existingVideo,
          gallery_url: `/gallery.html#${existingVideo.id}`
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
        // Additional metadata
        business_name: body.business_name || '',
        industry: body.industry || ''
      };

      // Add to beginning of array (newest first)
      data.videos.unshift(newVideo);

      // Save
      const success = await writeVideos(data);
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
