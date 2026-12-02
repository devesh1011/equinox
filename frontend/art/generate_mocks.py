#!/usr/bin/env python3
"""Generate the Equinox review sheet. Requires Python 3.10+, openai and Pillow.

Run in a shell with OPENAI_API_KEY exported. Use --only A1,B2 to replace
both A1 variants and B2, or --only A1-v2 to retry one reviewed variant.
"""
import argparse
import base64
from datetime import datetime, timezone
import fcntl
from html import escape
from io import BytesIO
import json
import logging
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile

from openai import APIError, APIStatusError, OpenAI
from PIL import Image

OUT = Path(__file__).resolve().parents[3] / "design" / "mocks"
MODELS = ("gpt-image-2.6-sunburst", "gpt-image-2.5-sunburst")
DIRECTIONS = {
    "A": "Dawn and Dusk",
    "B": "The Horizon",
    "C": "The Almanac",
    "D": "Dawn and Dusk on the Horizon",
}
SHARED = (
    'A high-fidelity website design mock for "Equinox", rendered as a flat full-bleed browser '
    'viewport screenshot (no device frame, no browser chrome, no mockup scene). Award-winning '
    'editorial web design quality, crafted typography, generous whitespace, precise 12-column grid. '
    'Text must be crisp, correctly spelled and legible. Do not use a near-black background with a '
    'single neon accent, glowing coins, crypto tokens, rockets, charts going up, or stock-photo '
    'traders. No logos of other companies, no fake partner logos, no user counts, no volume '
    'figures, no testimonials, no star ratings. Any number shown is small and tagged "Example". No '
    'technical words such as blockchain, PDA, smart contract, margin ratio or liquidation.'
)
VOCABULARY = """Equinox opens long and short baskets across crypto, US stocks, gold, oil and FX.
Every leg opens together or none do. Each basket has its own balance. The equinox balances
day and night, like the long and short sides. Pair amber daylight (#E8A33D, long) with
moonlight blue (#5E7FC4, short). Example basket: "AI leaders vs the index" —
Long NVDA, GOOGL, META · Short QQQ. Tagline: "Trade the relationship, not the market."
Primary action: "Build a basket". Secondary: "See example baskets".
Desktop navigation: EQUINOX at left, How it works, Baskets, Sign in at right.
Use a distinctive high-contrast serif or characterful grotesk. Avoid Inter, Roboto,
Geist and Space Grotesk. Use the vocabulary where the composition below calls for it.
Render only the requested section. Keep the lettering exact."""

# title, review question, composition
MOCKS = {
    "A1": (
        "Hero",
        "Does the lit object communicate balance in under three seconds?",
        'Hero section. Centre stage: a polished hand-blown glass orb resting on a slim brass balance '
        'beam on a fulcrum, photographed like a luxury product. Warm amber sunrise light rakes in from '
        'the left side, cool blue moonlight from the right side, the two lights meeting exactly in the '
        'middle of the orb so it is half gold, half blue. Soft real shadows on a warm stone-grey studio '
        'surface; background fades from a warm dawn haze on the left to a cool dusk haze on the right. '
        'Large headline set over the lower left: "Trade the relationship, not the market." Short line '
        'below: "Open a long and short basket across stocks, crypto, gold and FX in one click. Every '
        'leg opens together, or none do." Buttons "Build a basket" (solid) and "See example baskets" '
        '(outline). Small pill toggle at top centre reading "Long | Short".',
    ),
    "A2": (
        "Night state",
        "Does the change in light make the Short position clear?",
        'The same hero composition as a glass orb on a brass balance beam, but relit for night: cool '
        'moonlight blue dominates, the beam tips gently to the right, a thin amber rim light remains on '
        'the left edge of the orb. Background is a deep blue dusk (not black), with faint stars. The '
        '"Long | Short" pill toggle at top centre shows "Short" selected. Headline: "Trade the '
        'relationship, not the market." Buttons "Build a basket" and "See example baskets". '
        'Match the day layout: wordmark upper left, toggle top centre, navigation upper right. '
        'A single glass orb sits dead centre in the upper half, directly on a slim unadorned brass '
        'bar supported by one central cone; no weighing pans. Use a slight rightward tilt. '
        'Set the two-line headline in the lower LEFT, then the A1 subline below it: "Open a long and '
        'short basket across stocks, crypto, gold and FX in one click. Every leg opens together, '
        'or none do." The two buttons sit side by side under the copy at the bottom left. '
        'Retain the stone studio surface and brass silhouette under the blue lighting.',
    ),
    "A3": (
        "Hold to open",
        "Can you tell from the still what happens when you hold or release?",
        'A light warm-stone section. Left: headline "Every leg opens together. Or none do." with one '
        'sentence: "Hold to open. Let go early and nothing happens." Right: a large circular "Hold to '
        'open" button with a progress ring two-thirds filled in amber. Around it, four small leg cards '
        'arranged in an arc: NVDA Long, GOOGL Long, META Long (amber edges), QQQ Short (blue edge), '
        'each showing a filling progress bar at the same two-thirds point, all in sync. Small caption '
        '"Example basket: AI leaders vs the index".',
    ),
    "B1": (
        "Hero",
        "Do the bars read as long above and short below a common horizon?",
        'Hero on warm off-white paper (`#F4EFE6`) with dark ink text. One thin ink horizon line runs '
        'edge to edge across the middle of the viewport. Above the line, three amber bars rise like a '
        'sunrise skyline, labelled NVDA, GOOGL, META in small caps. Below the line, one blue bar hangs '
        'down like a reflection in water, labelled QQQ. A small circle sits exactly on the horizon at '
        'the centre, half amber and half blue, like a sun on the horizon, labelled "Your view". '
        'Headline above: "Trade the relationship, not the market." Subline: "Long what you believe in, '
        'short what you don\'t, in one click." Buttons "Build a basket" and "See example baskets". Tiny '
        'label near the bars: "Example basket: AI leaders vs the index". Delicate tick marks along the '
        'horizon like an instrument scale.',
    ),
    "B2": (
        "Only your view moves it",
        "Can you explain why the basket moves differently in the two scenarios?",
        'Off-white paper section split into two stacked panels sharing one horizon line. Top panel '
        'titled "When the whole market falls": the amber bars and the blue bar both shift down '
        'together, and the half-amber half-blue circle stays on the horizon, caption "Your basket '
        'barely moves." Bottom panel titled "When AI beats the index": amber bars rise, blue bar stays, '
        'the circle lifts above the horizon, caption "Your view pays off." A small "Example" tag on '
        'each panel. Calm, diagrammatic, editorial.',
    ),
    "B3": (
        "How it works",
        "Could a newcomer follow the three steps?",
        'Off-white section titled "How it works" with three numbered columns along a shared horizon '
        'line: "1. Pick a view" (a short list of example baskets: AI leaders vs the index, Gold vs '
        'stocks, Macro hedge), "2. See every leg before you open" (a clean preview card listing four '
        'legs with long/short colour chips and an "Example" tag), "3. Open in one click" (a single '
        'amber button "Open basket"). Under the columns: "Sign in with email or your own wallet."',
    ),
    "C1": (
        "Hero",
        "Can the typography carry the hero on its own?",
        'Editorial hero split down the vertical centre: the left half is warm cream daylight paper, the '
        'right half is deep blue night paper. Across both halves, a huge high-contrast serif headline '
        'set in two lines: "AI LEADERS" on the day side in dark ink, "vs THE INDEX" on the night side '
        'in pale cream, with a small sun glyph and moon glyph as the dividers. Small tags under each '
        'side: "Long: NVDA, GOOGL, META" and "Short: QQQ" with "Example" beside them. Below, spanning '
        'both halves in smaller type: "Trade the relationship, not the market." Buttons "Build a '
        'basket" and "See example baskets". Fine almanac-style rules, a dateline "Equinox · An almanac '
        'of views".',
    ),
    "C2": (
        "Basket templates",
        "Can you scan the four templates and distinguish their positions?",
        'Cream paper section titled "This season\'s views". A grid of four almanac entries like pages '
        'from an old astronomical almanac, each with a serif title, a sunrise row (amber) listing long '
        'legs and a sunset row (blue) listing short legs: "AI leaders vs the index" (sunrise NVDA, '
        'GOOGL, META / sunset QQQ), "Macro hedge" (sunrise GOLD, TLT, BTC / sunset SPY), "Hard assets" '
        '(sunrise GOLD, SILVER, OIL, BTC), "Crypto majors" (sunrise BTC, ETH, SOL). Each entry has a '
        'small "Open this basket" link. Hairline rules, small caps, tasteful ornaments.',
    ),
    "D1": (
        "Hero",
        "Does the horizon catch your eye and make the basket easy to read?",
        'Hero at the exact moment of an equinox sunset over a calm horizon: the left half of the sky is '
        'warm amber dawn, the right half cool blue dusk, blending softly at the centre, painted with '
        'fine grain like a premium print. One thin luminous horizon line runs edge to edge. Above it, '
        'on the dawn side, three slim amber light-columns rise labelled NVDA, GOOGL, META; below it on '
        'the dusk side, one slim blue column reflects downward labelled QQQ. At the centre, a small '
        'glass sphere sits exactly on the horizon catching both lights. Headline set large in a '
        'high-contrast serif in the upper left: "Trade the relationship, not the market." Subline: '
        '"Long what you believe in, short what you don\'t. Every leg opens together, or none do." '
        'Buttons "Build a basket" and "See example baskets". Tiny tag: "Example basket: AI leaders vs '
        'the index". "Long | Short" pill toggle at top centre.',
    ),
    "D2": (
        "Night state",
        "Does the night lighting shift attention to the short side?",
        'The same equinox horizon hero, relit for night: the sky is mostly cool blue dusk with a thin '
        'amber glow left on the horizon, the blue QQQ column brighter, the amber columns dimmer, the '
        'glass sphere still sitting on the line. "Long | Short" toggle shows "Short" selected. '
        'Headline: "Trade the relationship, not the market." Subline: "Long what you believe in, short '
        'what you don\'t. Every leg opens together, or none do." Buttons "Build a basket" and "See '
        'example baskets". Keep the NVDA, GOOGL, META and QQQ labels in place. Background is deep blue, '
        'never black. Retain the day hero layout: wordmark upper left, toggle top centre, navigation '
        'upper right. The two-line headline, subline, buttons and example tag form one left-aligned '
        'block in the upper left. Place the horizon across the lower third. Its centre holds the '
        'sphere. To the right of the sphere, three hairline amber shafts extend UP into the sky. '
        'The fourth shaft is a brighter blue reflection extending exclusively DOWN from the horizon '
        'into the water. Place its QQQ label at its BOTTOM tip in the water. Exactly three marks '
        'and three labels above the horizon, exactly one mark and one label below. Keep the '
        'shafts as slim lines of light like the day state.',
    ),
    "D3": (
        "Hold to open",
        "Do the ring and four columns show that every leg opens together?",
        'A section on the horizon: headline "Every leg opens together. Or none do." Sentence: "Hold to '
        'open. Let go early and nothing happens." Centre: a round "Hold to open" button sitting on the '
        'horizon line with an amber progress ring two-thirds full. Four leg columns (NVDA, GOOGL, META '
        'above the line in amber, QQQ below in blue) are each two-thirds lit in perfect sync with the '
        'ring. Caption "Example basket: AI leaders vs the index". Crop the viewport to this single '
        'section. Use exactly ONE circular element, the central hold button. Draw each basket leg '
        'as a slim vertical rectangular track anchored to the horizon, two-thirds coloured and '
        'one-third unfilled. Keep all four tickers outside the tracks so the fill levels are visible.',
    ),
    "D4": (
        "Mobile hero",
        "Can you read the basket and find the primary action at phone width?",
        'Mobile portrait version of the equinox horizon hero, rendered as a phone-width viewport. Amber '
        'dawn sky at the top fading to blue dusk at the bottom, the horizon line across the middle with '
        'three small amber columns above and one blue column below, the glass sphere at the centre on '
        'the line. Headline above in a high-contrast serif across three lines: "Trade the relationship, '
        'not the market." Full-width "Build a basket" button near the bottom, "See example baskets" '
        'text link under it. Compact nav with "EQUINOX" and a menu icon.',
    ),
}


def filenames(mock_id):
    if mock_id.endswith("1"):
        return [f"{mock_id}-v1.png", f"{mock_id}-v2.png"]
    return [f"{mock_id}.png"]


def atomic_write(path, content):
    with NamedTemporaryFile(dir=path.parent, delete=False) as staged:
        try:
            staged.write(content)
            staged.close()
            os.replace(staged.name, path)
        finally:
            Path(staged.name).unlink(missing_ok=True)


def write_review(records):
    sections = []
    for direction, name in DIRECTIONS.items():
        cards = []
        for mock_id, (title, note, _) in MOCKS.items():
            if mock_id[0] != direction:
                continue
            for filename in filenames(mock_id):
                label = f"{filename[:-4]} · {title}"
                if filename in records and (OUT / filename).is_file():
                    preview = (f'<a href="{filename}"><img loading="lazy" src="{filename}" '
                               f'alt="{escape(label)} — open full size"></a>')
                else:
                    preview = '<p class="pending">Awaiting image</p>'
                cards.append(f'<figure>{preview}<figcaption><strong>{label}</strong>'
                             f'<p>{escape(note)}</p></figcaption></figure>')
        sections.append(f'<section id="{direction}"><h2>{direction} / {name}</h2>'
                        f'<div class="grid">{"".join(cards)}</div></section>')
    html = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Equinox — design review</title>
<style>
*{box-sizing:border-box}html{background:#f7f4ed;color:#282720}body{margin:auto;max-width:1600px;padding:clamp(16px,4vw,64px)}
h1,h2{font-family:Georgia,serif;font-weight:400}h1{font-size:clamp(36px,5vw,72px);margin:.3em 0}
body{font:16px/1.5 system-ui,sans-serif}nav{display:flex;flex-wrap:wrap;gap:1.2em}a{color:inherit}
section{margin-top:3rem;border-top:1px solid #b6afa0}h2{font-size:2rem}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:30px 22px}
figure{margin:0}img{display:block;width:100%;height:auto}img[src="D4.png"]{max-width:320px}
figcaption{margin-top:.65em}figcaption p{margin:.1em 0}.pending{color:#5d584b}
</style><main><h1>Equinox design review</h1><nav aria-label="Directions">"""
    html += "".join(f'<a href="#{d}">{d} / {name}</a>' for d, name in DIRECTIONS.items())
    html += "</nav>" + "".join(sections) + "</main>\n"
    atomic_write(OUT / "index.html", html.encode())


def checked_png(raw, size):
    with Image.open(BytesIO(raw)) as img:
        if img.format != "PNG" or img.size != tuple(map(int, size.split("x"))):
            raise ValueError(f"Expected a {size} PNG, received {img.format} {img.size}")
        img.load()


def generate(client, model, prompt, size, count):
    params = dict(prompt=prompt, size=size, n=count, quality="high",
                  background="opaque", output_format="png")
    try:
        return model, client.images.generate(model=model, **params)
    except APIStatusError as err:
        unavailable = (err.status_code in (403, 404) or
                       err.code in ("model_not_found", "model_not_available", "unsupported_model"))
        if not unavailable or model != MODELS[0]:
            raise
        print(f"{model} unavailable. Trying {MODELS[1]}.", flush=True)
        return MODELS[1], client.images.generate(model=MODELS[1], **params)


def run(only):
    manifest = OUT / "manifest.json"
    records = json.loads(manifest.read_text()) if manifest.exists() else {}
    write_review(records)
    if not manifest.exists():
        atomic_write(manifest, b"{}\n")
    # Keep credentials and HTTP headers out of logs, including SDK debug mode.
    logging.disable(logging.CRITICAL)
    model = MODELS[0]
    with OpenAI(base_url="https://api.openai.com/v1", timeout=900) as client:
        for mock_id, (_, _, scene) in MOCKS.items():
            size = "1024x1536" if mock_id == "D4" else "2560x1440"
            needed = []
            for name in filenames(mock_id):
                if only and not ({mock_id, name[:-4]} & only):
                    continue
                if not only and (OUT / name).is_file():
                    checked_png((OUT / name).read_bytes(), size)
                    if name not in records:
                        raise ValueError(f"{name} lacks provenance. Use --only {name[:-4]} to replace it.")
                    continue
                needed.append(name)
            if not needed:
                continue
            prompt = "\n\n".join((SHARED, VOCABULARY, scene))
            print("Generating " + ", ".join(needed), flush=True)
            model, result = generate(client, model, prompt, size, len(needed))
            if len(result.data or []) != len(needed):
                raise ValueError(f"Incomplete API result for {mock_id}")
            for name, item in zip(needed, result.data):
                raw = base64.b64decode(item.b64_json, validate=True)
                checked_png(raw, size)
                previous = records.get(name, {})
                records[name] = {
                    "id": mock_id, "direction": mock_id[0], "model": model,
                    "size": size, "quality": "high", "prompt": prompt,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "generations": previous.get("generations", 0) + 1, "issues": [],
                }
                atomic_write(OUT / name, raw)
                atomic_write(manifest, (json.dumps(records, indent=2, ensure_ascii=False) + "\n").encode())
                print(f"Saved {name} ({model})", flush=True)
            write_review(records)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", help="Regenerate comma-separated IDs or individual variants")
    args = parser.parse_args()
    valid = set(MOCKS) | {n[:-4] for k in MOCKS for n in filenames(k)}
    only = {s.strip() for s in args.only.split(",")} if args.only is not None else set()
    if only - valid:
        parser.error("Unknown image ID: " + ", ".join(sorted(only - valid)))
    if not os.environ.get("OPENAI_API_KEY"):
        sys.exit("OPENAI_API_KEY is missing from this process environment.")
    OUT.mkdir(parents=True, exist_ok=True)
    # Serialize runs so simultaneous resume/retry commands cannot lose records.
    with open(__file__, "rb") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            run(only)
        except APIError as err:
            # API messages may quote invalid credentials. Report only safe diagnostics.
            code = getattr(err, "code", None)
            safe_codes = {"insufficient_quota", "billing_hard_limit_reached", "model_not_found",
                          "rate_limit_exceeded", "invalid_api_key", "organization_verification_required"}
            details = f", {code}" if code in safe_codes else ""
            sys.exit(f"OpenAI {type(err).__name__} (HTTP {getattr(err, 'status_code', None)}{details})")


if __name__ == "__main__":
    main()
