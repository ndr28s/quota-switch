"""Exercise the manual ZIP layout in a new home. Never accept an existing home."""
import os
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OLD = 'fe4f0b47d290a5382fd3c4223cf17f14aef10a43'
FILES = ('plugin.yaml', '__init__.py', 'desktop/plugin.js')
NAME = 'quota-switch'


def exercise(work):
    home = work / 'home'
    home.mkdir()
    env = dict(os.environ, HERMES_HOME=str(home), PYTHONDONTWRITEBYTECODE='1',
               PYTHONUTF8='1', NO_COLOR='1', TMPDIR=str(work), TEMP=str(work), TMP=str(work))
    env.pop('HERMES_PROFILE', None)

    def cli(*args):
        result = subprocess.run(['hermes', *args], env=env, cwd=work, capture_output=True,
                                encoding='utf-8', errors='replace', timeout=60)
        if result.returncode:
            raise RuntimeError(f'{args}: {result.stdout} {result.stderr}')
        return result.stdout.strip()

    config = Path(cli('config', 'path')).resolve()
    if config != home / 'config.yaml':
        raise RuntimeError('Wrong Hermes home; refusing installation')
    print('Verified isolated home', flush=True)
    target = home / 'plugins' / NAME
    mirror = home / 'desktop-plugins' / NAME
    backup = work / 'backup'
    old = {f: subprocess.check_output(['git', 'show', f'{OLD}:{f}'], cwd=ROOT) for f in FILES}
    new = {f: (ROOT / f).read_bytes() for f in FILES}

    def install(files):
        if os.path.lexists(mirror):
            raise FileExistsError(mirror)
        target.mkdir(parents=True, exist_ok=False)
        (target / 'desktop').mkdir()
        for name, content in files.items():
            with (target / name).open('xb') as stream:
                stream.write(content)

    def verify(files, version):
        assert all((target / f).read_bytes() == data for f, data in files.items())
        info = cli('plugins', 'show', NAME)
        assert 'Status: enabled' in info and 'Source: user' in info
        assert NAME in info and version in info
        print('Verified enabled:', version, flush=True)

    for folder, name in [(mirror, 'plugin.js'), (target, '__init__.py')]:
        folder.mkdir(parents=True)
        sentinel = folder / name
        sentinel.write_bytes(b'custom fixture')
        try:
            install(new)
        except FileExistsError:
            assert sentinel.read_bytes() == b'custom fixture'
        else:
            raise AssertionError('Custom installation overwritten')
        folder.rename(work / folder.parent.name)

    install(new)
    cli('plugins', 'enable', NAME)
    verify(new, '0.11.0')
    cli('plugins', 'disable', NAME)
    target.rename(work / 'fresh')
    install(old)
    cli('plugins', 'enable', NAME)
    verify(old, '0.10.0')
    target.rename(backup)
    install(new)
    verify(new, '0.11.0')
    target.rename(work / 'candidate')
    backup.rename(target)
    verify(old, '0.10.0')
    target.rename(backup)
    install(new)
    cli('plugins', 'disable', NAME)
    assert 'Status: disabled' in cli('plugins', 'show', NAME)
    target.rename(work / 'removed')
    assert not target.exists()
    assert NAME not in cli('plugins', 'list', '--user', '--plain')
    install(new)
    cli('plugins', 'enable', NAME)
    verify(new, '0.11.0')
    print('PASS: collisions, install, upgrade, rollback, disable, remove, reinstall')


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run without Python optimization')
    with tempfile.TemporaryDirectory(prefix='qs-lifecycle-', dir=os.environ['TMPDIR']) as tmp:
        exercise(Path(tmp).resolve())
