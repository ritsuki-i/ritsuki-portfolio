from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"

# Preserve the supplied originals. Only images actually referenced by the
# application receive an optimized copy.
sources = [
    *(PUBLIC / "img/thumbnail" / name for name in
      ("AirCursor.png", "PiPi_Room.png", "visual_stack.png", "cook_with.png")),
    *(PUBLIC / "avatar-reference" / (name + ".png") for name in
      ("front", "left", "back", "right")),
    *(PUBLIC / path for path in (
        "img/myicon.png", "img/cookwith-icon.png", "img/ojitrans.jpg",
        "img/unitygameicon.jpeg", "img/Gwebapp.png", "img/TravelRecorderIcon.png",
        "img/StatusCode-icon.png", "img/VisualStack.png", "img/PiedPiperlogo.png",
        "img/Creating-stylish-pigeons.png", "img/AirCursor-icon.png",
        "textures/python-logo.png", "textures/github.png",
        "textures/html.png", "textures/css.png", "textures/Threejs.jpg",
        "textures/unity.jpeg", "textures/pytorch.jpg",
        "textures/side.jpeg",
    )),
    ROOT / "src/medals.png",
]

for source in sources:
    target = source.with_suffix(".webp")
    with Image.open(source) as image:
        image = image.convert("RGBA" if "A" in image.getbands() or "transparency" in image.info else "RGB")
        if source.parent.name == "thumbnail":
            image.thumbnail((1440, 1440), Image.Resampling.LANCZOS)
        image.save(target, "WEBP", quality=88, method=6, exact=True)
    print(f"{source.relative_to(ROOT)} {source.stat().st_size} -> {target.stat().st_size}")
