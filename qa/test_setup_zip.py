import os,sys,unittest,tempfile,subprocess
from pathlib import Path

class FreshOnly(unittest.TestCase):
    @unittest.skipUnless(os.name=='nt' and os.environ.get('QS_RELEASE_ZIP'), 'Windows release ZIP required')
    def test_fresh(self):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True,dir=os.environ['TMPDIR']) as d:
            home=Path(d).resolve();(home/'config.yaml').write_text('{}')
            env=dict(os.environ,HERMES_HOME=d,LOCALAPPDATA=d,USERPROFILE=d,HOME=d)
            env.pop('HERMES_PROFILE',None)
            zipfile=Path(os.environ['QS_RELEASE_ZIP']).resolve()
            def run(path,*args):
                return subprocess.run([sys.executable,'-B',str(Path(__file__).resolve().parents[1]/'setup_zip.py'),str(path),*args],cwd=d,env=env,capture_output=False).returncode
            dst=home/'plugins/quota-switch'
            self.assertEqual(run(zipfile),0);self.assertFalse(dst.exists())
            bad=home/'bad.zip';bad.write_bytes(zipfile.read_bytes()+b'x')
            self.assertNotEqual(run(bad,'--install'),0);self.assertFalse(dst.exists())
            mirror=home/'desktop-plugins/quota-switch';mirror.mkdir(parents=True)
            self.assertNotEqual(run(zipfile,'--install'),0);self.assertFalse(dst.exists());mirror.rmdir()
            self.assertEqual(run(zipfile,'--install'),0);self.assertTrue((dst/'desktop/plugin.js').is_file())
            original=(dst/'__init__.py').read_bytes()
            self.assertNotEqual(run(zipfile,'--install'),0);self.assertEqual(original,(dst/'__init__.py').read_bytes())
            self.assertEqual((home/'config.yaml').read_text(),'{}')
if __name__=='__main__': unittest.main()
