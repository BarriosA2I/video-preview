/**
 * =============================================================================
 * RAGNAROK PUBLISH API - Pipeline Integration Endpoint
 * =============================================================================
 * Receives completed commercials from RAGNAROK pipeline and publishes to gallery.
 *
 * POST /api/ragnarok/publish
 * - Accepts video URL (catbox or blob) + metadata
 * - If catbox URL: downloads and re-uploads to Vercel Blob for permanent storage
 * - Saves metadata to Supabase
 * - Returns gallery URL for review
 *
 * Environment Variables:
 * - BLOB_READ_WRITE_TOKEN: Vercel Blob token
 * - RAGNAROK_API_KEY: API key for RAGNAROK pipeline auth
 * - SUPABASE_URL: Supabase project URL
 * - SUPABASE_KEY: Supabase anon key
 *
 * Author: Barrios A2I | Version: 1.0.0 | January 2026
 * =============================================================================
 */

import { put } from '@vercel/blob';
import { createClient } from '@supabase/supabase-js';

// Supabase client
const supabaseUrl = process.env.SUPABASE_URL || 'https://uorvfbmjsuokmmmqszlk.supabase.co';
const supabaseKey = process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || '';
const supabase = supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

// RAGNAROK API key for authentication
const RAGNAROK_API_KEY = process.env.RAGNAROK_API_KEY || process.env.VIDEO_PREVIEW_API_KEY || '';

// Ephemeral URL domains that need re-uploading to Blob
const EPHEMERAL_DOMAINS = ['files.catbox.moe', 'litter.catbox.moe', 'catbox.moe'];

/**
 * Validate RAGNAROK API key from Authorization header
 */
function validateApiKey(req) {
  if (!RAGNAROK_API_KEY) {
    console.warn('RAGNAROK_API_KEY not set - API is open');
    return true;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader) return false;

  const [type, token] = authHeader.split(' ');
  if (type !== 'Bearer') return false;

  return token === RAGNAROK_API_KEY;
}

/**
 * Check if URL is from ephemeral domain (needs re-upload)
 */
function isEphemeralUrl(url) {
  try {
    const parsed = new URL(url);
    return EPHEMERAL_DOMAINS.some(d => parsed.hostname.endsWith(d));
  } catch {
    return false;
  }
}

/**
 * Generate unique filename with timestamp
 */
function generateFilename(title) {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  const safeName = (title || 'commercial')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .substring(0, 40);

  return `ragnarok/${timestamp}_${random}_${safeName}.mp4`;
}

/**
 * Generate URL-safe ID from title
 */
function generateId(title, existingIds = []) {
  let baseId = (title || 'commercial')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .substring(0, 50);

  let id = baseId;
  let counter = 1;
  while (existingIds.includes(id)) {
    id = `${baseId}_${counter}`;
    counter++;
  }

  return id || `video_${Date.now()}`;
}

/**
 * Download video from URL and upload to Vercel Blob
 */
async function migrateToBlob(sourceUrl, title) {
  console.log(`Migrating video from ${sourceUrl} to Blob...`);

  // Download video
  const response = await fetch(sourceUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch video: ${response.status} ${response.statusText}`);
  }

  const videoBuffer = await response.arrayBuffer();
  const blobPath = generateFilename(title);

  console.log(`Uploading to Blob: ${blobPath} (${videoBuffer.byteLength} bytes)`);

  // Upload to Vercel Blob
  const blob = await put(blobPath, videoBuffer, {
    access: 'public',
    contentType: 'video/mp4'
  });

  console.log(`Migration complete: ${blob.url}`);
  return blob.url;
}

/**
 * Save video to Supabase
 */
async function saveToSupabase(video) {
  if (!supabase) {
    console.error('Supabase not configured');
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
        source: 'ragnarok',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });

    if (error) {
      console.error('Supabase write error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Supabase exception:', err);
    return false;
  }
}

/**
 * Get existing video IDs from Supabase
 */
async function getExistingIds() {
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from('videos')
      .select('id');

    if (error || !data) return [];
    return data.map(v => v.id);
  } catch {
    return [];
  }
}

/**
 * Main API handler
 */
export default async function handler(req, res) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  // Handle preflight
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  // Only allow POST
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  // Validate API key
  if (!validateApiKey(req)) {
    res.status(401).json({ error: 'Unauthorized - Invalid or missing RAGNAROK API key' });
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
    if (!body.video_url && !body.url) {
      res.status(400).json({ error: 'Missing required field: video_url or url' });
      return;
    }

    const sourceUrl = body.video_url || body.url;
    const title = body.title || 'RAGNAROK Commercial';

    // Determine final URL - migrate ephemeral URLs to Blob
    let finalUrl = sourceUrl;
    let migrated = false;

    if (isEphemeralUrl(sourceUrl)) {
      try {
        finalUrl = await migrateToBlob(sourceUrl, title);
        migrated = true;
        console.log(`Migrated from catbox to Blob: ${finalUrl}`);
      } catch (migrationError) {
        console.error('Migration failed:', migrationError);
        // Fall back to original URL if migration fails
        console.warn(`Using original URL (may expire): ${sourceUrl}`);
      }
    }

    // Get existing IDs to ensure uniqueness
    const existingIds = await getExistingIds();

    // Create video record
    const video = {
      id: body.id || generateId(title, existingIds),
      title: title,
      description: body.description || 'AI-generated commercial by RAGNAROK pipeline',
      url: finalUrl,
      thumbnail: body.thumbnail || null,
      duration: body.duration || '0:30',
      tags: body.tags || ['commercial', 'ragnarok'],
      business_name: body.business_name || '',
      industry: body.industry || ''
    };

    // Save to Supabase
    const saved = await saveToSupabase(video);
    if (!saved) {
      res.status(500).json({ error: 'Failed to save video to database' });
      return;
    }

    console.log(`Published to gallery: ${video.id} - ${video.title}`);

    // Return success with gallery URL
    res.status(201).json({
      success: true,
      video_id: video.id,
      blob_url: finalUrl,
      original_url: migrated ? sourceUrl : null,
      migrated: migrated,
      gallery_url: `https://video-preview-theta.vercel.app/gallery.html#${video.id}`,
      preview_url: `https://video-preview-theta.vercel.app/?v=${encodeURIComponent(finalUrl)}`,
      video: video
    });

  } catch (error) {
    console.error('Error publishing video:', error);
    res.status(500).json({
      error: 'Failed to publish video',
      details: error.message
    });
  }
}
