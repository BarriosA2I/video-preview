# Video Preview Gallery - Claude Code Instructions

## Project Overview
This is the **video gallery** for Barrios A2I RAGNAROK-generated commercials.

**Live URL:** https://video-preview-theta.vercel.app

---

## API Endpoints

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/videos` | GET | List all videos |
| `/api/videos` | POST | Add new video |
| `/api/videos` | DELETE | Remove video(s) by ID |
| `/api/upload` | POST | Migrate URL to Vercel Blob |
| `/api/ragnarok/publish` | POST | RAGNAROK pipeline integration |

---

## RAGNAROK Auto-Publish Integration

After VORTEX assembly, videos auto-publish via:
```
POST /api/ragnarok/publish
{
  "video_url": "catbox_or_blob_url",
  "title": "Commercial Title",
  "tags": ["ragnarok"],
  "duration": "1:04"
}
```

**Auto-migration:** Catbox URLs automatically migrate to permanent Vercel Blob storage.

---

## Storage

- **Vercel Blob:** Permanent video hosting
- **Supabase:** Video metadata (table: `videos`)

---

## Key Files

```
api/
├── videos.js           # Main CRUD API
├── upload.js           # Blob upload/migration
└── ragnarok/
    └── publish.js      # RAGNAROK pipeline endpoint

ragnarok_publisher.py   # Python client for RAGNAROK
gallery.html            # Frontend gallery UI
```

---

## Environment Variables (Vercel)

- `BLOB_READ_WRITE_TOKEN` - Vercel Blob access
- `SUPABASE_URL` - Database URL
- `SUPABASE_KEY` - Database key
- `VIDEO_PREVIEW_API_KEY` - Optional auth (currently open)

---

## Quick Commands

```bash
# Test publish endpoint
curl -X POST "https://video-preview-theta.vercel.app/api/ragnarok/publish" \
  -H "Content-Type: application/json" \
  -d '{"video_url":"URL","title":"Test","tags":["test"],"duration":"0:24"}'

# List videos
curl https://video-preview-theta.vercel.app/api/videos

# Deploy
vercel --prod
```

---

*Integrated with RAGNAROK v7.0 APEX pipeline*
