"""Quota Switch: private chat quota summary via the public Hermes SDK."""
from datetime import UTC, datetime

from hermes_sdk import Plugin

plugin = Plugin()


@plugin.command('qsquota', 'Check Codex limits without switching logins.', args_hint='[en|ko]')
def quota(ctx, raw_args):
    if ctx.platform not in {'cli', 'tui', 'desktop', 'webapp', 'mobile', 'local'}:
        return 'Use a private Hermes client to check account limits.'
    language = raw_args.strip().lower()
    if language not in {'', 'en', 'ko'}:
        return 'Usage: /qsquota [en|ko]'
    ko = language == 'ko'
    unavailable = 'Codex 한도를 조회할 수 없습니다.' if ko else 'Codex limits unavailable.'
    try:
        report = ctx.services.models.account_usage('openai-codex')
    except Exception:
        return unavailable
    if not report or report.provider != 'openai-codex' or report.unavailable_reason:
        return unavailable
    lines = []
    for key, title in [('Weekly', '주간' if ko else 'Weekly'), ('Session', '5시간' if ko else '5 hours')]:
        matches = [w for w in report.windows if w.label == key and w.scope == 'account']
        if len(matches) != 1:
            continue
        window = matches[0]
        used = window.used_percent
        if type(used) not in (int, float) or not 0 <= used <= 100:
            continue
        line = f'{title}: {100 - used:.4g}%'
        if window.reset_at is not None:
            try:
                reset = datetime.fromtimestamp(window.reset_at, UTC)
            except (TypeError, ValueError, OverflowError, OSError):
                pass
            else:
                line += (' · 초기화 ' if ko else ' · resets ') + reset.strftime('%Y-%m-%d %H:%M UTC')
        lines.append(line)
    if not lines:
        return unavailable
    heading = 'Codex 잔여량 · 계정 미확인' if ko else 'Codex remaining · login not identified'
    return chr(10).join([heading, *lines])

import os
from pathlib import Path
import re
import shutil
import subprocess
import secrets
import threading
import time

_lock = threading.Lock()
_pending = {}


def _cli(home, *args, deadline=None):
    # Resolve only the gateway's packaged CLI or a trusted PATH executable.
    import hermes_sdk
    bundled = Path(hermes_sdk.__file__).resolve().parents[2] / 'bin' / 'hermes.exe'
    exe = bundled if bundled.is_file() else shutil.which('hermes.exe' if os.name == 'nt' else 'hermes', path=os.environ.get('PATH',''))
    if not exe or not Path(exe).is_absolute() or not (home/'config.yaml').is_file():
        raise ValueError
    env = dict(os.environ, HERMES_HOME=str(home), PYTHONUTF8='1', NO_COLOR='1')
    env.pop('HERMES_PROFILE', None)

    def invoke(argv):
        return subprocess.run([str(exe), *argv], env=env, cwd=home, capture_output=True,
                              encoding='utf8', timeout=15, check=True, stdin=subprocess.DEVNULL,
                              creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).stdout.strip()
    if Path(invoke(['config','path'])).resolve() != home/'config.yaml':
        raise ValueError
    if args[:2] == ('auth','priority') and (deadline is None or time.monotonic() >= deadline):
        raise TimeoutError
    return invoke(args)


def _inventory(home):
    header, *lines = _cli(home, 'auth','list','openai-codex').splitlines()
    if not lines or not re.fullmatch(r'openai-codex \('+str(len(lines))+r' credentials?\):',header):
        raise ValueError
    rows = []
    for index, line in enumerate(lines,1):
        m = re.fullmatch(r'\s*#(\d+)\s+(.+?)\s+oauth\s+id=([a-f0-9]{6}) priority=(\d+)(?:\s+.*)?',line)
        if not m or int(m[1]) != index or not re.fullmatch(r'[\w .@+\-]{1,80}',m[2].strip()):
            raise ValueError
        rows.append((m[2].strip(),m[3],int(m[4])))
    if (len({r[0].casefold() for r in rows}) != len(rows) or len({r[1] for r in rows}) != len(rows)
            or sorted(r[2] for r in rows) != list(range(len(rows)))):
        raise ValueError
    return tuple(sorted(rows,key=lambda r:r[0].casefold()))


@plugin.command('qsswitch', 'List Codex logins or confirm a preferred login.', args_hint='[number [confirm CODE]]')
def switch(ctx, raw_args):
    origin = getattr(getattr(ctx,'session',None),'origin',None)
    sid = getattr(ctx,'session_id',None) or getattr(ctx,'session_key',None)
    if (ctx.platform not in {'cli','tui','local','desktop','webapp','mobile'} or not sid
            or getattr(origin,'chat_type',None) not in (None,'','dm','private','direct')):
        return 'Use a private Hermes client with an active session.'
    args = raw_args.strip().split()
    if args and (not re.fullmatch('[1-9][0-9]{0,3}',args[0]) or not (len(args)==1 or (len(args)==3 and args[1]=='confirm' and re.fullmatch('[a-f0-9]{12}',args[2])))):
        if args[1:]==['confirm']:
            return 'Not confirmed. Copy the full confirmation line.'
        return 'Usage: /qsswitch [number [confirm CODE]]'
    if not _lock.acquire(False):
        return 'Busy. Try again later.'
    try:
        home = Path(ctx.services.profile_home).resolve(strict=True)
        key = (home,ctx.platform,sid,getattr(ctx,'session_key',None),getattr(origin,'user_id',None),
               getattr(origin,'chat_id',None),getattr(origin,'thread_id',None))
        prior = _pending.pop(key,None)
        for k in list(_pending):
            if _pending[k][0] <= time.monotonic():
                del _pending[k]
        if len(args)==3 and (not prior or not secrets.compare_digest(prior[3],args[2]) or prior[1]!=args[0] or prior[0]<=time.monotonic()):
            return 'Not confirmed. Start again with /qsswitch.'
        rows = _inventory(home)
        if not args:
            return '\n'.join(['★ Preferred, not necessarily active'] + [
                f'{i}. {label}' + (' ★' if rank==0 else '')
                for i,(label,_,rank) in enumerate(rows,1)] + ['Use /qsswitch N to request a change.'])
        label, target, rank = rows[int(args[0])-1]
        if target.isdigit() or any(r[0].casefold()==target for r in rows):
            return 'Ambiguous login. No change.'
        if rank==0:
            return 'Already preferred. Active chats may differ.'
        if len(args)==1:
            code = secrets.token_hex(6)
            _pending[key] = (time.monotonic()+90,args[0],rows,code)
            return f'Prefer {label} for this profile? Active chats may differ. Confirm within 90 seconds:\n/qsswitch {args[0]} confirm {code}'
        if prior[2]!=rows or prior[0]<=time.monotonic():
            return 'Order changed or request expired. Start again with /qsswitch.'
        _cli(home,'auth','priority','openai-codex',target,'0',deadline=prior[0])
        after = _inventory(home)
        if [(n,i) for n,i,_ in rows]!=[(n,i) for n,i,_ in after] or (label,target,0) not in after:
            raise ValueError
        return f'Verified preferred login: {label}. Active chats may differ.'
    except Exception:
        return 'Could not verify the login order. Check /qsswitch before retrying.'
    finally:
        _lock.release()
