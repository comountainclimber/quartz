"""Refresh the Cargo license inventory and assemble distributable notices offline."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'apps/web/notices'
REPORT = ROOT / 'THIRD_PARTY_LICENSES.md'
SOURCE = 'option-ext-0.2.0.crate'
SOURCE_HASH = '04744f49eae99ab78e0d5c0b603ab218f515ea8cfe5a456d7629ad883a3b6e7d'
TETANES_REV = '515b40f50af02a0399aac0efc02f86c80e7bf015'
MIT = {
    'MIT', 'MIT OR Apache-2.0', 'Apache-2.0 OR MIT', 'MIT/Apache-2.0',
    '0BSD OR MIT OR Apache-2.0', 'MIT OR Zlib OR Apache-2.0', 'Unlicense OR MIT',
}


def review(name, version, license_id):
    if license_id in MIT:
        return 'MIT'
    if (name, license_id) == ('r-efi', 'MIT OR Apache-2.0 OR LGPL-2.1-or-later'):
        return 'MIT'
    if (name, license_id) == ('unicode-ident', '(MIT OR Apache-2.0) AND Unicode-3.0'):
        return 'MIT AND Unicode-3.0'
    if (name, license_id) == ('zlib-rs', 'Zlib'):
        return 'Zlib'
    if (name, version, license_id) == ('option-ext', '0.2.0', 'MPL-2.0'):
        return 'MPL-2.0'
    raise SystemExit(f'License review required for {name} {version} ({license_id})')


def texts(folder, name, version, selected):
    if name == 'tetanes-core':
        rev = json.loads((folder / '.cargo_vcs_info.json').read_text())['git']['sha1']
        if rev != TETANES_REV:
            raise SystemExit('Update the pinned TetaNES notices and review provenance.')
        return [(ROOT / f'docs/licenses/{name}-{version}-MIT.txt').read_text()]
    files = sorted(p for p in folder.iterdir() if p.is_file() and
                   p.name.upper().startswith(('LICENSE', 'NOTICE', 'COPYRIGHT', 'AUTHORS', 'COPYING')))
    if name == 'tracing-core':
        files.append(folder / 'src/spin/LICENSE')
    notices = [f'{p.relative_to(folder)}\n{p.read_text()}' for p in files]
    combined = '\n'.join(notices).lower()
    needles = {'MIT': 'permission is hereby granted', 'Unicode-3.0': 'unicode',
               'MPL-2.0': 'mozilla public license', 'Zlib': 'origin of this software'}
    for term in selected.split(' AND '):
        if needles[term] not in combined:
            raise SystemExit(f'Missing {term} notice for {name} {version}')
    return notices


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='check the tracked inventory without writing')
    args = parser.parse_args()
    metadata = json.loads(subprocess.check_output(
        ['cargo', 'metadata', '--offline', '--locked', '--format-version', '1'], cwd=ROOT))
    artifacts = {}
    sections = []
    rows = ['| Crate | Version | Declared | Selected |', '|---|---|---|---|']
    count = 0
    for pkg in sorted(metadata['packages'], key=lambda p: (p['name'], p['version'])):
        if pkg['id'] in metadata['workspace_members']:
            continue
        if pkg['source'] != 'registry+https://github.com/rust-lang/crates.io-index':
            raise SystemExit(f"Unreviewed package source for {pkg['name']}")
        folder = Path(pkg['manifest_path']).parent
        name, version, declared = pkg['name'], pkg['version'], pkg['license']
        selected = review(name, version, declared)
        url = f'https://crates.io/crates/{name}/{version}'
        rows.append(f'| [{name}]({url}) | {version} | {declared} | {selected} |')
        sections.append(f'===== {name} {version} ({selected}) =====\n{url}')
        sections.extend(texts(folder, name, version, selected))
        if name == 'option-ext':
            archive = folder.parents[2] / 'cache' / folder.parent.name / SOURCE
            data = archive.read_bytes()
            if hashlib.sha256(data).hexdigest() != SOURCE_HASH:
                raise SystemExit('Unrecognized option-ext source archive')
            artifacts[SOURCE] = data
        count += 1
    if SOURCE not in artifacts:
        raise SystemExit('Review option-ext exception and update distribution notes.')
    docs = Path(subprocess.check_output(['rustc', '--print', 'sysroot'], text=True).strip()) / 'share/doc/rust'
    artifacts['rust-library.html'] = (docs / 'COPYRIGHT-library.html').read_bytes()
    header = f"""Quartz third-party notices

We use the MIT option where available. Some texts also list alternate terms.
The adjacent file {SOURCE} contains the unmodified MPL-2.0 source for
option-ext 0.2.0. Download it from this notices folder and unpack it as tar.gz.
It is also available from https://static.crates.io/crates/option-ext/{SOURCE}

TetaNES credits Joel Yliluoma, copyright (C) 2011, for the NTSC filter example.
The adjacent rust-library.html contains the Rust standard library notices."""
    artifacts['index.txt'] = ('\n\n'.join([header] + sections) + '\n').encode()
    marker = '<!-- generated -->\n'
    prefix, sep, _ = REPORT.read_text().partition(marker)
    if not sep:
        raise SystemExit('Missing inventory marker')
    report = prefix + sep + '\n' + '\n'.join(rows) + '\n'
    if args.check:
        if REPORT.read_text() != report:
            raise SystemExit('Inventory out of date. Run python3 scripts/licenses.py and review the diff.')
    else:
        OUTPUT.mkdir(parents=True, exist_ok=True)
        for filename, data in artifacts.items():
            (OUTPUT / filename).write_bytes(data)
        REPORT.write_text(report)
    print(f'Checked {count} third-party Cargo packages.')


if __name__ == '__main__':
    main()
