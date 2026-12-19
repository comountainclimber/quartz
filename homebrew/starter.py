"""Rush • a Pulse remix. Run with python3 homebrew/starter.py. CC0-1.0."""
from hashlib import sha256
from pathlib import Path

from pulse import build, colors

TITLE = 'RUSH'
# L = left, C = center, R = right. Read each row from left to right.
COURSE = (
    'CLCRCLCR',
    'RCLLCRRC',
    'CLRLCRLC',
    'RCLCRLCC',
)
# Game Boy Color only. Each group uses four RGB colors, dark to light.
INK = colors.copy()
INK[0:4] = ['160d31', '47166c', '995dce', 'f0deff']  # Sky and lanes
INK[12:16] = ['000000', '286661', '0de2a0', 'edffbe']  # Diamonds


def make(cgb):
    sequence = ''.join(COURSE)
    if any(lane not in 'LCR' for lane in sequence):
        raise ValueError('Course uses L, C and R only')
    return build(cgb, title=TITLE, course=['LCR'.index(c) for c in sequence], ink=INK)


if __name__ == '__main__':
    out = Path(__file__).resolve().parents[1] / 'target' / 'cartridges'
    out.mkdir(parents=True, exist_ok=True)
    for color, suffix in [(False, '.gb'), (True, '.gbc')]:
        data = make(color)
        dest = out / (TITLE.title() + suffix)
        dest.write_bytes(data)
        print(dest, len(data), 'bytes', sha256(data).hexdigest())
