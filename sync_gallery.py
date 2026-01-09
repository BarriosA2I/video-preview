"""
Sync Gallery - Updates videos.json for the Vercel preview site
Run after auto_publish.py to update the gallery
"""
import json
from pathlib import Path
from datetime import datetime

COMMERCIALS_DIR = Path("C:/Users/gary/commercials")
PREVIEW_DIR = Path("C:/Users/gary/video-preview")
REGISTRY_FILE = COMMERCIALS_DIR / "cloud_registry.json"
GALLERY_FILE = PREVIEW_DIR / "videos.json"

def sync_gallery():
    """Sync cloud registry to gallery videos.json"""

    # Load registry
    if not REGISTRY_FILE.exists():
        print("No registry file found. Run auto_publish.py first.")
        return

    registry = json.loads(REGISTRY_FILE.read_text())

    # Convert to gallery format
    videos = []
    for item in registry.get("videos", []):
        videos.append({
            "id": item.get("filename", "").replace(".mp4", ""),
            "title": item.get("filename", "").replace("_", " ").replace(".mp4", "").title(),
            "description": "AI-generated commercial",
            "url": item.get("cloud_url", ""),
            "thumbnail": None,
            "duration": "0:30",
            "created": item.get("uploaded_at", "")[:10],
            "tags": ["commercial"]
        })

    # Write gallery file
    gallery_data = {
        "videos": videos,
        "updated": datetime.now().isoformat() + "Z"
    }

    GALLERY_FILE.write_text(json.dumps(gallery_data, indent=2))
    print(f"[OK] Gallery updated: {len(videos)} videos")
    print(f"   File: {GALLERY_FILE}")

if __name__ == "__main__":
    sync_gallery()
