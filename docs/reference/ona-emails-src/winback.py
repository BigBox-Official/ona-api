"""Bringing people back: stage A (no wedding), B (draft not published), C (published, no guests), D (guests, no links sent)."""
from kit import *
from emails import EMAILS, V, APP, mini_cover

NOREPLY = 'Ona <no-reply@mail.onarsvp.com>'
STOP = a('Stop these reminders', APP + '/settings/notifications#reminders', color=MUTED)
FOOT_NUDGE = ['You’re getting this because you started setting up a wedding on Ona. ' + STOP, FOOT_ADDR]
WOVEN = LOOKS['woven-clay']


def invite_preview(names_html, line, look=WOVEN, width=300):
    """A small version of their invitation's cover, drawn in their look."""
    L = look
    strips = ''.join(f'<td style="background:{c};height:34px;font-size:0;line-height:0">&nbsp;</td>' for c in L['st'] * 2)
    return (f'<table role="presentation" width="{width}" cellpadding="0" cellspacing="0" align="center" style="max-width:100%;background:{L["surface"]};border:1px solid {L["line"]};border-radius:14px;border-collapse:separate;overflow:hidden">'
            f'<tr><td style="padding:0;font-size:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>{strips}</tr></table></td></tr>'
            f'<tr><td align="center" style="padding:22px 16px 24px"><p style="margin:0 0 8px;font:700 10px/1.4 {SANS};letter-spacing:.18em;text-transform:uppercase;color:{L["acc"]}">{line}</p>'
            f'<p style="margin:0;font:italic 400 30px/1.1 {SERIF};color:{L["text"]}">{names_html}</p></td></tr></table>')


def progress(done, total, label):
    cells = ''.join(f'<td style="background:{CLAY if i < done else "#E3D7C3"};height:8px;font-size:0;line-height:0" class="{"" if i < done else "ln"}">&nbsp;</td>'
                    + ('' if i == total - 1 else '<td width="4" style="width:4px;font-size:0">&nbsp;</td>') for i in range(total))
    return (f'<p class="tx" style="margin:0 0 8px;font:600 14px/1.4 {SANS};color:{INK}">{label}</p>'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>{cells}</tr></table>')


def option(title, body, tag=None):
    t = f' <span style="display:inline-block;margin-left:6px;padding:2px 8px;border-radius:999px;background:#E3EFE2;color:#2F6B3F;font:700 11px/1.4 {SANS};vertical-align:2px">{tag}</span>' if tag else ''
    return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="ln" style="border:1px solid {LINE};border-radius:14px;border-collapse:separate;margin:0 0 10px"><tr>'
            f'<td style="padding:16px 18px"><p class="tx" style="margin:0 0 4px;font:600 16px/1.4 {SANS};color:{INK}">{title}{t}</p>'
            f'<p class="mu" style="margin:0;font:400 14.5px/1.55 {SANS};color:{MUTED}">{body}</p></td></tr></table>')


def nudge(label, subj, pre, inner, text):
    body = header() + card(inner) + footer(FOOT_NUDGE)
    return V(label, subj, pre, page(subj, pre, body), text.strip() + "\n\nDon't want these reminders? " + APP + '/settings/notifications#reminders')


# --------------------------------------------------------------------------------------------- A · account, no wedding
def a1():
    inner = (row(eyebrow('Hi Tolu'), '34px 40px 0') + row(h1('Start with your names and a date', size=30))
             + row(p('You made an Ona account a few days ago but haven’t started a wedding yet. The first part is quick: your names, your events and their dates. Nothing goes public until you publish, so you can stop halfway and come back to it.', color=MUTED, cls='mu', margin='0 0 22px'))
             + row(steps([('Your names and dates', 'For every event: the traditional, the white wedding, the reception.'),
                          ('A look and music', 'Pick from the themes and see it play on your phone.'),
                          ('Share your link', 'When you’re ready, not before.')]))
             + row(button('Create our wedding', APP + '/new?from=nudge-a1'), '4px 40px 18px')
             + row(muted('No date yet? Add the event anyway and tick “We don’t have a date yet”.', margin='0'), '0 40px 34px'))
    return nudge('Day 3', 'Start with your names and a date', 'The first part of your invitation takes about five minutes.', inner, f'''
Hi Tolu,

You made an Ona account a few days ago but haven't started a wedding yet. The first part is quick: your names, your events and their dates. Nothing goes public until you publish, so you can stop halfway and come back to it.

1. Your names and dates, for every event.
2. A look and music.
3. Share your link, when you're ready.

Create our wedding: {APP}/new?from=nudge-a1

No date yet? Add the event anyway and tick "We don't have a date yet".''')


def a2():
    inner = (row(eyebrow('What your guests get'), '34px 40px 0') + row(h1('An invitation they open from anywhere', size=30))
             + row(invite_preview('Your names <span style="color:%s">&amp;</span> theirs' % WOVEN['acc'], 'You’re invited'), '6px 40px 24px')
             + row(p('Guests tap your link, the invitation opens with a short animation and your music, then shows the day, the place and a button to reply. They don’t need the app or an account, and it works on any phone.', margin='0 0 14px'))
             + row(p('You see every reply as it comes in, with who’s coming, what they eat and the songs they want.', color=MUTED, cls='mu', margin='0 0 22px'))
             + row(button('Make ours', APP + '/new?from=nudge-a2'), '0 40px 34px'))
    return nudge('Day 10', 'What your guests will see', 'They open it from their phones. No app, no account.', inner, f'''
What your guests get

Guests tap your link, the invitation opens with a short animation and your music, then shows the day, the place and a button to reply. They don't need the app or an account, and it works on any phone.

You see every reply as it comes in, with who's coming, what they eat and the songs they want.

Make ours: {APP}/new?from=nudge-a2''')


# --------------------------------------------------------------------------------------------- B · draft, not published
NAMES = 'Tolu <span style="color:%s">&amp;</span> Marco' % WOVEN['acc']


def b1():
    inner = (row(invite_preview(NAMES, 'White wedding · 12 June 2027'), '34px 40px 24px')
             + row(h1('Your invitation is nearly there', size=30))
             + row(progress(3, 7, '3 of 7 steps done'), '0 40px 18px')
             + row(p('<b>Next: the look and music.</b> Pick a theme and a song; it takes a minute or two.', margin='0 0 18px'))
             + row(note('Waiting on the venue or the date? Turn that section off, or tick “We don’t have a date yet”, and publish the rest. Guests see the details when you add them.'), '0 40px 22px')
             + row(button('Continue where I stopped', APP + '/builder?from=nudge-b1'), '0 40px 34px'))
    return nudge('Day 3', 'Next up for your invitation: the look', 'Tolu & Marco · 3 of 7 steps done', inner, f'''
Your invitation is nearly there

Tolu & Marco, White wedding, 12 June 2027
3 of 7 steps done. Next: the look and music. It takes a minute or two.

Waiting on the venue or the date? Turn that section off, or tick "We don't have a date yet", and publish the rest. Guests see the details when you add them.

Continue where I stopped: {APP}/builder?from=nudge-b1''')


def b2():
    inner = (row(eyebrow('Tolu &amp; Marco · White wedding'), '34px 40px 0') + row(h1('12 weeks to go', size=34, cls='hero'))
             + row(p('Guests need time to book travel, sort out outfits and reply. Sending your invitation about two months before the day gives them that, and you get your numbers in time for the caterer.', color=MUTED, cls='mu', margin='0 0 22px'))
             + row(stats([('84', 'days to the wedding'), ('5 of 7', 'steps done'), ('2', 'things left')]), '0 40px 22px')
             + row(steps([('Add the venue', 'Where &amp; when is switched on but has no venue yet.'), ('Set a reply-by date', 'So guests know when to answer, and so do you.')], num_bg=SUNKEN, num_fg=MUTED))
             + row(button('Finish and publish', APP + '/builder?from=nudge-b2'), '4px 40px 34px'))
    return nudge('12 weeks before the wedding', '12 weeks to your White wedding', 'Two things left before you can publish: the venue and a reply-by date.', inner, f'''
12 weeks to go

Guests need time to book travel, sort out outfits and reply. Sending your invitation about two months before the day gives them that, and you get your numbers in time for the caterer.

84 days to the wedding. 5 of 7 steps done. Two things left:
1. Add the venue.
2. Set a reply-by date.

Finish and publish: {APP}/builder?from=nudge-b2''')


def b30():
    inner = (row(eyebrow('Tolu &amp; Marco · White wedding'), '34px 40px 0') + row(h1('See it the way your guests will', size=30))
             + row(invite_preview(NAMES, 'White wedding · 12 June 2027'), '6px 40px 22px')
             + row(p('Open the preview on your phone. It plays the opening and your music, then the details, just as guests get it. Seeing it there is usually what makes the next step obvious.', margin='0 0 14px'))
             + row(progress(3, 7, '3 of 7 steps done · next: the look and music'), '0 40px 22px')
             + row(buttons(button('Preview our invitation', APP + '/builder/preview?from=nudge-b30'), ghost('Continue where I stopped', APP + '/builder?from=nudge-b30')), '0 40px 34px'))
    return nudge('Day 30', 'See your invitation the way your guests will', 'Open the preview on your phone: the opening, the music, the details.', inner, f'''
See it the way your guests will

Open the preview on your phone. It plays the opening and your music, then the details, just as guests get it. Seeing it there is usually what makes the next step obvious.

3 of 7 steps done. Next: the look and music.

Preview our invitation: {APP}/builder/preview?from=nudge-b30
Continue where I stopped: {APP}/builder?from=nudge-b30''')


def b60():
    inner = (row(eyebrow('Tolu &amp; Marco · White wedding'), '34px 40px 0') + row(h1('Finish it together', size=30))
             + row(p('Your draft is saved just as you left it. If Marco joins as a co-host, either of you can pick it up: you add the venue, he picks the music, and you both see every reply once it’s live.', color=MUTED, cls='mu', margin='0 0 20px'))
             + row(progress(3, 7, '3 of 7 steps done'), '0 40px 22px')
             + row(buttons(button('Invite Marco as a co-host', APP + '/members/invite?role=cohost&from=nudge-b60'), ghost('Continue where I stopped', APP + '/builder?from=nudge-b60')), '0 40px 34px'))
    return nudge('Day 60', 'Finish your invitation together', 'Invite Marco as a co-host and either of you can pick it up.', inner, f'''
Finish it together

Your draft is saved just as you left it. If Marco joins as a co-host, either of you can pick it up: you add the venue, he picks the music, and you both see every reply once it's live.

3 of 7 steps done.

Invite Marco as a co-host: {APP}/members/invite?role=cohost&from=nudge-b60
Continue where I stopped: {APP}/builder?from=nudge-b60''')


# --------------------------------------------------------------------------------------------- C · published, no guests
CONTACTS = ('From your contacts', 'Open the Ona app, tap Add guests, and pick the people you want. Ona only reads the names you pick.')
PASTE = ('Paste a list', 'Copy names and numbers from your notes, a spreadsheet or a group chat. Ona reads them and points out anything to fix.')
FAMILY = ('Ask family to add theirs', 'Invite a parent or an aunty as a helper. They add their own guests, and you approve them.')


def c1(app_user):
    opts = (option(*CONTACTS, tag='Quickest') + option(*PASTE) + option(*FAMILY)) if app_user else \
        (option(*PASTE, tag='Quickest here') + option(*FAMILY) + option('From your contacts, in the app', 'Get Ona on your phone and pick guests straight from your contacts. Ona only reads the names you pick. ' + a('iPhone', '#') + ' · ' + a('Android', '#')))
    inner = (row(eyebrow('Tolu &amp; Marco'), '34px 40px 0') + row(h1('Your invitation is live. Who’s getting it?', size=30))
             + row(p('Each guest gets their own link, so they’re greeted by name and you can see who’s replied. Three ways to fill the list:', color=MUTED, cls='mu', margin='0 0 20px'))
             + row(opts, '0 40px 14px')
             + row(button('Add guests', APP + '/guests/add?from=nudge-c1'), '4px 40px 34px'))
    first = 'From your contacts: open the Ona app, tap Add guests, and pick the people you want. Ona only reads the names you pick.'
    paste = 'Paste a list: copy names and numbers from your notes, a spreadsheet or a group chat.'
    fam = 'Ask family to add theirs: invite a parent or an aunty as a helper. They add their own guests, and you approve them.'
    order = [first, paste, fam] if app_user else [paste, fam, 'From your contacts, in the app: get Ona on your phone and pick guests from your contacts.']
    return nudge('Day 3 · uses the app' if app_user else 'Day 3 · web only', 'Your invitation is live. Who’s getting it?', 'Pick guests from your contacts, paste a list, or ask family to add theirs.' if app_user else 'Paste a list, ask family to add theirs, or use your contacts in the app.', inner,
                 'Your invitation is live. Who\'s getting it?\n\nEach guest gets their own link, so they\'re greeted by name and you can see who\'s replied.\n\n' + '\n'.join(f'{i}. {t}' for i, t in enumerate(order, 1)) + f'\n\nAdd guests: {APP}/guests/add?from=nudge-c1')


def c2():
    inner = (row(eyebrow('Tolu &amp; Marco'), '34px 40px 0') + row(h1('Let family add their own guests', size=30))
             + row(p('On a big wedding, your parents probably know half the guest list better than you do. Invite them as helpers and the list fills up without you typing every name.', color=MUTED, cls='mu', margin='0 0 20px'))
             + row(f'<p class="mu" style="margin:0 0 8px;font:700 11px/1.4 {SANS};letter-spacing:.14em;text-transform:uppercase;color:{MUTED}">For example</p>'
                   + kv([('Helper', 'Your mum'), ('Can add', 'Up to 60 guests'), ('Events', 'Traditional and White wedding'), ('Approval', 'You check each guest first')])
                   + f'<p class="mu" style="margin:8px 0 0;font:400 13px/1.5 {SANS};color:{MUTED}">You choose who to invite and set their limits.</p>', '0 40px 16px')
             + row(muted('They only see the guests they add. You see everyone, and who added them.', margin='0 0 20px'))
             + row(button('Invite a helper', APP + '/members/invite?from=nudge-c2'), '0 40px 22px')
             + row(hr('0 0 16px') + p('<b>Or skip the list for now.</b> Share your open link in a family group chat and let guests fill in their own details.', size=15, margin='0 0 8px') + a('Get the open link', APP + '/invitations?from=nudge-c2'), '0 40px 34px'))
    return nudge('Day 10', 'Let family add their own guests', 'Invite your parents as helpers. You approve everyone they add.', inner, f'''
Let family add their own guests

On a big wedding, your parents probably know half the guest list better than you do. Invite them as helpers and the list fills up without you typing every name.

They only see the guests they add. You see everyone, and who added them. You can check each guest before they're added.

Invite a helper: {APP}/members/invite?from=nudge-c2

Or skip the list for now: share your open link in a family group chat and let guests fill in their own details: {APP}/invitations?from=nudge-c2''')


# --------------------------------------------------------------------------------------------- D · guests, no links sent
def d1():
    inner = (row(eyebrow('Tolu &amp; Marco · White wedding'), '34px 40px 0') + row(h1('142 guests on your list, none sent yet', size=30))
             + row(stats([('142', 'guests'), ('0', 'links sent'), ('47', 'days to reply-by')]), '6px 40px 22px')
             + row(p('Each guest has their own link. Send it from your phone with one tap per guest, and Ona marks them as sent.', margin='0 0 16px'))
             + row(note('<b>Start with five people you’re sure about.</b> You’ll see how it looks when it lands on their phone, and the first replies start coming in.'), '0 40px 22px')
             + row(button('Start sending', APP + '/guests?status=notsent&from=nudge-d1'), '0 40px 34px'))
    return nudge('Day 5', '142 guests on your list, none sent yet', 'Send your first five today and watch the replies come in.', inner, f'''
142 guests on your list, none sent yet

Tolu & Marco, White wedding. 47 days to the reply-by date.

Each guest has their own link. Send it from your phone with one tap per guest, and Ona marks them as sent.

Start with five people you're sure about. You'll see how it looks when it lands on their phone, and the first replies start coming in.

Start sending: {APP}/guests?status=notsent&from=nudge-d1''')


def d2():
    inner = (row(eyebrow('Tolu &amp; Marco · White wedding'), '34px 40px 0') + row(h1('Replies are due on 1 May', size=30))
             + row(p('That’s 24 days away, and none of your 142 guests has their link yet. Send this week and they’ll have about three weeks to answer.', color=MUTED, cls='mu', margin='0 0 22px'))
             + row(buttons(button('Send links', APP + '/guests?status=notsent&from=nudge-d2'), ghost('Move the reply-by date', APP + '/builder/rsvp?from=nudge-d2')), '0 40px 34px'))
    return nudge('24 days to reply-by', 'Replies are due on 1 May. Nobody has their link yet.', '142 guests are on your list. Send this week and they get three weeks to reply.', inner, f'''
Replies are due on 1 May

That's 24 days away, and none of your 142 guests has their link yet. Send this week and they'll have about three weeks to answer.

Send links: {APP}/guests?status=notsent&from=nudge-d2
Or move the reply-by date: {APP}/builder/rsvp''')


# --------------------------------------------------------------------------------------------- the last one: why?
def ask(stage):
    sans = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
    opener = {
        'A': 'You made an Ona account a few weeks ago but never started a wedding.',
        'B': 'You started Tolu & Marco’s invitation a few weeks ago but haven’t published it.',
        'C': 'Your invitation is live, but there’s nobody on the guest list yet.',
        'D': 'You’ve got 142 guests on your list, but none of them has their link yet.',
    }[stage]
    answers = [('Not ready yet. Remind me in a month', 'later'), ('I’m using something else', 'other'), ('Something was confusing', 'confusing'), ('Plans changed', 'changed')]
    links = ''.join(f'<p style="margin:0 0 8px;font:400 15px/1.5 {sans}"><a href="{APP}/why?stage={stage.lower()}&amp;a={k}" style="color:#1a5fb4">{t}</a></p>' for t, k in answers)
    p_ = lambda t: f'<p style="margin:0 0 16px;font:400 15px/1.65 {sans};color:#222">{t}</p>'
    body = (p_('Hi Tolu,') + p_(opener + ' We won’t keep emailing you about it.') + p_('Can I ask what got in the way? One tap is enough:')
            + f'<div style="margin:0 0 18px;padding-left:2px">{links}</div>'
            + p_('Or just reply. It comes straight to me.') + p_('Daniel')
            + f'<p style="margin:26px 0 0;font:400 12px/1.5 {sans};color:#999"><a href="{APP}/settings/notifications#reminders" style="color:#999">Stop these reminders</a></p>')
    html = (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">'
            f'<title>can I ask you something?</title><style>body{{margin:0}}@media (prefers-color-scheme: dark){{.bg{{background:#1c1c1e!important}}p{{color:#e5e5e7!important}}a{{color:#8ab4f8!important}}}}</style></head>'
            f'<body class="bg" style="margin:0;background:#ffffff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg"><tr><td style="padding:24px 20px">'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td>{body}</td></tr></table></td></tr></table></body></html>')
    text = (f"Hi Tolu,\n\n{opener.replace('’', chr(39))} We won't keep emailing you about it.\n\nCan I ask what got in the way? One tap is enough:\n\n"
            + '\n'.join(f"- {t.replace('’', chr(39))}: {APP}/why?stage={stage.lower()}&a={k}" for t, k in answers)
            + f"\n\nOr just reply. It comes straight to me.\n\nDaniel\n\nStop these reminders: {APP}/settings/notifications#reminders")
    return V(f'Stage {stage}', 'can I ask you something?', opener, html, text)


COMMON = ['Each stage has its own count, started when they reach that stage. Taking the next step moves them to the next stage and starts its count; signing in alone doesn’t.',
          'At most one of these a week per person, across all stages; anything that would break that waits for the next free week.',
          'The last email closes the stage for good: an edit after it doesn’t restart that stage’s emails. Moving on to the next stage still starts that stage’s count.',
          'Never after the wedding date. 10% of each stage get nothing (the holdout), so you can tell whether the emails help.',
          'Links carry ?from=nudge-… so the API can count who came back; no third-party tracking.',
          'Stop these reminders turns off this category only (Notifications → Tips and reminders), never account or guest emails.']

EMAILS.extend([
    dict(id='nudge-a', group='Bring them back', name='A · Account, no wedding', when='Signed up, no wedding. Counted from sign-up: day 3 and day 10 (the founder note goes out on day 1), then the last email on day 30.',
         to='Accounts with no wedding (couples; never accounts created by accepting a helper invite)', frm=NOREPLY, status='New', source='— (new: a daily job beside scheduled-notices)',
         notes=['Day 10 shows a sample invitation: there are no names to use yet, so it says “Your names & theirs”.'] + COMMON, variants=[a1(), a2()]),
    dict(id='nudge-b', group='Bring them back', name='B · Draft, not published', when='A wedding exists but nothing is published. Counted from the last edit to the draft (any edit starts the count again): day 3, day 30, day 60, and 12 weeks before the first event when there’s a date. Day 30 and day 60 are skipped if they would land after the 12-weeks-before email. The last email 14 days after the final one.',
         to='Owner and co-hosts', frm=NOREPLY, status='New', source='— (new)',
         notes=['The cover is drawn in the invitation’s own look with their names; the next step and the blockers come from the publish checklist (§19.8).',
                'Day 60 invites the partner as co-host; if there already is one, it reads “Finish it together with Marco” and drops the invite button.',
                'Wedding less than 12 weeks away when they stop? The 12-weeks email goes out at the next day-count step instead, reading “9 weeks to go”.',
                'No date: day 3, day 30, day 60 and the last email.'] + COMMON, variants=[b1(), b30(), b60(), b2()]),
    dict(id='nudge-c', group='Bring them back', name='C · Live, no guests', when='Published, guest list empty. Counted from publishing: day 3 and day 10, then the last email on day 30.',
         to='Owner and co-hosts', frm=NOREPLY, status='New', source='— (new)',
         notes=['Day 3 changes by device: anyone who has signed in on the phone app gets contacts first; web-only accounts get paste first and the app as the way to use contacts (browsers can’t read contacts).',
                'An open link with replies counts as guests: no C emails then.'] + COMMON, variants=[c1(True), c1(False), c2()]),
    dict(id='nudge-d', group='Bring them back', name='D · Guests, no links sent', when='Guests on the list, none marked sent. Counted from the first guest added: day 5, then when the reply-by date is 24 days away, then the last email on day 30.',
         to='Owner and co-hosts', frm=NOREPLY, status='New', source='— (new)',
         notes=['Counts per invitation; the email names the one with the nearest date.', 'Move the reply-by date opens the RSVP editor.'] + COMMON, variants=[d1(), d2()]),
    dict(id='nudge-ask', group='Bring them back', name='Last email: what got in the way?', when='The last email of each stage, when nothing has happened since the others. Nothing is sent after it for that stage.',
         to='As the stage', frm='Daniel <daniel@onarsvp.com>', reply='daniel@onarsvp.com (FOUNDER_EMAIL)', status='New', source='— (new)',
         notes=['Plain text in the founder’s voice, like the founder note: four one-tap answers and “or just reply”.',
                'Each answer opens a one-line thank-you page. “Not ready yet” sends one more email in a month. “Plans changed” stops every email about that wedding and never asks why. “Using something else” and “Something was confusing” stop the series; “confusing” also asks “What was it?” on the page, optional.',
                'Answers show in Ona Admin as counts per stage.'],
         variants=[ask('A'), ask('B'), ask('C'), ask('D')]),
])
