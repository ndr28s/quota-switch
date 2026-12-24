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


if __name__ == '__main__':
    unittest.main()
