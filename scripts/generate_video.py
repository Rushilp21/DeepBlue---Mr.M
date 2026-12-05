"""Render the scenario with Pillow and mux its VP8 frames into a seekable WebM."""
from io import BytesIO
import json
from pathlib import Path
import struct

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public" / "demo"
SCENARIO = json.loads((ASSETS / "scenario.json").read_text())
WIDTH, HEIGHT = 800, 450
RESIDENT, CAREGIVER, VISITOR = "#ba9aff", "#76ebbf", "#f7bb70"


def font(size):
    return ImageFont.load_default(size=size)


def label(draw, position, value, size=13, color="#b0bcb9", anchor=None):
    draw.text(position, value, font=font(size), fill=color, anchor=anchor)


def person(draw, x, y, color, name):
    draw.ellipse((x-29, y-16, x+29, y+36), fill="#151e20")
    draw.rounded_rectangle((x-24, y-1, x+24, y+26), radius=13, fill=color)
    draw.ellipse((x-13, y-17, x+13, y+9), fill=color, outline="#20292b", width=3)
    draw.arc((x-8, y-12, x+8, y+4), 195, 335, fill="#f6f5ed", width=2)
    width = round(draw.textlength(name, font=font(12))) + 18
    draw.rounded_rectangle((x-width/2, y+38, x+width/2, y+60), radius=7, fill="#152021")
    label(draw, (x, y+49), name, 12, color, "mm")


def frame(time, observation, previous, following):
    image = Image.new("RGB", (WIDTH, HEIGHT), "#151f21")
    d = ImageDraw.Draw(image)
    if observation["cameraHealth"] == "blocked":
        d.rectangle((0, 0, WIDTH, HEIGHT), fill="#090e10")
        for y in range(0, HEIGHT, 5):
            d.line((0, y, WIDTH, y), fill="#0b1214")
        d.rounded_rectangle((382, 172, 418, 199), radius=5, outline="#526467", width=2)
        d.line((378, 165, 423, 207), fill="#7b8c8e", width=2)
        label(d, (400, 228), "CAMERA FEED OBSTRUCTED", 18, "#b9c5c2", "mm")
        return image

    d.rounded_rectangle((32, 26, 768, 396), radius=11, fill="#364643")
    d.rounded_rectangle((47, 42, 753, 380), radius=3, fill="#263431")
    for y in range(42, 380, 20):
        d.line((48, y, 751, y), fill="#2c3b36")
        for x in range(68 + (y % 40) * 5, 750, 114):
            d.line((x, y, x, min(y+20, 380)), fill="#2c3b36")
    d.rounded_rectangle((185, 119, 602, 326), radius=37, fill="#344944", outline="#4a6158", width=2)
    d.rounded_rectangle((196, 130, 591, 315), radius=30, outline="#40574e", width=1)
    for x in range(210, 584, 11):
        d.line((x, 278, x, 304), fill="#3a5147")
    d.rounded_rectangle((124, 130, 241, 262), radius=24, fill="#1e2b2a")
    d.rounded_rectangle((127, 127, 236, 255), radius=23, fill="#696285", outline="#9183aa", width=2)
    d.rounded_rectangle((145, 147, 220, 239), radius=13, fill="#81759c")
    d.rounded_rectangle((129, 144, 146, 245), radius=8, fill="#a294bc")
    d.rounded_rectangle((218, 144, 235, 245), radius=8, fill="#a294bc")
    d.rounded_rectangle((149, 128, 216, 146), radius=8, fill="#a294bc")
    d.ellipse((470, 218, 573, 295), fill="#202d28")
    d.ellipse((468, 215, 571, 287), fill="#6e634e", outline="#8e7c60", width=2)
    d.rounded_rectangle((501, 235, 529, 255), radius=3, fill="#a7b2a0")
    d.ellipse((537, 240, 549, 252), fill="#d1c9ad")
    d.rounded_rectangle((294, 49, 561, 91), radius=12, fill="#1d2c2b")
    for x in (302, 386, 470):
        d.rounded_rectangle((x, 53, x+79, 82), radius=8, fill="#536c63", outline="#647d73")
    d.line((95, 39, 245, 39), fill="#83aba4", width=5)
    d.line((559, 39, 681, 39), fill="#83aba4", width=5)
    for x, y in ((72, 82), (718, 71), (83, 330), (705, 348)):
        d.ellipse((x-15, y-15, x+15, y+15), fill="#566858")
        for dx, dy in ((0, -8), (-8, 0), (8, 0), (0, 8), (0, 0)):
            d.ellipse((x+dx-5, y+dy-5, x+dx+5, y+dy+5), fill="#74927b")
    d.rectangle((746, 155, 769, 248), fill="#242f2a")
    if observation["doorEvent"] or (following and following["doorEvent"] and 0 < following["time"]-time <= 1):
        d.arc((663, 154, 831, 322), 180, 270, fill="#8b9a87", width=2)
        d.line((749, 238, 667, 238), fill="#c2a67c", width=5)
    else:
        d.line((751, 156, 751, 244), fill="#b09b79", width=5)
    label(d, (727, 269), "DOOR", 10, "#a3b3a8", "rm")
    person(d, 183, 190, RESIDENT, "Resident")
    if observation["caregiverVisible"]:
        x, y = 359, 201
        if previous and not previous["caregiverVisible"] and previous["cameraHealth"] == "healthy":
            progress = min(1, (time-observation["time"])/1.4)
            x, y = 710 - 351*progress, 184 + 17*progress
        if following and following["caregiverVisible"] is False:
            progress = max(0, 1 - (following["time"]-time)/1.4)
            x, y = 359 + 376*progress, 201 - 17*progress
        person(d, round(x), round(y), CAREGIVER, "Caregiver")
    if observation["peopleCount"] > observation["expectedPeopleCount"]:
        start = next(row["time"] for row in SCENARIO["observations"] if row["peopleCount"] == 3)
        progress = min(1, (time-start)/1.4)
        person(d, round(727-104*progress), round(178+22*progress), VISITOR, "Visitor")
    for x, color, name in ((38, RESIDENT, "Resident"), (143, CAREGIVER, "Caregiver"), (259, VISITOR, "Visitor")):
        d.ellipse((x, 417, x+8, 425), fill=color)
        label(d, (x+15, 421), name, 12, "#ccd6d0", "lm")
    label(d, (763, 421), "SIMULATED ROOM VIEW", 11, "#a2b2ae", "rm")
    return image


def size(value):
    for length in range(1, 9):
        if value < (1 << (7*length))-1:
            return (value | (1 << (7*length))).to_bytes(length, "big")
    raise ValueError("EBML element is too large")


def element(tag, data):
    if isinstance(data, str):
        data = data.encode()
    if isinstance(data, int):
        data = data.to_bytes(max(1, (data.bit_length()+7)//8), "big")
    return bytes.fromhex(tag) + size(len(data)) + data


def vp8(image):
    output = BytesIO()
    image.save(output, "WEBP", quality=68, method=4)
    content = output.getvalue()
    if content[12:16] != b"VP8 ":
        raise ValueError("Expected a lossy WebP frame")
    length = int.from_bytes(content[16:20], "little")
    return content[20:20+length]


def main():
    e = element
    rows = SCENARIO["observations"]
    duration = SCENARIO["duration"] * 1000
    header = e("1a45dfa3", e("4286", 1) + e("42f7", 1) + e("42f2", 4) + e("42f3", 8)
               + e("4282", "webm") + e("4287", 2) + e("4285", 2))
    info = e("1549a966", e("2ad7b1", 1000000) + e("4489", struct.pack(">d", duration))
             + e("4d80", "CareCircle") + e("5741", "CareCircle"))
    track = e("ae", e("d7", 1) + e("73c5", 1) + e("83", 1) + e("86", "V_VP8")
              + e("e0", e("b0", WIDTH) + e("ba", HEIGHT)))
    segment = bytearray(info + e("1654ae6b", track))
    cues = bytearray()
    row = 0
    for start in range(0, duration, 1000):
        cluster = bytearray(e("e7", start))
        times = range(start, start+1000, 100) if any(
            abs(start - observation["time"]*1000) <= 2000 and observation["doorEvent"]
            for observation in rows
        ) else (start,)
        for ms in times:
            while row + 1 < len(rows) and rows[row+1]["time"]*1000 <= ms:
                row += 1
            previous = rows[row-1] if row else None
            following = rows[row+1] if row+1 < len(rows) else None
            payload = vp8(frame(ms/1000, rows[row], previous, following))
            cluster.extend(e("a3", struct.pack(">BhB", 129, ms-start, 128) + payload))
        cues.extend(e("bb", e("b3", start) + e("b7", e("f7", 1) + e("f1", len(segment)))))
        segment.extend(e("1f43b675", cluster))
    segment.extend(e("1c53bb6b", cues))
    (ASSETS / "care-room.webm").write_bytes(header + e("18538067", segment))
    frame(0, rows[0], None, rows[1]).save(ASSETS / "care-room.webp", quality=88)
    print(f"Generated {duration/1000:g}s of sample footage in {ASSETS}")


if __name__ == "__main__":
    main()
