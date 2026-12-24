"""Windows, Python 3.12+. Check or stage the verified 0.11.1 beta; no enable or restart."""
import argparse,hashlib,io,os,re,shutil,subprocess,tempfile,zipfile
from pathlib import Path

SHA='12f2c065704f3d7fb1eb1c0c4f72a61856a1d8e980b79b63f9b316974a03c0da'
FILES=('plugin.yaml','__init__.py','desktop/plugin.js')


def check(ok, why):
    if not ok: raise SystemExit(why)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip',type=Path);parser.add_argument('--install',action='store_true')
    args=parser.parse_args()
    check(os.name=='nt' and hasattr(Path,'is_junction'),'Requires Windows and Python 3.12+')
    check(args.zip.stat().st_size<1000000,'Unexpected size')
    raw=args.zip.read_bytes();check(hashlib.sha256(raw).hexdigest()==SHA,'Not the verified 0.11.1 ZIP')
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        check(z.testzip() is None and z.namelist()==['INSTALL.txt']+['quota-switch/'+f for f in FILES],'Wrong layout')
        files={f:z.read('quota-switch/'+f) for f in FILES}
    exe=shutil.which('hermes.exe')
    check(exe and Path(exe).is_absolute(),'Hermes CLI not found')
    def cli(*argv):
        return subprocess.check_output([exe,*argv],timeout=30,encoding='utf8',env=dict(os.environ,PYTHONUTF8='1',NO_COLOR='1')).strip()
    default=Path(os.environ['LOCALAPPDATA'])/'hermes'
    home=Path(os.environ.get('HERMES_HOME') or default)
    check(home.is_absolute() and os.environ.get('HERMES_PROFILE','default')=='default','Use manual setup for named profiles')
    config=home/'config.yaml'
    base=home/'plugins';target=base/'quota-switch'
    def vacant():
        for path in [target,home/'desktop-plugins/quota-switch',default/'desktop-plugins/quota-switch',default/'plugins/quota-switch']:
            check(not os.path.lexists(path),'Existing package or mirror: stop. Do not overwrite.')
            for parent in path.parents:
                check(not parent.is_symlink() and not parent.is_junction(),'Linked directory: stop')
    vacant()
    version=re.search(r'Hermes Agent v([0-9]+)[.]([0-9]+)[.]([0-9]+)',cli('--version'))
    check(version and tuple(map(int,version.groups()))>=(1,1,0),'Requires Hermes 1.1.0+')
    check(config.is_file() and Path(cli('config','path')).resolve()==config.resolve(),'Profile mismatch or no config')
    vacant();print('Verified 0.11.1. Destination:',target)
    if not args.install:
        print('Check only. Quit Desktop and repeat with --install for a new installation.');return
    base.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=home) as tmp:
        stage=Path(tmp)/'quota-switch';(stage/'desktop').mkdir(parents=True)
        for name,data in files.items(): (stage/name).write_bytes(data)
        vacant();stage.rename(target)  # Windows rename refuses an existing destination.
    check(all((target/n).read_bytes()==data for n,data in files.items()),'File comparison failed')
    print('Files staged. Review INSTALL.txt for enablement. No settings changed by this helper.')


if __name__=='__main__':main()
