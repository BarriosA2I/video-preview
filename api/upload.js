/**
 * =============================================================================
 * VIDEO UPLOAD API - Direct Vercel Blob Storage
 * =============================================================================
 * Handles video uploads to Vercel Blob storage for permanent hosting.
 *
 * Two modes:
 * 1. GET  /api/upload?filename=xxx.mp4 - Get presigned upload URL (for >4.5MB)
 * 2. POST /api/upload - Direct upload (for <4.5MB files)
 *
 * Environment Variables:
 * - BLOB_READ_WRITE_TOKEN: Vercel Blob token (auto-provided by Vercel)
 * - VIDEO_PREVIEW_API_KEY: API key for authentication
 *
 * Author: Barrios A2I | Version: 1.0.0 | January 2026
 * =============================================================================
 */

import { put, handleUpload } from '@vercel/blob';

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
  const safeName = originalName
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
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-vercel-filename');

  // Handle preflight
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  // ==========================================================================
  // GET - Generate presigned upload URL (for client-side uploads >4.5MB)
  // ==========================================================================
  if (req.method === 'GET') {
    // Validate API key
    if (!validateApiKey(req)) {
      res.status(401).json({ error: 'Unauthorized - Invalid or missing API key' });
      return;
    }

    const filename = req.query.filename;
    if (!filename) {
      res.status(400).json({ error: 'Missing filename query parameter' });
      return;
    }

    try {
      // Use handleUpload to generate a client token for direct upload
      const blobPath = generateFilename(filename);

      // Return URL template for client-side upload
      // Client will use @vercel/blob's upload() function with this token
      res.status(200).json({
        success: true,
        uploadUrl: `https://blob.vercel-storage.com`,
        pathname: blobPath,
        instructions: 'Use @vercel/blob client upload with the returned pathname'
      });
      return;
    } catch (error) {
      console.error('Error generating upload URL:', error);
      res.status(500).json({ error: 'Failed to generate upload URL', details: error.message });
      return;
    }
  }

  // ==========================================================================
  // POST - Handle client upload callback OR direct small file upload
  // ==========================================================================
  if (req.method === 'POST') {
    // Check for Vercel Blob client upload callback
    const contentType = req.headers['content-type'] || '';

    if (contentType.includes('application/json')) {
      // Handle client upload completion callback
      try {
        const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;

        // If this is a URL submission (video already uploaded elsewhere)
        if (body.url) {
          res.status(200).json({
            success: true,
            url: body.url,
            action: 'registered'
          });
          return;
        }

        // Handle direct blob upload via URL
        if (body.source_url) {
          // Download and re-upload to blob
          const sourceUrl = body.source_url;
          const filename = body.filename || 'video.mp4';

          console.log(`Fetching video from: ${sourceUrl}`);

          const videoResponse = await fetch(sourceUrl);
          if (!videoResponse.ok) {
            res.status(400).json({
              error: 'Failed to fetch source video',
              status: videoResponse.status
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

          res.status(200).json({
            success: true,
            url: blob.url,
            pathname: blob.pathname,
            size: videoBuffer.byteLength,
            action: 'uploaded'
          });
          return;
        }

        res.status(400).json({ error: 'Missing url or source_url in request body' });
        return;

      } catch (error) {
        console.error('Error processing upload:', error);
        res.status(500).json({ error: 'Upload failed', details: error.message });
        return;
      }
    }

    // Handle multipart form data (direct file upload)
    // Note: This only works for files <4.5MB due to Vercel limits
    try {
      // For multipart uploads, use handleUpload
      const response = await handleUpload({
        body: req.body,
        request: req,
        onBeforeGenerateToken: async (pathname) => {
          // Validate API key for security
          if (!validateApiKey(req)) {
            throw new Error('Unauthorized');
          }
          return {
            allowedContentTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
            maximumSizeInBytes: 500 * 1024 * 1024, // 500MB max
          };
        },
        onUploadCompleted: async ({ blob }) => {
          console.log(`Upload completed: ${blob.url}`);
        },
      });

      res.status(200).json(response);
      return;
    } catch (error) {
      console.error('Multipart upload error:', error);
      res.status(500).json({ error: 'Upload failed', details: error.message });
      return;
    }
  }

  // ==========================================================================
  // Method not allowed
  // ==========================================================================
  res.status(405).json({ error: 'Method not allowed' });
}
