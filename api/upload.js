/**
 * =============================================================================
 * VIDEO UPLOAD API - Direct Vercel Blob Storage
 * =============================================================================
 * Handles video uploads to Vercel Blob storage for permanent hosting.
 *
 * POST /api/upload - Upload video by source URL (for URL migration)
 *   Body: { source_url: "https://...", filename: "video.mp4" }
 *
 * Environment Variables:
 * - BLOB_READ_WRITE_TOKEN: Vercel Blob token (auto-provided by Vercel)
 * - VIDEO_PREVIEW_API_KEY: API key for authentication
 *
 * Author: Barrios A2I | Version: 1.1.0 | January 2026
 * =============================================================================
 */

import { put } from '@vercel/blob';

// API key for authentication
const API_KEY = process.env.VIDEO_PREVIEW_API_KEY || '';

/**
 * Validate API key from Authorization header
 */
function validateApiKey(req) {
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
 * Generate unique filename with timestamp
 */
function generateFilename(originalName) {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  const safeName = (originalName || 'video.mp4')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .substring(0, 50);

  return `commercials/${timestamp}_${random}_${safeName}`;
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
  // GET - Health check / info endpoint
  // ==========================================================================
  if (req.method === 'GET') {
    res.status(200).json({
      service: 'video-upload',
      version: '1.1.0',
      description: 'Upload videos by providing a source URL to migrate to Vercel Blob',
      usage: {
        method: 'POST',
        body: {
          source_url: 'URL of video to migrate',
          filename: 'Optional filename for the blob'
        }
      }
    });
    return;
  }

  // ==========================================================================
  // POST - Upload video from source URL to Vercel Blob
  // ==========================================================================
  if (req.method === 'POST') {
    // Validate API key
    if (!validateApiKey(req)) {
      res.status(401).json({ error: 'Unauthorized - Invalid or missing API key' });
      return;
    }

    try {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;

      // If this is a direct URL registration (already on permanent storage)
      if (body.url && !body.source_url) {
        res.status(200).json({
          success: true,
          url: body.url,
          action: 'registered',
          message: 'URL registered directly (no migration needed)'
        });
        return;
      }

      // Handle blob upload via source URL
      if (body.source_url) {
        const sourceUrl = body.source_url;
        const filename = body.filename || sourceUrl.split('/').pop() || 'video.mp4';

        console.log(`Fetching video from: ${sourceUrl}`);

        const videoResponse = await fetch(sourceUrl);
        if (!videoResponse.ok) {
          res.status(400).json({
            error: 'Failed to fetch source video',
            status: videoResponse.status,
            statusText: videoResponse.statusText
          });
          return;
        }

        const videoBuffer = await videoResponse.arrayBuffer();
        const blobPath = generateFilename(filename);

        console.log(`Uploading to Blob: ${blobPath} (${videoBuffer.byteLength} bytes)`);

        const blob = await put(blobPath, videoBuffer, {
          access: 'public',
          contentType: 'video/mp4'
        });

        console.log(`Upload complete: ${blob.url}`);

        res.status(200).json({
          success: true,
          url: blob.url,
          pathname: blob.pathname,
          size: videoBuffer.byteLength,
          source_url: sourceUrl,
          action: 'uploaded'
        });
        return;
      }

      res.status(400).json({
        error: 'Missing required field',
        details: 'Provide either "source_url" to migrate a video, or "url" to register an existing URL'
      });
      return;

    } catch (error) {
      console.error('Error processing upload:', error);
      res.status(500).json({
        error: 'Upload failed',
        details: error.message
      });
      return;
    }
  }

  // ==========================================================================
  // Method not allowed
  // ==========================================================================
  res.status(405).json({ error: 'Method not allowed' });
}
