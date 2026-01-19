"""
RAGNAROK Gallery Publisher
==========================
Publishes completed commercials from RAGNAROK pipeline to the video gallery.

Usage:
    from ragnarok_publisher import GalleryPublisher

    publisher = GalleryPublisher()  # Uses env vars for config
    result = publisher.publish(
        video_path="path/to/commercial.mp4",
        title="My Commercial",
        tags=["automotive", "luxury"],
        duration="0:30"
    )

    print(f"Published! View at: {result.gallery_url}")

Environment Variables:
    RAGNAROK_GALLERY_URL: Gallery API URL (default: https://video-preview-theta.vercel.app)
    RAGNAROK_API_KEY: API key for authentication

Author: Barrios A2I | Version: 1.0.0 | January 2026
"""

import os
import json
import subprocess
from pathlib import Path
from dataclasses import dataclass
from typing import Optional, List
import requests


@dataclass
class PublishResult:
    """Result of publishing a video to the gallery."""
    success: bool
    video_id: str
    blob_url: str
    gallery_url: str
    preview_url: str
    migrated: bool = False
    original_url: Optional[str] = None
    error: Optional[str] = None


class GalleryPublisher:
    """
    Publishes videos to the Barrios A2I commercial gallery.

    Handles:
    - Direct video file uploads (uploads to Vercel Blob)
    - URL submissions (catbox URLs auto-migrated to Blob)
    - Metadata extraction (duration via ffprobe)
    """

    def __init__(
        self,
        api_url: str = None,
        api_key: str = None
    ):
        """
        Initialize the gallery publisher.

        Args:
            api_url: Gallery API URL. Defaults to RAGNAROK_GALLERY_URL env var
                    or https://video-preview-theta.vercel.app
            api_key: API key for authentication. Defaults to RAGNAROK_API_KEY env var
        """
        self.api_url = (
            api_url or
            os.environ.get("RAGNAROK_GALLERY_URL") or
            "https://video-preview-theta.vercel.app"
        ).rstrip("/")

        self.api_key = api_key or os.environ.get("RAGNAROK_API_KEY")

        if not self.api_key:
            print("[WARNING] No API key configured - requests may fail")

    def _get_headers(self) -> dict:
        """Get request headers with authentication."""
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        return headers

    def _get_duration(self, video_path: str) -> Optional[str]:
        """Extract video duration using ffprobe."""
        try:
            result = subprocess.run(
                [
                    "ffprobe", "-v", "error",
                    "-show_entries", "format=duration",
                    "-of", "default=noprint_wrappers=1:nokey=1",
                    video_path
                ],
                capture_output=True,
                text=True
            )
            if result.returncode == 0:
                seconds = float(result.stdout.strip())
                minutes = int(seconds // 60)
                secs = int(seconds % 60)
                return f"{minutes}:{secs:02d}"
        except Exception as e:
            print(f"[WARNING] Could not extract duration: {e}")
        return None

    def _generate_tags(self, title: str, filename: str) -> List[str]:
        """Auto-generate tags from title and filename."""
        tags = ["commercial", "ragnarok"]

        # Extract keywords from title/filename
        text = f"{title} {filename}".lower()
        keywords = {
            "barrios": "barrios-a2i",
            "automotive": "automotive",
            "luxury": "luxury",
            "tech": "technology",
            "real estate": "real-estate",
            "restaurant": "restaurant",
            "retail": "retail",
            "healthcare": "healthcare",
            "finance": "finance"
        }

        for keyword, tag in keywords.items():
            if keyword in text:
                tags.append(tag)

        return tags

    def publish_url(
        self,
        video_url: str,
        title: str = None,
        description: str = None,
        tags: List[str] = None,
        duration: str = None,
        business_name: str = None,
        industry: str = None
    ) -> PublishResult:
        """
        Publish a video by URL to the gallery.

        If the URL is from catbox.moe, it will be automatically migrated
        to Vercel Blob for permanent storage.

        Args:
            video_url: URL of the video (catbox or any accessible URL)
            title: Video title (auto-generated from URL if not provided)
            description: Video description
            tags: List of tags
            duration: Duration string like "0:30"
            business_name: Associated business name
            industry: Industry category

        Returns:
            PublishResult with video_id, blob_url, gallery_url
        """
        # Auto-generate title from URL if not provided
        if not title:
            filename = video_url.split("/")[-1].split("?")[0]
            title = filename.replace("_", " ").replace(".mp4", "").title()

        # Auto-generate tags if not provided
        if not tags:
            tags = self._generate_tags(title, video_url)

        # Build request payload
        payload = {
            "video_url": video_url,
            "title": title,
            "description": description or "AI-generated commercial by RAGNAROK pipeline",
            "tags": tags,
            "duration": duration or "0:30",
            "business_name": business_name or "",
            "industry": industry or ""
        }

        # Make request
        endpoint = f"{self.api_url}/api/ragnarok/publish"
        print(f"[PUBLISH] {title} -> {endpoint}")

        try:
            response = requests.post(
                endpoint,
                json=payload,
                headers=self._get_headers(),
                timeout=120  # 2 min timeout for migration
            )

            if response.status_code == 201:
                data = response.json()
                return PublishResult(
                    success=True,
                    video_id=data["video_id"],
                    blob_url=data["blob_url"],
                    gallery_url=data["gallery_url"],
                    preview_url=data["preview_url"],
                    migrated=data.get("migrated", False),
                    original_url=data.get("original_url")
                )
            else:
                error_msg = response.json().get("error", response.text)
                return PublishResult(
                    success=False,
                    video_id="",
                    blob_url="",
                    gallery_url="",
                    preview_url="",
                    error=f"HTTP {response.status_code}: {error_msg}"
                )

        except requests.exceptions.Timeout:
            return PublishResult(
                success=False,
                video_id="",
                blob_url="",
                gallery_url="",
                preview_url="",
                error="Request timeout - video migration may still be processing"
            )
        except Exception as e:
            return PublishResult(
                success=False,
                video_id="",
                blob_url="",
                gallery_url="",
                preview_url="",
                error=str(e)
            )

    def publish(
        self,
        video_path: str,
        title: str = None,
        description: str = None,
        tags: List[str] = None,
        duration: str = None,
        business_name: str = None,
        industry: str = None,
        upload_to_catbox_first: bool = True
    ) -> PublishResult:
        """
        Publish a local video file to the gallery.

        This method:
        1. Uploads the video to catbox.moe (temporary)
        2. Calls publish_url() which migrates it to Vercel Blob (permanent)

        Args:
            video_path: Path to local video file
            title: Video title
            description: Video description
            tags: List of tags
            duration: Duration string (auto-extracted if not provided)
            business_name: Associated business name
            industry: Industry category
            upload_to_catbox_first: If True, upload to catbox then migrate.
                                   If False, attempt direct upload (requires
                                   video <4.5MB or presigned URL flow)

        Returns:
            PublishResult with video_id, blob_url, gallery_url
        """
        path = Path(video_path)
        if not path.exists():
            return PublishResult(
                success=False,
                video_id="",
                blob_url="",
                gallery_url="",
                preview_url="",
                error=f"File not found: {video_path}"
            )

        # Auto-generate title from filename
        if not title:
            title = path.stem.replace("_", " ").title()

        # Auto-extract duration
        if not duration:
            duration = self._get_duration(str(path)) or "0:30"

        # Auto-generate tags
        if not tags:
            tags = self._generate_tags(title, path.name)

        print(f"[UPLOAD] {path.name} ({path.stat().st_size / 1024 / 1024:.1f} MB)")

        if upload_to_catbox_first:
            # Upload to catbox first, then let the API migrate to Blob
            catbox_url = self._upload_to_catbox(str(path))
            if not catbox_url:
                return PublishResult(
                    success=False,
                    video_id="",
                    blob_url="",
                    gallery_url="",
                    preview_url="",
                    error="Failed to upload to catbox"
                )

            print(f"[CATBOX] Uploaded: {catbox_url}")

            # Publish via URL (will migrate to Blob)
            return self.publish_url(
                video_url=catbox_url,
                title=title,
                description=description,
                tags=tags,
                duration=duration,
                business_name=business_name,
                industry=industry
            )
        else:
            # Direct upload to Blob via API
            # Note: This only works for files <4.5MB due to Vercel limits
            return self._direct_upload(
                path=path,
                title=title,
                description=description,
                tags=tags,
                duration=duration,
                business_name=business_name,
                industry=industry
            )

    def _upload_to_catbox(self, file_path: str) -> Optional[str]:
        """Upload file to catbox.moe and return URL."""
        try:
            with open(file_path, "rb") as f:
                response = requests.post(
                    "https://catbox.moe/user/api.php",
                    data={"reqtype": "fileupload"},
                    files={"fileToUpload": f},
                    timeout=300  # 5 min timeout for large files
                )

            if response.status_code == 200 and response.text.startswith("https://"):
                return response.text.strip()
            else:
                print(f"[ERROR] Catbox upload failed: {response.text}")
                return None
        except Exception as e:
            print(f"[ERROR] Catbox upload exception: {e}")
            return None

    def _direct_upload(
        self,
        path: Path,
        title: str,
        description: str,
        tags: List[str],
        duration: str,
        business_name: str,
        industry: str
    ) -> PublishResult:
        """Direct upload to Blob storage (for small files)."""
        # First, upload the file
        upload_endpoint = f"{self.api_url}/api/upload"

        try:
            with open(path, "rb") as f:
                response = requests.post(
                    upload_endpoint,
                    json={"source_url": None},  # Trigger multipart flow
                    files={"file": (path.name, f, "video/mp4")},
                    headers={"Authorization": f"Bearer {self.api_key}"} if self.api_key else {},
                    timeout=120
                )

            if response.status_code != 200:
                return PublishResult(
                    success=False,
                    video_id="",
                    blob_url="",
                    gallery_url="",
                    preview_url="",
                    error=f"Upload failed: {response.text}"
                )

            blob_url = response.json().get("url")
            if not blob_url:
                return PublishResult(
                    success=False,
                    video_id="",
                    blob_url="",
                    gallery_url="",
                    preview_url="",
                    error="No URL in upload response"
                )

            # Now publish to gallery
            return self.publish_url(
                video_url=blob_url,
                title=title,
                description=description,
                tags=tags,
                duration=duration,
                business_name=business_name,
                industry=industry
            )

        except Exception as e:
            return PublishResult(
                success=False,
                video_id="",
                blob_url="",
                gallery_url="",
                preview_url="",
                error=str(e)
            )


# CLI interface
if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Usage: python ragnarok_publisher.py <video_path_or_url> [title]")
        print("")
        print("Examples:")
        print("  python ragnarok_publisher.py commercial.mp4")
        print("  python ragnarok_publisher.py commercial.mp4 'My Commercial'")
        print("  python ragnarok_publisher.py https://files.catbox.moe/abc123.mp4")
        sys.exit(1)

    video_input = sys.argv[1]
    title = sys.argv[2] if len(sys.argv) > 2 else None

    publisher = GalleryPublisher()

    # Check if input is URL or file path
    if video_input.startswith("http"):
        result = publisher.publish_url(video_input, title=title)
    else:
        result = publisher.publish(video_input, title=title)

    if result.success:
        print("")
        print("=" * 60)
        print("PUBLISHED SUCCESSFULLY")
        print("=" * 60)
        print(f"Video ID:    {result.video_id}")
        print(f"Blob URL:    {result.blob_url}")
        print(f"Gallery:     {result.gallery_url}")
        print(f"Preview:     {result.preview_url}")
        if result.migrated:
            print(f"Migrated:    Yes (from {result.original_url})")
        print("=" * 60)
    else:
        print(f"\nERROR: {result.error}")
        sys.exit(1)
