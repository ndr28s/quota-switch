"""Offline SDK dispatch tests. No credentials or network required."""
import runpy
import unittest
from pathlib import Path
from unittest.mock import Mock

from hermes_sdk.models import AccountUsage, UsageWindow
from hermes_sdk.testing import FakeServices, TestHost


class QuotaTest(unittest.TestCase):
    def setUp(self):
        self.models = Mock()
        self.models.account_usage.return_value = AccountUsage(
            provider='openai-codex', title='private', fetched_at=1,
            windows=(UsageWindow('Weekly', 65, 1900000000), UsageWindow('Session', 0),
                     UsageWindow('private', 100, scope='model')))

    def ask(self, args='', surface='mobile'):
        src = Path(__file__).resolve().parents[1] / '__init__.py'
        self.assertTrue(src.exists(), 'Missing chat plugin')
        plugin = runpy.run_path(str(src))['plugin']
        with TestHost(plugin, services=FakeServices(surface=surface, models=self.models)) as host:
            return host.run_command('/qsquota', args)

    def test_limits(self):
        text = self.ask()
        self.assertIn('Weekly: 35%', text)
        self.assertIn('5 hours: 100%', text)
        self.assertIn('UTC', text)
        self.assertNotIn('private', text)
        self.models.account_usage.assert_called_once_with('openai-codex')

    def test_no_write_or_shared_channel(self):
        self.assertIn('Usage:', self.ask('switch 2'))
        self.assertIn('private', self.ask(surface='discord'))
        self.models.account_usage.assert_not_called()

    def test_unknown(self):
        self.models.account_usage.side_effect = RuntimeError('private')
        self.assertEqual(self.ask(), 'Codex limits unavailable.')

    def test_local_session_from_phone(self):
        self.assertIn('주간: 35%', self.ask('ko', 'local'))

    def test_locale(self):
        self.assertIn('주간: 35%', self.ask('ko', 'webapp'))




class SwitchTest(unittest.TestCase):
    def setUp(self):
        from types import SimpleNamespace as NS
        self.module = runpy.run_path(str(Path(__file__).resolve().parents[1]/'__init__.py'))
        self.switch = self.module['switch']
        self.ctx = NS(platform='mobile', session_id='chat', session_key='key',
                      session=NS(origin=None), services=NS(profile_home=Path.cwd()))
        self.rows = [('Alpha','abcde1'),('Beta','abcde2')]
        self.writes = []
        def cli(home,*args,deadline=None):
            if args[1] == 'priority':
                self.writes.append(args)
                self.rows.reverse()
                return ''
            return 'openai-codex (2 credentials):\n'+'\n'.join(
                f' #{i+1} {n} oauth id={key} priority={i} ok' for i,(n,key) in enumerate(self.rows))
        self.switch.__globals__['_cli'] = Mock(side_effect=cli)

    def ask(self, args):
        if args.endswith(' confirm'):
            args += ' ' + getattr(self,'code','000000000000')
        out = self.switch(self.ctx,args)
        if 'Confirm within' in out:
            self.code=out.split()[-1]
        return out

    def test_verified_once(self):
        self.assertIn('2. Beta',self.ask(''))
        self.assertIn('/qsswitch 2 confirm',self.ask('2'))
        self.assertFalse(self.writes)
        self.assertIn('Verified',self.ask('2 confirm'))
        self.assertIn('★',self.ask(''))
        self.ask('2 confirm')
        self.assertEqual(self.writes,[('auth','priority','openai-codex','abcde2','0')])
        self.assertNotIn('abcde',self.ask(''))

    def test_drift_and_session(self):
        self.ask('2'); self.ctx.session_id='other'; self.ask('2 confirm')
        self.ctx.session_id='chat'; self.rows[1]=('Changed','abcde2'); self.ask('2 confirm')
        self.assertFalse(self.writes)

    def test_expired(self):
        from unittest.mock import patch
        with patch('time.monotonic',return_value=1): self.ask('2')
        with patch('time.monotonic',return_value=92): self.ask('2 confirm')
        self.assertFalse(self.writes)

    def test_reject(self):
        self.ctx.platform='discord'; self.ask('2'); self.ask('2 confirm')
        self.ctx.platform='mobile'; self.ctx.session.origin=Mock(chat_type='group'); self.ask('2')
        self.switch.__globals__['_cli'].assert_not_called()
        self.ctx.session.origin=None
        for entry in [('Beta','123456'),('Alpha','abcde2'),('Beta','abcde1')]:
            self.rows[1]=entry;self.ask('2');self.ask('2 confirm')
        self.assertFalse(self.writes)


if __name__ == '__main__':
    unittest.main()
