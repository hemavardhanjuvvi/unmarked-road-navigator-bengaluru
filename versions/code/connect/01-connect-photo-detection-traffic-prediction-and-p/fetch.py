"""Cut the clips named in clips.json out of the online dataset, as pictures plus the phone's sensor log.

    python fetch.py [clip ...]
"""
import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).parent
DATA = HERE / "data"
BASE = "https://huggingface.co/datasets/AdityaNG/BengaluruDrivingDatasetRaw/resolve/main/dataset/android"
RATE = 10


def direct(url):
    """The address the dataset site sends us on to, so ffmpeg can jump to the right moment."""
    for attempt in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"Range": "bytes=0-99"}), timeout=30) as reply:
                return reply.url
        except OSError as problem:                    # the site picks among servers; one may be out of reach
            error = problem
    raise error


def fetch(name, recording, start, seconds):
    folder = DATA / name
    log = DATA / f"{recording}.csv"
    folder.mkdir(parents=True, exist_ok=True)
    if not log.exists():
        urllib.request.urlretrieve(f"{BASE}/{recording}/{recording}.csv", log)
    if len(list(folder.glob("*.jpg"))) >= seconds * RATE - 1:
        return
    env = dict(os.environ)
    if "https_proxy" in env:
        env.setdefault("http_proxy", env["https_proxy"])         # the only proxy setting ffmpeg reads
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(start), "-t", str(seconds),
                    "-i", direct(f"{BASE}/{recording}/{recording}.mp4"),
                    "-vf", f"fps={RATE},scale=1280:720", "-q:v", "3", str(folder / "%04d.jpg")], check=True, env=env)


if __name__ == "__main__":
    clips = json.loads((HERE / "clips.json").read_text())["clips"]
    for name in sys.argv[1:] or clips:
        c = clips[name]
        fetch(name, c["recording"], c["start"], c["seconds"])
        fetch("mount_" + c["recording"], c["recording"], c["calibrate_from"], 40)
        print(name, "ready", flush=True)
