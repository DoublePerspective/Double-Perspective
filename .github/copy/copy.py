"""One-time copy of the map downloads listed in manifest.json into this repository's releases.

Safe to run again: files already uploaded with the right size and checksum are skipped.
"""
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.environ["GITHUB_REPOSITORY"]
WORK = os.path.join(os.environ.get("RUNNER_TEMP", "/tmp"), "copy")
BATCH_BYTES = 1_500_000_000
BATCH_FILES = 20


def say(text):
    print(time.strftime("%H:%M:%S"), text, flush=True)


def gh(*args):
    return subprocess.run(["gh", *args], capture_output=True, text=True)


def wait(why, attempt):
    """Back off after an error; if the hourly API allowance is used up, wait for it to reset."""
    seconds = min(900, 30 * 2 ** min(attempt, 5))
    limit = gh("api", "rate_limit", "--jq", '.resources.core | "\\(.remaining) \\(.reset)"')
    try:
        remaining, reset = (int(x) for x in limit.stdout.split())
        if remaining < 30:
            seconds = max(seconds, reset - int(time.time()) + 15)
    except ValueError:
        pass
    say(f"waiting {seconds}s after: {why.strip()[:300]}")
    time.sleep(seconds)


def release_id(release):
    """Id of the release for this tag, creating it if needed."""
    tag = release["tag"]
    attempt = 0
    while True:
        found = gh("api", f"repos/{REPO}/releases/tags/{tag}", "--jq", ".id")
        if found.returncode == 0:
            return found.stdout.strip()
        args = ["release", "create", tag, "-R", REPO, "--target", "main", "--latest=false",
                "--title", release["name"], "--notes", release["body"]]
        if release["prerelease"]:
            args.append("--prerelease")
        made = gh(*args)
        if made.returncode != 0:
            attempt += 1
            if attempt > 20:
                sys.exit(f"cannot create release {tag}: {made.stderr}")
            wait(made.stderr, attempt)


def uploaded(rel_id):
    """name -> asset, for every asset of a release."""
    assets, page, attempt = {}, 1, 0
    while True:
        r = gh("api", f"repos/{REPO}/releases/{rel_id}/assets?per_page=100&page={page}")
        if r.returncode != 0:
            attempt += 1
            if attempt > 20:
                sys.exit(f"cannot list assets: {r.stderr}")
            wait(r.stderr, attempt)
            continue
        batch = json.loads(r.stdout)
        for a in batch:
            assets[a["name"]] = a
        if len(batch) < 100:
            return assets
        page += 1


def good(asset, have):
    a = have.get(asset["name"])
    if not a or a.get("state") != "uploaded" or a.get("size") != asset["size"]:
        return False
    digest = a.get("digest")
    return not digest or digest == "sha256:" + asset["sha256"]


def download(asset, path):
    for attempt in range(1, 7):
        try:
            digest = hashlib.sha256()
            with urllib.request.urlopen(asset["url"], timeout=120) as response, open(path, "wb") as out:
                while chunk := response.read(1 << 20):
                    digest.update(chunk)
                    out.write(chunk)
            if os.path.getsize(path) == asset["size"] and digest.hexdigest() == asset["sha256"]:
                return
            say(f"{asset['name']}: wrong size or checksum, trying again")
        except Exception as error:  # network trouble: try again
            say(f"{asset['name']}: {error}")
        time.sleep(10 * attempt)
    sys.exit(f"cannot download {asset['url']}")


def batches(assets):
    batch, size = [], 0
    for asset in assets:
        if batch and (len(batch) >= BATCH_FILES or size + asset["size"] > BATCH_BYTES):
            yield batch
            batch, size = [], 0
        batch.append(asset)
        size += asset["size"]
    if batch:
        yield batch


def main():
    with open(os.path.join(HERE, "manifest.json"), encoding="utf-8") as f:
        releases = json.load(f)["releases"]
    total = sum(len(r["assets"]) for r in releases)
    done = 0
    for release in releases:
        tag = release["tag"]
        rel_id = release_id(release)
        attempt = 0
        while True:
            have = uploaded(rel_id)
            missing = [a for a in release["assets"] if not good(a, have)]
            if not missing:
                break
            say(f"{tag}: {len(missing)} of {len(release['assets'])} to copy ({done}/{total} done overall)")
            failed = False
            for batch in batches(missing):
                folder = os.path.join(WORK, tag)
                os.makedirs(folder, exist_ok=True)
                paths = []
                for asset in batch:
                    path = os.path.join(folder, asset["name"])
                    download(asset, path)
                    paths.append(path)
                sent = gh("release", "upload", tag, *paths, "--clobber", "-R", REPO)
                for path in paths:
                    os.remove(path)
                if sent.returncode != 0:
                    attempt += 1
                    if attempt > 60:
                        sys.exit(f"giving up on {tag}: {sent.stderr}")
                    wait(sent.stderr, attempt)
                    failed = True
                    break
                attempt = 0
            if not failed:
                attempt += 1
                if attempt > 5 and [a for a in release["assets"] if not good(a, uploaded(rel_id))]:
                    sys.exit(f"{tag}: files still do not match after upload")
        done += len(release["assets"])
        say(f"{tag}: complete ({done}/{total})")
    say(f"ALL COPIED: {done} files in {len(releases)} releases")


if __name__ == "__main__":
    main()
