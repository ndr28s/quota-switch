"""Run SDK -> installed CLI against a disposable pool. No real logins or network needed."""
import json
import os
from pathlib import Path
import runpy
import tempfile
from unittest.mock import patch
from hermes_sdk.testing import TestHost, FakeServices


def check():
    if not __debug__:
        raise RuntimeError('Assertions required')
    module = runpy.run_path(str(Path(__file__).resolve().parents[1]/'__init__.py'))
    with tempfile.TemporaryDirectory(dir=os.environ['TMPDIR']) as tmp:
        home = Path(tmp).resolve()
        env = {k:v for k,v in os.environ.items() if k.upper() in {
            'PATH','SYSTEMROOT','WINDIR','PATHEXT','COMSPEC','SYSTEMDRIVE','PYTHONPATH'}}
        for key in ('HOME','USERPROFILE','APPDATA','LOCALAPPDATA','TMPDIR','TEMP','TMP','HERMES_HOME','CODEX_HOME'):
            env[key] = str(home)
        env['HTTPS_PROXY'] = env['HTTP_PROXY'] = 'http://127.0.0.1:1'
        with patch.dict(os.environ,env,clear=True):
            (home/'config.yaml').write_text('{}',encoding='utf8')
            store = home/'auth.json'
            pool = [dict(provider='openai-codex',auth_type='oauth',id=ident,source='manual',
                         label=label,priority=i)
                    for i,(ident,label) in enumerate([('aaa001','One'),('bbb002','Two')])]
            store.write_text(json.dumps({'credential_pool':{'openai-codex':pool}}),encoding='utf8')
            services = FakeServices(surface='mobile',session_id='isolated',profile_home=home)
            with TestHost(module['plugin'],services=services) as host:
                def call(args):
                    return host.run_command('/qsswitch',args)
                assert '1. One ★' in call(''), 'isolated list failed'
                print('Isolated pool visible')
                prompt = call('2')
                assert '/qsswitch 2 confirm ' in prompt
                confirm = prompt.splitlines()[-1].split(' ',1)[1]
                assert 'Verified preferred login: Two' in call(confirm), 'confirmation failed'
                assert '2. Two ★' in call('')
                assert 'Not confirmed' in call(confirm)
                rows = json.loads(store.read_text(encoding='utf8'))['credential_pool']['openai-codex']
                assert {x['label']:x['priority'] for x in rows} == {'Two':0,'One':1}
                print('PASS: SDK dispatch, CLI priority, readback, stable numbering, replay rejection')


if __name__ == '__main__':
    check()
