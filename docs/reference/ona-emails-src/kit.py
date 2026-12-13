"""Building blocks for Ona's emails: email-safe HTML (tables, inline styles), dark mode by class."""
from html import escape as e

# ---------------------------------------------------------------- tokens (DESIGN §3, §19.3, §19.12)
PAPER = '#F7F1E6'; CARD = '#FFFFFF'; INK = '#1F1B16'; MUTED = '#6E6358'; LINE = '#E6DCCB'
CLAY = '#B4532A'; CLAY_TX = '#9A4421'; GOLD = '#D9A441'; SUNKEN = '#F3EDE2'; GOLD_TINT = '#F7EBD0'
SANS = "Manrope,'Segoe UI',Helvetica,Arial,sans-serif"
SERIF = "Fraunces,'Iowan Old Style','Palatino Linotype',Georgia,serif"
MONO = "'SF Mono',Menlo,Consolas,'Liberation Mono',monospace"
STATUS = {  # §17.6: text, tint
    'attending': ('#2F6B3F', '#E3EFE2'), 'awaiting': ('#8A5A00', '#F7EBD0'), 'declined': ('#6E4A5E', '#F0E5EB'),
    'approval': ('#2E4A8C', '#E4E9F5'), 'notsent': ('#6E6358', '#F1ECE3'),
}
# Invitation looks (§3.1): strips st1..st6, page, surface, text, muted, accent-text, gold
LOOKS = {
    'woven-clay': dict(st=['#B4532A', '#1F1B16', '#D9A441', '#E9DFCC', '#7A8B6F', '#8E3F1F'], bg='#FAF6EE', surface='#FFFDF8',
                       text='#1F1B16', muted='#6E6358', acc='#9A4421', gold='#D9A441', line='#E6DCCB', btn='#1F1B16', btntx='#FAF6EE', deep='#5B2414'),
    'indigo-forest': dict(st=['#1E2A5A', '#0F1430', '#9DBB8E', '#F4EFE6', '#3A4A8C', '#4F6B45'], bg='#141A33', surface='#1C2346',
                          text='#F4EFE6', muted='#B7B2C9', acc='#A9C79A', gold='#9DBB8E', line='#2E3760', btn='#F4EFE6', btntx='#141A33', deep='#0F1430'),
}

FONTS = '<link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;1,9..144,400&amp;family=Manrope:wght@400;600;700&amp;display=swap" rel="stylesheet">'

# Dark mode (Apple Mail, iOS Mail, Outlook.com, Gmail web follow prefers-color-scheme; Gmail apps invert on their own).
DARK = ('.bg{background:#17130F!important}.card{background:#221D18!important;border-color:#3A3229!important}'
        '.tx{color:#F3ECE2!important}.mu{color:#B8AB9B!important}.ac{color:#F2A986!important}.ln{border-color:#3A3229!important}'
        '.sunk{background:#2B241E!important}.tint{background:#332A1B!important}.btn{background:#F3ECE2!important}.btn a{color:#17130F!important}'
        '.ghost{border-color:#8C7D69!important}.ghost a{color:#F3ECE2!important}.mk2{background:#E9DFCC!important}.hr{background:#3A3229!important}'
        '.pill{background:#2B241E!important}.inkst{background:#4E4438!important}.tintb{background:#1F2A45!important}.mono{color:#F3ECE2!important}')
MOBILE = ('.px{padding-left:20px!important;padding-right:20px!important}.h1{font-size:30px!important;line-height:1.15!important}'
          '.hero{font-size:36px!important}.stack{display:block!important;width:100%!important;box-sizing:border-box}.stackgap{padding:0 0 12px!important}'
          '.code{font-size:34px!important;letter-spacing:8px!important}.hide-sm{display:none!important}')


def page(subject, preheader, body, *, bg=PAPER, dark=True, fonts=True, width=600, lang='en'):
    """The whole document. `bg` is the page colour; `dark` adds the dark-mode CSS."""
    pre = e(preheader) + ' ' + '&#847;&zwnj;&nbsp;' * 60
    style = f'body{{margin:0;padding:0;-webkit-text-size-adjust:100%}}table{{border-collapse:collapse}}a{{color:inherit}}' \
            f'@media (max-width:620px){{{MOBILE}}}' + (f'@media (prefers-color-scheme: dark){{{DARK}}}' if dark else '')
    meta = '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">' if dark else '<meta name="color-scheme" content="light">'
    return (f'<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'{meta}<title>{e(subject)}</title>{FONTS if fonts else ""}<style>{style}</style></head>'
            f'<body class="bg" style="margin:0;padding:0;background:{bg}">'
            f'<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:{bg}">{pre}</div>'
            f'<table role="presentation" class="bg" width="100%" cellpadding="0" cellspacing="0" style="background:{bg}"><tr><td align="center" style="padding:28px 12px 40px">'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:{width}px">{body}</table>'
            f'</td></tr></table></body></html>')


def mark(size=22, label='Ona', tag=None, dark_mid=True, color=INK, align='left'):
    """The three-strip mark (DESIGN §20) drawn with table cells, no image needed, then the name in Fraunces."""
    w = max(4, round(size * 0.28)); g = max(2, round(size * 0.12)); h = size
    mid = 'mk2' if dark_mid else ''
    cells = (f'<td width="{w}" style="width:{w}px;height:{h}px;background:{CLAY};border-radius:2px;font-size:0;line-height:0">&nbsp;</td><td width="{g}" style="width:{g}px;font-size:0">&nbsp;</td>'
             f'<td width="{w}" class="{mid}" style="width:{w}px;height:{h}px;background:{INK};border-radius:2px;font-size:0;line-height:0">&nbsp;</td><td width="{g}" style="width:{g}px;font-size:0">&nbsp;</td>'
             f'<td width="{w}" style="width:{w}px;height:{h}px;background:{GOLD};border-radius:2px;font-size:0;line-height:0">&nbsp;</td>')
    t = f'<td style="padding-left:{round(size*0.4)}px;font:400 {round(size*1.05)}px/1 {SERIF};color:{color}" class="tx">{label}</td>' if label else ''
    tagc = (f'<td style="padding-left:10px"><span style="display:inline-block;padding:3px 8px;border:1px solid {GOLD};border-radius:999px;'
            f'font:700 10px/1.2 {SANS};letter-spacing:.14em;color:#8A5A00" class="ac">{e(tag)}</span></td>') if tag else ''
    return f'<table role="presentation" cellpadding="0" cellspacing="0" align="{align}"><tr>{cells}{t}{tagc}</tr></table>'


def header(tag=None, right=None):
    r = f'<td align="right" class="mu" style="font:600 13px/1.4 {SANS};color:{MUTED}">{right}</td>' if right else ''
    return f'<tr><td style="padding:0 8px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td>{mark(tag=tag)}</td>{r}</tr></table></td></tr>'


def card(inner, *, pad='36px 40px', bg=CARD, border=LINE, cls='card', radius=18):
    return (f'<tr><td class="{cls}" style="background:{bg};border:1px solid {border};border-radius:{radius}px;overflow:hidden">'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{inner}</table></td></tr>')


def row(html, pad='0 40px', cls='px'):
    return f'<tr><td class="{cls}" style="padding:{pad}">{html}</td></tr>'


def band(colors, height=64, cls=''):
    """A woven-strip band: flat strips in a row (the invitation's cover, without images)."""
    cells = ''.join(f'<td{" class=\"inkst\"" if c == INK else ""} style="background:{c};height:{height}px;font-size:0;line-height:0">&nbsp;</td>' for c in colors)
    return f'<tr><td style="padding:0;font-size:0;line-height:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>{cells}</tr></table></td></tr>'


def eyebrow(t, color=CLAY_TX):
    return f'<p class="ac" style="margin:0 0 10px;font:700 12px/1.4 {SANS};letter-spacing:.16em;text-transform:uppercase;color:{color}">{t}</p>'


def h1(t, size=32, color=INK, cls='h1', italic=False, margin='0 0 14px'):
    return f'<h1 class="tx {cls}" style="margin:{margin};font:{"italic " if italic else ""}400 {size}px/1.12 {SERIF};color:{color}">{t}</h1>'


def h2(t, size=22, color=INK, margin='0 0 8px'):
    return f'<h2 class="tx" style="margin:{margin};font:400 {size}px/1.25 {SERIF};color:{color}">{t}</h2>'


def p(t, *, size=16, color=INK, cls='tx', margin='0 0 16px', weight=400, align='left', lh=1.6):
    return f'<p class="{cls}" style="margin:{margin};font:{weight} {size}px/{lh} {SANS};color:{color};text-align:{align}">{t}</p>'


def muted(t, size=14, margin='0 0 12px', align='left'):
    return p(t, size=size, color=MUTED, cls='mu', margin=margin, align=align)


def a(text, href, color=CLAY_TX, weight=600):
    return f'<a class="ac" href="{href}" style="font-family:{SANS};color:{color};font-weight:{weight};text-decoration:underline;text-underline-offset:3px">{text}</a>'


def button(text, href, *, bg=INK, fg='#FAF6EE', full=False, cls='btn'):
    w = ' width="100%"' if full else ''
    return (f'<table role="presentation" cellpadding="0" cellspacing="0"{w} style="margin:4px 0 0;border-collapse:separate"><tr><td class="{cls}" align="center" style="background:{bg};border-radius:12px">'
            f'<a href="{href}" style="display:inline-block;padding:15px 26px;font:600 15px/1.2 {SANS};color:{fg};text-decoration:none;border-radius:12px">{text}</a></td></tr></table>')


def ghost(text, href, *, color=INK, border='#998872'):
    return (f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 0;border-collapse:separate"><tr><td class="ghost" align="center" style="border:1.5px solid {border};border-radius:12px">'
            f'<a href="{href}" style="display:inline-block;padding:13px 22px;font:600 15px/1.2 {SANS};color:{color};text-decoration:none">{text}</a></td></tr></table>')


def buttons(*btns):
    cells = ''.join(f'<td class="stack stackgap" style="padding:0 10px 0 0;vertical-align:top">{b}</td>' for b in btns)
    return f'<table role="presentation" cellpadding="0" cellspacing="0"><tr>{cells}</tr></table>'


def kv(pairs, *, bg=SUNKEN, mono_vals=False):
    rows = ''.join(
        f'<tr><td class="mu" style="padding:7px 16px 7px 0;font:700 11px/1.5 {SANS};letter-spacing:.12em;text-transform:uppercase;color:{MUTED};white-space:nowrap;vertical-align:top">{k}</td>'
        f'<td class="tx{" mono" if mono_vals else ""}" style="padding:7px 0;font:{"500 14px/1.5 " + MONO if mono_vals else "400 15px/1.5 " + SANS};color:{INK};word-break:break-word">{v}</td></tr>'
        for k, v in pairs)
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="sunk" style="background:{bg};border-radius:14px">'
            f'<tr><td style="padding:12px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{rows}</table></td></tr></table>')


def note(t, *, bg=GOLD_TINT, cls='tint', icon='&#9432;'):
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="{cls}" style="background:{bg};border-radius:14px"><tr>'
            f'<td width="22" valign="top" class="ac" style="padding:14px 0 14px 16px;font:600 16px/1.4 {SANS};color:{CLAY_TX}">{icon}</td>'
            f'<td class="tx" style="padding:14px 18px 14px 10px;font:400 14px/1.55 {SANS};color:{INK}">{t}</td></tr></table>')


def badge(kind, text):
    tx, tint = STATUS[kind]
    return (f'<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:{tint};color:{tx};font:700 13px/1.3 {SANS}">'
            f'<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:{tx};margin-right:6px;vertical-align:1px"></span>{text}</span>')


def hr(margin='24px 0'):
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:{margin}"><tr><td class="hr" style="height:1px;background:{LINE};font-size:0;line-height:0">&nbsp;</td></tr></table>'


def spacer(h):
    return f'<tr><td style="height:{h}px;font-size:0;line-height:0">&nbsp;</td></tr>'


def steps(items, *, num_bg=GOLD_TINT, num_fg='#8A5A00'):
    out = ''
    for i, (title, body) in enumerate(items, 1):
        out += (f'<tr><td width="40" valign="top" style="padding:0 14px 18px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr>'
                f'<td class="tint ac" align="center" style="width:32px;height:32px;border-radius:50%;background:{num_bg};font:600 15px/32px {SERIF};color:{num_fg}">{i}</td></tr></table></td>'
                f'<td valign="top" style="padding:3px 0 18px"><p class="tx" style="margin:0 0 3px;font:600 16px/1.4 {SANS};color:{INK}">{title}</p>'
                f'<p class="mu" style="margin:0;font:400 15px/1.55 {SANS};color:{MUTED}">{body}</p></td></tr>')
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0">{out}</table>'


def attachment(name, meta, kind='PDF'):
    return (f'<table role="presentation" cellpadding="0" cellspacing="0" class="sunk ln" style="background:{SUNKEN};border:1px solid {LINE};border-radius:12px"><tr>'
            f'<td style="padding:12px 0 12px 14px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" style="width:38px;height:44px;background:{CLAY};border-radius:6px;font:700 10px/44px {SANS};color:#fff;letter-spacing:.06em">{kind}</td></tr></table></td>'
            f'<td style="padding:12px 18px 12px 12px"><p class="tx" style="margin:0;font:600 14px/1.4 {SANS};color:{INK}">{e(name)}</p><p class="mu" style="margin:0;font:400 13px/1.4 {SANS};color:{MUTED}">{meta}</p></td></tr></table>')


FOOT_ADDR = 'Ona is made by Big Box'


def footer(lines, *, links=True, align='center', color=MUTED):
    body = ''.join(f'<p class="mu" style="margin:0 0 6px;font:400 12.5px/1.6 {SANS};color:{color};text-align:{align}">{l}</p>' for l in lines)
    m = mark(size=14, label='Ona', align='center' if align == 'center' else 'left', color=MUTED)
    return f'<tr><td style="padding:28px 24px 0;text-align:{align}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="{align}" style="padding-bottom:12px">{m}</td></tr></table>{body}</td></tr>'


def stats(items, *, color=INK):
    cells = ''.join(
        f'<td width="{100 // len(items)}%" valign="top" style="padding:0 4px">'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="sunk" style="background:{SUNKEN};border-radius:14px"><tr><td align="center" style="padding:16px 8px">'
        f'<p class="tx" style="margin:0;font:400 30px/1 {SERIF};color:{color}">{n}</p><p class="mu" style="margin:6px 0 0;font:600 13px/1.3 {SANS};color:{MUTED}">{l}</p></td></tr></table></td>'
        for n, l in items)
    return f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -6px"><tr>{cells}</tr></table>'


def meter(parts, total):
    """A stacked bar (§17.6 meter) from (kind, count); 'notsent' draws dashed-ish as its tint."""
    cells = ''.join(f'<td width="{max(1, round(c / total * 100))}%" style="background:{ {"awaiting": "#C9932E", "notsent": "#D9CCB6"}.get(k, STATUS[k][0]) };height:10px;font-size:0;line-height:0">&nbsp;</td>'
                    for k, c in parts if c)
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;border-radius:5px;overflow:hidden;background:{SUNKEN}" class="sunk"><tr>{cells}</tr></table>')
