"""Offline /qsswitch SDK dispatch. Only synthetic profiles and a simulated CLI."""
import os
import runpy
import subprocess
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from hermes_sdk.services import SessionOrigin
from hermes_sdk.testing import FakeServices, FakeSession, TestHost


SOURCE = Path(__file__).resolve().parents[1] / '__init__.py'
LIST = ('auth', 'list', 'openai-codex')
WRITE = ('auth', 'priority', 'openai-codex', 'abcde2', '0')
ROWS = [('Alpha', 'abcde1'), ('Beta Team', 'abcde2'), ('Gamma', 'abcde3')]


def listing(rows):
    return f'openai-codex ({len(rows)} credentials):\n' + '\n'.join(
        f' #{i+1} {label} oauth id={key} priority={i} ok'
        for i, (label, key) in enumerate(rows))


class SwitchHostTest(unittest.TestCase):
    def start(self, mock):
        self.addCleanup(mock.stop)
        return mock.start()

    def setUp(self):
        self.block = self.start(patch.object(subprocess, 'Popen', side_effect=AssertionError))
        self.addCleanup(self.block.assert_not_called)
        self.run_cli = self.start(patch.object(subprocess, 'run', side_effect=self.invoke))
        module = runpy.run_path(str(SOURCE))
        self.plugin = module['plugin']
        self.clock = Mock(monotonic=Mock(return_value=100.0))
        namespace = module['switch'].__globals__
        namespace['time'] = self.clock
        self.home = FakeServices()
        self.addCleanup(self.home.dispose)
        self.root = self.home.profile_home.resolve()
        self.exe = self.root / 'fake-hermes.exe'
        namespace['shutil'] = SimpleNamespace(which=Mock(return_value=str(self.exe)))
        namespace['os'] = SimpleNamespace(name=os.name, environ={
            'HERMES_PROFILE': 'wrong', 'HERMES_HOME': 'wrong'})
        self.start(patch.object(Path, 'is_file', lambda path: path.name == 'config.yaml'))
        self.calls = []
        self.rows = ROWS.copy()
        self.on_list = lambda: listing(self.rows)
        self.config = lambda home: str(home / 'config.yaml')
        self.on_write = lambda: self.rows.insert(0, self.rows.pop(1))
        self.host = self.new_host()

    def new_host(self, *, home=None, surface='mobile', sid='chat', key='route', origin=None):
        session = FakeSession(sid, surface=surface, key=key, origin=origin)
        services = FakeServices(session=session, profile_home=home or self.root)
        host = TestHost(self.plugin, services=services)
        self.addCleanup(host.dispose)
        return host

    def invoke(self, argv, **kwargs):
        args = tuple(argv[1:])
        home = kwargs['cwd']
        self.calls.append(args)
        if args == ('config', 'path'):
            output = self.config(home)
        elif args == LIST:
            output = self.on_list()
        elif args[:3] == WRITE[:3] and args[3:] == (self.rows[1][1], '0'):
            self.on_write()
            output = ''
        else:
            raise AssertionError('Unexpected mock CLI arguments')
        return SimpleNamespace(stdout=output)

    def ask(self, args='', host=None):
        if args.endswith(' confirm'):
            args += ' ' + getattr(self,'code','000000000000')
        reply = (host or self.host).run_command('/qsswitch', args)
        self.assertIsInstance(reply, str)
        if 'Confirm within' in reply:
            self.code=reply.split()[-1]
            self.assertRegex(self.code, r'^[a-f0-9]{12}$')
        for hidden in ('abcde', 'RAW_FAILURE', str(self.root)):
            self.assertNotIn(hidden, reply)
        return reply

    def writes(self):
        return [args for args in self.calls if args[:2] == ('auth', 'priority')]

    def test_dispatch_profile_argv_readback_and_replay(self):
        self.assertIn('1. Alpha ★\n2. Beta Team', self.ask())
        self.assertIn('/qsswitch 2 confirm', self.ask('2'))
        self.assertFalse(self.writes())
        self.assertIn('Verified preferred login: Beta Team', self.ask('2 confirm'))
        self.assertIn('Not confirmed', self.ask('2 confirm'))
        self.assertIn('2. Beta Team ★', self.ask())
        self.assertEqual(self.calls, [arg for cmd in (LIST, LIST, LIST, WRITE, LIST, LIST)
                                      for arg in (('config', 'path'), cmd)])
        for call in self.run_cli.call_args_list:
            argv, = call.args
            self.assertIsInstance(argv, list)
            self.assertEqual(argv[0], str(self.exe))
            self.assertEqual(call.kwargs['cwd'], self.root)
            env = call.kwargs['env']
            self.assertEqual(env['HERMES_HOME'], str(self.root))
            self.assertNotIn('HERMES_PROFILE', env)
            self.assertFalse(call.kwargs.get('shell'))
            self.assertTrue(call.kwargs['check'])
            self.assertEqual(call.kwargs['stdin'], subprocess.DEVNULL)

    def test_profile_and_session_boundaries(self):
        other = FakeServices()
        self.addCleanup(other.dispose)
        self.assertIn('Confirm within', self.ask('2'))
        for changes in (dict(home=other.profile_home), dict(sid='other'), dict(key='other'),
                        dict(surface='local')):
            with self.subTest(changes=changes):
                self.assertIn('Not confirmed', self.ask('2 confirm', self.new_host(**changes)))
        self.assertEqual(self.calls, [('config', 'path'), LIST])
        self.assertIn('Verified', self.ask('2 confirm'))

    def test_origin_user(self):
        def client(user):
            return self.new_host(origin=SessionOrigin('mobile', 'room', 'dm', user_id=user))
        self.assertIn('Confirm within', self.ask('2', client('one')))
        self.assertIn('Not confirmed', self.ask('2 confirm', client('two')))
        self.assertFalse(self.writes())

    def test_shared_or_missing_session(self):
        for host in (self.new_host(sid='', key=''), self.new_host(surface='discord'),
                     self.new_host(surface='unknown'), self.new_host(origin=SessionOrigin(
                         'mobile', 'room', 'group'))):
            for args in ('', '2', '2 confirm'):
                self.assertIn('private', self.ask(args, host))
        self.run_cli.assert_not_called()

    def test_invalid_syntax(self):
        for args in ('0', '02', '-1', '+2', '２', '10000', '2 CONFIRM', 'confirm',
                     '2 confirm extra', '2; exit', '2\x00', '2 --help'):
            with self.subTest(args=args):
                self.assertIn('Usage:', self.ask(args))
        self.run_cli.assert_not_called()
        self.assertIn('Already preferred', self.ask('1'))
        self.assertIn('Could not verify', self.ask('9999'))
        self.assertFalse(self.writes())

    def test_conflicting_request_consumes_pending(self):
        for next_args in ('3', '', '3 confirm'):
            with self.subTest(next_args=next_args):
                self.assertIn('Confirm within', self.ask('2'))
                self.ask(next_args)
                for args in ('2 confirm', '3 confirm'):
                    self.assertIn('Not confirmed', self.ask(args))
        self.assertFalse(self.writes())

    def test_expiry_boundary(self):
        for now in (190, 191, 189.999):
            self.clock.monotonic.return_value = 100
            self.assertIn('Confirm within', self.ask('2'))
            self.clock.monotonic.return_value = now
            reply = self.ask('2 confirm')
            if now >= 190:
                self.assertIn('Not confirmed', reply)
                self.assertFalse(self.writes())
            else:
                self.assertIn('Verified', reply)

    def test_slow_inventory(self):
        self.ask('2')
        def slow():
            self.clock.monotonic.return_value = 190
            return listing(self.rows)
        self.on_list = slow
        self.assertIn('expired', self.ask('2 confirm'))
        self.assertFalse(self.writes())

    def test_config_mismatch_before_write(self):
        self.ask('2')
        self.config = lambda home: str(home / ('wrong.yaml' if self.calls.count(LIST) == 2
                                               else 'config.yaml'))
        self.assertIn('Could not verify', self.ask('2 confirm'))
        self.assertEqual(self.calls.count(LIST), 2)
        self.assertFalse(self.writes())
        self.assertIn('Not confirmed', self.ask('2 confirm'))

    def test_expiry_during_final_profile_check(self):
        self.ask('2')
        def slow_config(home):
            if self.calls.count(LIST) == 2:
                self.clock.monotonic.return_value = 191
            return str(home / 'config.yaml')
        self.config = slow_config
        self.ask('2 confirm')
        self.assertFalse(self.writes())

    def test_same_number_reused_after_replacement(self):
        self.assertIn('Beta Team', self.ask('2'))
        old=self.code
        self.rows[1] = ('Delta', 'abcde4')
        self.assertIn('Delta', self.ask('2'))
        self.assertNotEqual(old,self.code)
        self.code=old
        # A delayed reply to the first prompt must not authorize Delta.
        self.ask('2 confirm')
        self.assertFalse(self.writes())

    def test_bare_confirmation_refused(self):
        self.ask('2')
        self.assertIn('Not confirmed',self.host.run_command('/qsswitch','2 confirm'))
        self.assertFalse(self.writes())

    def test_origin_chat_change(self):
        def client(room):
            return self.new_host(origin=SessionOrigin('mobile', room, 'dm', user_id='one'))
        self.assertIn('Confirm within', self.ask('2', client('first')))
        self.ask('2 confirm', client('second'))
        self.assertFalse(self.writes())

    def test_busy_during_read(self):
        replies = []

        def nested():
            replies.append(self.ask('2 confirm'))
            return listing(self.rows)

        self.ask('2')
        self.on_list = nested
        self.assertIn('Verified', self.ask('2 confirm'))
        self.assertEqual(replies, ['Busy. Try again later.'] * 2)
        self.assertEqual(self.writes(), [WRITE])

    def test_untrusted_inventory(self):
        for output in (listing(ROWS).replace('3 credentials', '2 credentials'),
                       listing(ROWS).replace('priority=1', 'priority=0'),
                       listing(ROWS).replace('abcde2', 'abcde1'),
                       listing(ROWS).replace('Beta Team', 'ALPHA'),
                       listing(ROWS).replace('abcde2', '123456'),
                       listing(ROWS).replace('Gamma', 'ABCDE2'),
                       'RAW_FAILURE'):
            with self.subTest(output=output):
                self.on_list = Mock(return_value=output)
                self.assertNotIn('Confirm within', self.ask('2'))
                self.assertIn('Not confirmed', self.ask('2 confirm'))
                self.assertFalse(self.writes())

    def test_inventory_changed_before_confirmation(self):
        for replacement in (('Delta', 'abcde2'), ('Beta Team', 'abcde4')):
            self.rows = ROWS.copy()
            self.assertIn('Confirm within', self.ask('2'))
            self.rows[1] = replacement
            self.assertIn('Order changed', self.ask('2 confirm'))
            self.assertFalse(self.writes())

    def test_failed_read_consumes_request_and_unlocks(self):
        self.ask('2')
        self.on_list = Mock(side_effect=TimeoutError('RAW_FAILURE'))
        self.assertIn('Could not verify', self.ask('2 confirm'))
        self.assertIn('Not confirmed', self.ask('2 confirm'))
        self.assertFalse(self.writes())

    def test_uncertain_write_or_bad_readback_never_retries(self):
        def changed():
            self.rows[:] = [ROWS[1], ROWS[0], ('Other', 'abcde3')]

        def unreadable():
            self.on_list = Mock(side_effect=OSError('RAW_FAILURE'))

        for action in (Mock(side_effect=TimeoutError('RAW_FAILURE')), lambda: None,
                       changed, unreadable):
            with self.subTest(action=action):
                self.calls.clear()
                self.rows = ROWS.copy()
                self.on_write = action
                self.assertIn('Confirm within', self.ask('2'))
                self.assertIn('Could not verify', self.ask('2 confirm'))
                self.assertIn('Not confirmed', self.ask('2 confirm'))
                self.assertEqual(self.writes(), [WRITE])


if __name__ == '__main__':
    unittest.main()
