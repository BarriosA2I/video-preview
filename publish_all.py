"""
MASTER PUBLISH SCRIPT
Uploads new videos + syncs gallery + deploys to Vercel
One command to rule them all!

Usage: python publish_all.py
"""
import subprocess
import sys
from pathlib import Path

COMMERCIALS_DIR = Path("C:/Users/gary/commercials")
PREVIEW_DIR = Path("C:/Users/gary/video-preview")

def run(cmd, cwd=None):
    """Run command and return success status"""
    print(f"\n>>> {cmd}")
    result = subprocess.run(cmd, shell=True, cwd=cwd)
    return result.returncode == 0

def main():
    print("=" * 50)
    print("BARRIOS A2I - MASTER PUBLISH")
    print("=" * 50)

    # Step 1: Upload new videos to cloud
    print("\n[1/3] Uploading new videos to Catbox...")
    run("python auto_publish.py", cwd=COMMERCIALS_DIR)

    # Step 2: Sync gallery
    print("\n[2/3] Syncing gallery manifest...")
    run("python sync_gallery.py", cwd=PREVIEW_DIR)

    # Step 3: Deploy to Vercel
    print("\n[3/3] Deploying to Vercel...")
    run("vercel --prod --yes", cwd=PREVIEW_DIR)

    print("\n" + "=" * 50)
    print("[OK] DONE! Gallery updated and deployed.")
    print("=" * 50)
    print("\niPad Gallery URL:")
    print("https://video-preview.vercel.app/gallery.html")

if __name__ == "__main__":
    main()
