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
