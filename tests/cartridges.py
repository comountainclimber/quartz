"""Build with Python alone and verify the original public cartridge IDs."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'homebrew'))
import pulse
import starter


class Cartridges(unittest.TestCase):
    def test_release_bytes(self):
        with tempfile.TemporaryDirectory() as temp:
            script = shutil.copy(ROOT / 'homebrew/orbit.py', temp)
            subprocess.run([sys.executable, script], check=True, stdout=subprocess.PIPE)
            files = {'Orbit.nes': (Path(temp) / 'Orbit.nes').read_bytes(),
                     'Pulse.gb': pulse.build(False), 'Pulse.gbc': pulse.build(True)}
        public = json.loads((ROOT / 'production/objects.json').read_text())['objects']
        for name, data in files.items():
            self.assertEqual(sha256(data).hexdigest(), public[name].split('.')[0])

    def test_starter(self):
        for color in [False, True]:
            data = starter.make(color)
            self.assertEqual(data, starter.make(color))
            self.assertEqual(len(data), 32768)
            self.assertEqual(data[0x143], 0xc0 if color else 0)
            self.assertEqual(data[0x134:0x134+15].rstrip(b'\0').decode(),
                             starter.TITLE + (' COLOR' if color else ''))
            self.assertEqual((sum(data[0x134:0x14e])+25) & 255, 0)
            self.assertEqual(int.from_bytes(data[0x14e:0x150], 'big'),
                             (sum(data[:0x14e])+sum(data[0x150:])) & 65535)
            self.assertNotEqual(data, pulse.build(color))

    def test_customization(self):
        default = pulse.build(True)
        self.assertNotEqual(default, pulse.build(True, title='JAZZ9', course=[2]*32))
        self.assertEqual(default, pulse.build(True))
        for args in [dict(title=''), dict(title='TOO MANY!!!'), dict(course=[1]*31),
                     dict(course=[3]*32), dict(ink=['zzzzzz']*16)]:
            with self.assertRaises(ValueError):
                pulse.build(True, **args)


if __name__ == '__main__':
    unittest.main()
