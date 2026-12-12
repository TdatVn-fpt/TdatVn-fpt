"""Render the profile's looped GIFs and optionally refresh its public GitHub counts."""

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import tempfile
from urllib.request import Request, urlopen
from xml.etree import ElementTree

from PIL import Image
from playwright.sync_api import sync_playwright

SCRIPTS = Path(__file__).resolve().parent
ROOT = SCRIPTS.parents[1]
ASSETS = ROOT / "assets"
STATE = ROOT / ".github" / "profile-stats.json"
SCENES = {"hero": ("profile.svg", 64, 256), "toolkit": ("toolkit.svg", 56, 192)}
FRAME_DURATION_MS = 40
THEMES = {"light": "#ffffff", "dark": "#0d1117"}
PROJECTS = ("TdatVn-fpt/MedShield", "BABEO1610/Ielts-Online-Tests")


def public_project_counts():
    totals = {"stars": 0, "forks": 0}
    for project in PROJECTS:
        request = Request(
            f"https://api.github.com/repos/{project}",
            headers={"Accept": "application/vnd.github+json", "User-Agent": "TdatVn-fpt-profile"},
        )
        with urlopen(request, timeout=20) as response:
            repo = json.load(response)
        if repo.get("visibility") != "public" or repo["full_name"].casefold() != project.casefold():
            raise RuntimeError(f"Expected public repository {project}")
        totals["stars"] += repo["stargazers_count"]
        totals["forks"] += repo["forks_count"]
    return totals


def render_signature():
    digest = sha256()
    for path in (
        Path(__file__),
        SCRIPTS / "profile_frames.js",
        SCRIPTS / "requirements.txt",
        *(ASSETS / scene[0] for scene in SCENES.values()),
    ):
        digest.update(path.read_text(encoding="utf-8").encode("utf-8"))
    return digest.hexdigest()


def encode_gif(frames, output, color_count):
    # Sample full-resolution frames to retain small, saturated highlights and keep text stable.
    sample_count = 6
    width, height = frames[0].size
    samples = Image.new("RGB", (width, height * sample_count))
    for index in range(sample_count):
        samples.paste(frames[index * len(frames) // sample_count], (0, height * index))
    palette = samples.quantize(colors=color_count, method=Image.Quantize.MEDIANCUT)
    indexed = [frame.quantize(palette=palette, dither=Image.Dither.NONE) for frame in frames]
    indexed[0].save(
        output, save_all=True, append_images=indexed[1:], duration=FRAME_DURATION_MS, loop=0,
        optimize=True, disposal=1,
    )
    with Image.open(output) as gif:
        if not gif.is_animated or gif.n_frames != len(frames) or gif.info["loop"] != 0:
            raise RuntimeError(f"Expected a looping animation in {output.name}")


def render_scene(browser, scene, theme, stats, output):
    filename, frame_count, color_count = SCENES[scene]
    source = (ASSETS / filename).read_text(encoding="utf-8")
    svg = ElementTree.fromstring(source)
    width, height = (int(svg.attrib[axis]) for axis in ("width", "height"))
    page = browser.new_page(
        viewport={"width": width, "height": height},
        color_scheme=theme, reduced_motion="reduce",
    )
    try:
        page.set_content(
            '<!doctype html><meta charset="utf-8">'
            f"<style>body{{margin:0;background:{THEMES[theme]}}}svg{{display:block}}</style>"
            + source
        )
        page.add_script_tag(path=SCRIPTS / "profile_frames.js")
        page.evaluate("(stats) => window.showPublicStats(stats)", stats)
        frames = []
        for index in range(frame_count):
            page.evaluate("(phase) => window.paintProfileFrame(phase)", index / frame_count)
            with Image.open(BytesIO(page.screenshot())) as png:
                frames.append(png.convert("RGB"))
        encode_gif(frames, output, color_count)
    finally:
        page.close()
    print(f"Rendered {output.name} ({output.stat().st_size:,} bytes)", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true", help="Fetch the two public projects' current counts.")
    parser.add_argument("--system-chrome", action="store_true", help="Use an installed Google Chrome.")
    args = parser.parse_args()

    previous = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    stats = public_project_counts() if args.refresh else previous.get("counts")
    signature = render_signature()
    outputs = [f"{scene}-{theme}.gif" for scene in SCENES for theme in THEMES]

    if args.refresh and previous == {"counts": stats, "renderer": signature} and all(
        (ASSETS / name).is_file() for name in outputs
    ):
        print("Public counts and rendering inputs have not changed.")
        return

    scenes = list(SCENES)
    if args.refresh and previous.get("renderer") == signature and all(
        (ASSETS / f"toolkit-{theme}.gif").is_file() for theme in THEMES
    ):
        scenes.remove("toolkit")

    with tempfile.TemporaryDirectory(dir=ASSETS) as temp:
        staging = Path(temp)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel="chrome" if args.system_chrome else None)
            for scene in scenes:
                for theme in THEMES:
                    render_scene(browser, scene, theme, stats, staging / f"{scene}-{theme}.gif")
            browser.close()

        for gif in staging.glob("*.gif"):
            gif.replace(ASSETS / gif.name)
        if args.refresh:
            state = staging / STATE.name
            state.write_text(
                json.dumps({"counts": stats, "renderer": signature}, indent=2) + "\n",
                encoding="utf-8", newline="\n",
            )
            state.replace(STATE)


if __name__ == "__main__":
    main()
