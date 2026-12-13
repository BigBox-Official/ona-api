"""Every email Ona sends: copy, layout and plain-text versions, with sample data."""
from kit import *

APP = 'https://onarsvp.com'
FROM = 'Ona <hello@onarsvp.com>'
FOOT_ACCOUNT = ['You’re getting this because it’s about your Ona account.', FOOT_ADDR]


def V(label, subject, preheader, html, text):
    return dict(label=label, subject=subject, preheader=preheader, html=html, text=text.strip())


EMAILS = []


def email(**kw):
    EMAILS.append(kw)


# =====================================================================================================  ACCOUNT

def sign_in_code(purpose):
    lede = {
        'signin': 'Use this code to sign in to Ona.',
        'signup': 'Use this code to finish creating your Ona account.',
        'change': 'Use this code to make this address your Ona sign-in email.',
    }[purpose]
    code = '482 913'
    body = (header()
            + card(row(h1('Your Ona code', size=28), '36px 40px 0')
                   + row(p(lede, color=MUTED, cls='mu'))
                   + row(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="sunk" style="background:{SUNKEN};border-radius:14px"><tr>'
                         f'<td align="center" class="tx code" style="padding:22px 12px;font:600 40px/1 {MONO};letter-spacing:12px;color:{INK}">{code.replace(" ", "")}</td></tr></table>', '4px 40px 18px')
                   + row(p('It works for 10 minutes. Enter it on the screen where you asked for it.', size=15))
                   + row(hr('4px 0 18px') + muted('Ona will never ask for this code by phone, WhatsApp or email. If you didn’t ask for it, you can ignore this email: nobody can sign in without it.', margin='0'), '0 40px 34px'))
            + footer(['Sent because someone asked to sign in to Ona with this address.', FOOT_ADDR]))
    subj = '482913 is your Ona code'
    return V({'signin': 'Signing in', 'signup': 'New account', 'change': 'New sign-in email'}[purpose], subj,
             lede + ' It works for 10 minutes.', page(subj, lede, body),
             f'''Your Ona code is 482913

{lede} It works for 10 minutes.

Ona will never ask for this code by phone, WhatsApp or email. If you didn't ask for it, you can ignore this email: nobody can sign in without it.''')


email(id='sign-in-code', group='Account', name='Sign-in code',
      when='Every time someone asks for a code: signing in, creating an account, joining as a helper, or changing the sign-in email (purpose decides the line under the title).',
      to='The address typed', frm=FROM, status='Built (demo template)', source='auth/services/account-emails.service.ts · sendCode',
      notes=['No links and no images, so it lands in the main inbox; the mark is drawn with table cells.',
             'The code is in the subject, so it can be read from the notification. iOS fills it from Mail.',
             'Purposes: sign in, sign up and helper invite share the first line; change-email has its own.'],
      variants=[sign_in_code('signin'), sign_in_code('signup'), sign_in_code('change')])


def mini_cover(w=96):
    return (f'<table role="presentation" cellpadding="0" cellspacing="0" width="{w}" style="background:#5B2414;border-radius:4px;border-collapse:separate"><tr><td style="padding:6px">'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid {GOLD};border-collapse:separate"><tr><td align="center" style="padding:16px 4px 14px">'
            f'<p style="margin:0 0 6px;font:700 6px/1.4 {SANS};letter-spacing:.2em;text-transform:uppercase;color:{GOLD}">The guest book of</p>'
            f'<p style="margin:0 0 6px;font:italic 400 15px/1.1 {SERIF};color:#E8C77A">Tolu &amp;<br>Marco</p>'
            f'<p style="margin:0;font:600 6px/1.4 {SANS};letter-spacing:.18em;color:{GOLD}">MMXXVII</p></td></tr></table></td></tr></table>')


def welcome_couple():
    st = LOOKS['woven-clay']['st']
    body = (header()
            + card(band(st * 2, 72)
                   + row(eyebrow('Welcome to Ona, Tolu'), '36px 40px 0')
                   + row(h1('They said yes.<br>Now say it with <i style="color:' + CLAY_TX + '" class="ac">Ona</i>.', size=38, cls='hero'))
                   + row(p('Your account is ready, and so is everything you need to invite your guests and see who’s coming, as it happens.', color=MUTED, cls='mu', size=17, margin='0 0 26px'))
                   + row(steps([
                       ('Make your invitation', 'Pick a look and music, add your events and the details guests need. Nothing is public until you publish.'),
                       ('Add your guests', 'Paste a list, import a spreadsheet, or add them from your contacts in the app.'),
                       ('Share one link each, watch the replies', 'Send every guest their own link on WhatsApp. Replies, dietary needs and song requests come straight in.')]))
                   + row(button('Continue your invitation', APP + '/builder'), '6px 40px 28px')
                   + row(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tint" style="background:{GOLD_TINT};border-radius:16px"><tr>'
                         f'<td class="stack" width="118" valign="top" style="padding:22px 0 0 22px">{mini_cover(96)}</td>'
                         f'<td class="stack" valign="top" style="padding:22px 24px">{eyebrow("After the day")}{h2("A guest book you’ll keep", size=22, margin="0 0 8px")}'
                         f'{p("Years from now, it’s the notes you’ll want: the aunty who flew in, the friend who couldn’t make it but wrote anyway. When it’s over, Ona turns who came, every note and the songs they asked for into a designed book to keep, print or share.", size=15, margin="0 0 8px")}'
                         f'{muted("Classic is free. It’s made from your replies, so there’s nothing extra to collect.", size=14, margin="0 0 16px")}'
                         f'{ghost("Preview your keepsake", APP + "/keepsake")}</td></tr></table>', '0 40px 28px')
                   + row(hr('0 0 18px') + p('<b>Get the app.</b> Ona works best on your phone: ' + a('iPhone', '#') + ' · ' + a('Android', '#') + '. Your guests never need it.', size=14, margin='0 0 10px')
                         + muted('Questions? Reply to this email. A person reads every one.', size=14, margin='0'), '0 40px 34px'))
            + footer(FOOT_ACCOUNT))
    subj = 'Welcome to Ona, Tolu'
    pre = 'Your account is ready. Here’s how to get your invitation out.'
    return V('Couple', subj, pre, page(subj, pre, body), f'''Welcome to Ona, Tolu

They said yes. Now say it with Ona.

Your account is ready, and so is everything you need to invite your guests and see who's coming, as it happens.

1. Make your invitation
Pick a look and music, add your events and the details guests need. Nothing is public until you publish.

2. Add your guests
Paste a list, import a spreadsheet, or add them from your contacts in the app.

3. Share one link each, watch the replies
Send every guest their own link on WhatsApp. Replies, dietary needs and song requests come straight in.

Continue your invitation: {APP}/builder

After the day: a guest book you'll keep
Years from now, it's the notes you'll want: the aunty who flew in, the friend who couldn't make it but wrote anyway. When it's over, Ona turns who came, every note and the songs they asked for into a designed book to keep, print or share. Classic is free. It's made from your replies, so there's nothing extra to collect.
Preview your keepsake: {APP}/keepsake

Get the app. Ona works best on your phone. Your guests never need it.
Questions? Reply to this email. A person reads every one.''')


def welcome_helper():
    body = (header()
            + card(band(['#B4532A', '#1F1B16', '#D9A441', '#E9DFCC', '#7A8B6F', '#8E3F1F'], 56)
                   + row(eyebrow('You’re in, Funmi'), '34px 40px 0')
                   + row(h1('You’re helping with <i>Adaeze &amp; Femi</i>’s guest list', size=32))
                   + row(p('Adaeze asked you to add your guests for their White wedding. Here’s what you can do:', color=MUTED, cls='mu', margin='0 0 20px'))
                   + row(kv([('Event', 'White wedding · Sat, 24 Apr 2027'), ('Your guests', 'Up to 15'), ('Plus-ones', 'Up to 2 each'), ('Approval', 'Adaeze checks each guest')]), '0 40px 22px')
                   + row(steps([('Add your guests', 'Only you and the couple see them.'), ('Adaeze checks the list', 'We’ll tell you when she approves someone.'),
                                ('Send each guest their link', 'From your own WhatsApp, so it comes from someone they know.')]))
                   + row(button('Go to my guests', APP + '/my-guests'), '4px 40px 34px'))
            + footer(FOOT_ACCOUNT))
    subj = 'You’re helping with Adaeze & Femi’s guest list'
    pre = 'Up to 15 guests for the White wedding. Here’s how it works.'
    return V('Helper (joined from an invite)', subj, pre, page(subj, pre, body), f'''You're in, Funmi

Adaeze asked you to add your guests for their White wedding.

Event: White wedding, Sat 24 Apr 2027
Your guests: up to 15
Plus-ones: up to 2 each
Approval: Adaeze checks each guest

1. Add your guests. Only you and the couple see them.
2. Adaeze checks the list. We'll tell you when she approves someone.
3. Send each guest their link, from your own WhatsApp.

Go to my guests: {APP}/my-guests''')


email(id='welcome', group='Account', name='Welcome',
      when='Straight after sign-in creates the account. Couples get the first version; someone who created their account by accepting a helper invite (purpose “invite”) gets the second.',
      to='The new account', frm=FROM, status='Built (demo template); helper version is new', source='auth/services/onboarding-emails.service.ts · sendWelcome',
      notes=['The band is the woven strip, drawn with table cells: no images to block.',
             'The button says “Continue your invitation” when a draft exists; “Open Ona” otherwise.',
             'Store links stay text links until the store pages exist.'],
      variants=[welcome_couple(), welcome_helper()])


def founder_note():
    s = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
    paras = [
        'Hi Tolu,',
        'I’m Daniel, and I made Ona.',
        'You created your account yesterday, and I wanted to say thank you myself. Ona is new, and the first couples who use it shape what it becomes.',
        'Can I ask you one thing? What made you look for something like Ona? Just hit reply. It comes straight to me, and I read every one.',
        'And if anything felt confusing, slow or broken, tell me that too. I’d much rather hear it from you than guess.',
        'Congratulations, and enjoy the planning.',
    ]
    body = ''.join(f'<p style="margin:0 0 16px;font:400 15px/1.65 {s};color:#222">{t}</p>' for t in paras)
    sig = (f'<p style="margin:22px 0 2px;font:400 15px/1.5 {s};color:#222">Daniel</p>'
           f'<p style="margin:0 0 22px;font:400 13px/1.5 {s};color:#777">Founder, Ona</p>'
           f'<p style="margin:0;font:400 14px/1.65 {s};color:#555">P.S. Most guests will open your invitation from WhatsApp on their phone. Send the link to yourself first: seeing it the way they will is the best way to get it right.</p>')
    html = (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">'
            f'<title>Thank you for trying Ona</title><style>body{{margin:0}}@media (prefers-color-scheme: dark){{.bg{{background:#1c1c1e!important}}p{{color:#e5e5e7!important}}}}</style></head>'
            f'<body class="bg" style="margin:0;background:#ffffff"><div style="display:none;max-height:0;overflow:hidden">Can I ask you one thing? Just hit reply. &#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg"><tr><td style="padding:24px 20px">'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td>{body}{sig}</td></tr></table></td></tr></table></body></html>')
    text = '\n\n'.join(paras) + '\n\nDaniel\nFounder, Ona\n\nP.S. Most guests will open your invitation from WhatsApp on their phone. Send the link to yourself first: seeing it the way they will is the best way to get it right.'
    return V('Couple', 'A quick thank you', 'Can I ask you one thing? Just hit reply.', html, text)


def founder_note_short():
    s = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
    paras = ['Hi Tolu,',
             'Daniel here. I’m the one building Ona, and I wanted to say thanks for signing up.',
             'It’s still early days, and I’m trying to make it genuinely useful for couples. Can I ask what made you start looking for something like it?',
             'A line or two is plenty. This comes straight to me.',
             'Congrats on the wedding!',
             'Daniel']
    body = ''.join(f'<p style="margin:0 0 16px;font:400 15px/1.6 {s};color:#222">{t}</p>' for t in paras)
    html = (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">'
            f'<title>quick hello from Daniel</title><style>body{{margin:0}}@media (prefers-color-scheme: dark){{.bg{{background:#1c1c1e!important}}p{{color:#e5e5e7!important}}}}</style></head>'
            f'<body class="bg" style="margin:0;background:#ffffff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg"><tr><td style="padding:24px 20px">'
            f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td>{body}</td></tr></table></td></tr></table></body></html>')
    return V('Shorter, plain text', 'quick hello from Daniel', 'Hi Tolu, Daniel here. I’m the one building Ona, and I wanted to say thanks for signing up.', html, '\n\n'.join(paras).replace('’', "'"))


email(id='founder-note', group='Account', name='A note from the founder',
      when='24 hours after the account is created (a delayed job), unless the account was deleted, suspended or has no email by then.',
      to='Couples only (recommended): skip accounts created by accepting a helper invite', frm='Daniel from Ona <daniel@onarsvp.com>', reply='daniel@onarsvp.com (FOUNDER_EMAIL)',
      status='Built (demo template); subject and audience change', source='auth/services/onboarding-emails.service.ts · sendFounderNote',
      notes=['Deliberately plain: no logo, no button, no footer, system font, left-aligned. It should look like Daniel wrote it in his mail app, because the reply really does go to him.',
             'Subject changes from “Thank you for trying Ona” (sounds like a cancellation) to “A quick thank you”.',
             'Honest by design: it says when they signed up and asks a real question; it doesn’t pretend to know anything else about them.',
             'Signed by Daniel, the founder; replies go straight to him.',
             'Shorter, plain text (the second version): meant to be sent as plain text only, with no HTML part and no hidden preview text, so Gmail shows it like a hand-typed email (the preview here only approximates that). From Daniel’s own name (Daniel <daniel@onarsvp.com>), the next morning between 9 and 11 in their time zone rather than exactly 24 hours later, with open and click tracking off and no footer.',
             'Room for one true line about why Daniel built Ona, after the first paragraph.'],
      variants=[founder_note(), founder_note_short()])


def security(method_added):
    if method_added:
        title, lede = 'Google was added to your account', 'You can now sign in to Ona with Google.'
        pairs = [('Added', 'Google (tolu.adeyemi@gmail.com)'), ('Account', 'tolu@example.com'), ('When', 'Sun, 13 Dec 2026, 15:28 WAT')]
        subj = 'Google was added to your Ona account'
        ok = 'If this was you, there’s nothing to do.'
        cta = ghost('See your sign-in methods', APP + '/account/sign-in')
        extra = ''
    else:
        title, lede = 'Your sign-in email was changed', 'This address no longer signs you in to Ona, and we won’t email it again after this.'
        pairs = [('Old email', 'tolu@example.com'), ('New email', 't•••@yahoo.com'), ('When', 'Sun, 13 Dec 2026, 15:28 WAT')]
        subj = 'Your Ona sign-in email was changed'
        ok = 'If this was you, there’s nothing to do. Apple or Google sign-in, if you use them, still work as before.'
        cta = ''
    body = (header()
            + card(row(eyebrow('Account security', color='#2E4A8C'), '34px 40px 0') + row(h1(title, size=28)) + row(p(lede, color=MUTED, cls='mu'))
                   + row(kv(pairs), '0 40px 20px')
                   + row(p(ok, size=15), '0 40px 4px')
                   + row(note('<b>Wasn’t you?</b> Reply to this email straight away. We’ll pause the account while we look into it, so nobody can change anything.', bg='#E4E9F5', icon='!', cls='tintb'), '6px 40px ' + ('22px' if cta else '34px'))
                   + (row(cta, '0 40px 34px') if cta else ''))
            + footer(FOOT_ACCOUNT))
    pre = lede
    text = f'{title}\n\n{lede}\n\n' + '\n'.join(f'{k}: {v}' for k, v in pairs) + f'\n\n{ok}\n\nWasn\'t you? Reply to this email straight away. We\'ll pause the account while we look into it.'
    return V('Method added' if method_added else 'Email changed', subj, pre, page(subj, pre, body), text)


email(id='sign-in-method-added', group='Account', name='Sign-in method added',
      when='When Apple, Google or an email sign-in is added to an account that already exists.',
      to='The account’s email (before the change)', frm=FROM, status='Built (plain text only)', source='auth/services/account-emails.service.ts · methodAdded',
      notes=['Security notices use the needs-approval blue, never red: nothing has gone wrong yet.', 'The reply goes to the team mailbox; say so in the support runbook.'],
      variants=[security(True)])
email(id='sign-in-email-changed', group='Account', name='Sign-in email changed',
      when='When the sign-in email changes (after the new address confirmed its code).',
      to='The old address, which no longer signs in', frm=FROM, status='Built (plain text only)', source='auth/services/account-emails.service.ts · emailChanged',
      notes=['The new address is masked: whoever reads the old inbox may not be the account holder any more.'],
      variants=[security(False)])


def account_deleted():
    body = (header()
            + card(row(eyebrow('Account deleted'), '34px 40px 0') + row(h1('You have 30 days to change your mind', size=28))
                   + row(p('Your Ona account was deleted today and you’ve been signed out everywhere. It’s deleted for good on <b>Tue, 12 Jan 2027</b>.', color=MUTED, cls='mu'))
                   + row(h2('What happens now', size=19, margin='6px 0 12px'))
                   + row(steps([('Weddings you created', 'Each one moves to its co-host who joined first, and nothing is deleted for them. A wedding with no co-host goes offline today: its invitation links stop working, and its guests and replies are deleted with your account.'),
                                ('Weddings you’re helping with', 'You stop helping. The guests you added stay on the couple’s lists, and their links keep working.'),
                                ('Your sign-in details', 'Deleted with your account on 12 Jan 2027. Anything you downloaded is yours to keep.')], num_bg=SUNKEN, num_fg=MUTED))
                   + row(note('<b>Changed your mind?</b> Sign in before 12 Jan 2027 and choose <b>Restore my account</b>. Everything comes back as it was.'), '0 40px 22px')
                   + row(ghost('Sign in to restore', APP + '/sign-in'), '0 40px 34px'))
            + footer(FOOT_ACCOUNT))
    subj = 'Your Ona account is deleted'
    pre = 'You have 30 days to change your mind: sign in before 12 Jan 2027 to restore it.'
    return V('Owner and helper', subj, pre, page(subj, pre, body), f'''You have 30 days to change your mind

Your Ona account was deleted today and you've been signed out everywhere. It's deleted for good on Tue, 12 Jan 2027.

What happens now
- Weddings you created: each one moves to its co-host who joined first, and nothing is deleted for them. A wedding with no co-host goes offline today: its invitation links stop working, and its guests and replies are deleted with your account.
- Weddings you're helping with: you stop helping. The guests you added stay on the couple's lists, and their links keep working.
- Your sign-in details: deleted with your account on 12 Jan 2027. Anything you downloaded is yours to keep.

Changed your mind? Sign in before 12 Jan 2027 and choose Restore my account: {APP}/sign-in''')


email(id='account-deleted', group='Account', name='Account deleted (30 days to restore)',
      when='When someone deletes their account (DESIGN §19.11). New.',
      to='The account’s email', frm=FROM, status='New', source='— (users.service delete)',
      notes=['General on purpose: one email fits any mix of weddings. Show only the sections that apply (no “Weddings you’re helping with” for someone who isn’t helping); the delete screen already listed each wedding by name.', 'Goes out after sign-out everywhere, so it’s the only record they get.'],
      variants=[account_deleted()])


# =====================================================================================================  GUESTS

def edit_link(look_id, attending):
    L = LOOKS[look_id]
    dark_look = look_id == 'indigo-forest'
    names = '<span style="font-style:italic">Tolu</span> <span style="font-style:italic;color:%s">&amp;</span> <span style="font-style:italic">Marco</span>' % L['acc']
    if attending:
        reply = [('Your reply', f'Joyfully accepts · party of 3'), ('Who’s coming', 'Amara Okafor, Chidi Okafor, Ada Okafor (child)'),
                 ('Dietary needs', 'Chidi: vegetarian'), ('Song', 'Ye · Burna Boy')]
        lede = 'Thank you for replying, Amara. Tolu and Marco can’t wait to celebrate with you.'
    else:
        reply = [('Your reply', 'Regretfully declines'), ('Your note', '“So sorry to miss it. Sending all my love from Toronto.”')]
        lede = 'Thank you for letting Tolu and Marco know, Amara. Your note has been passed on.'
    pairs = ''.join(f'<tr><td style="padding:7px 14px 7px 0;font:700 11px/1.5 {SANS};letter-spacing:.12em;text-transform:uppercase;color:{L["muted"]};white-space:nowrap;vertical-align:top">{k}</td>'
                    f'<td style="padding:7px 0;font:400 15px/1.5 {SANS};color:{L["text"]}">{v}</td></tr>' for k, v in reply)
    inner = (band(L['st'] * 2, 56)
             + row(f'<p style="margin:0 0 8px;font:700 12px/1.4 {SANS};letter-spacing:.16em;text-transform:uppercase;color:{L["acc"]}">White wedding · Saturday, 12 June 2027</p>', '34px 40px 0')
             + row(f'<h1 class="hero" style="margin:0 0 16px;font:400 44px/1.05 {SERIF};color:{L["text"]}">{names}</h1>')
             + row(f'<p style="margin:0 0 22px;font:400 17px/1.6 {SANS};color:{L["muted"]}">{lede}</p>')
             + row(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid {L["line"]};border-radius:14px"><tr><td style="padding:12px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{pairs}</table></td></tr></table>', '0 40px 22px')
             + row(f'<p style="margin:0 0 14px;font:400 15px/1.6 {SANS};color:{L["text"]}">Plans change. Use this button to change your reply any time before <b>Sat, 1 May</b>.</p>'
                   + button('Change my reply', 'https://my-ona.link/r/Xk82mPq', bg=L['btn'], fg=L['btntx'], cls=''), '0 40px 22px')
             + row(f'<p style="margin:0;font:400 13.5px/1.6 {SANS};color:{L["muted"]}">Keep this email to yourself: anyone with the button can change your reply.</p>', '0 40px 34px'))
    body = (f'<tr><td style="background:{L["surface"]};border:1px solid {L["line"]};border-radius:18px;overflow:hidden"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">{inner}</table></td></tr>'
            + f'<tr><td style="padding:24px 24px 0;text-align:center"><p style="margin:0 0 6px;font:400 12.5px/1.6 {SANS};color:{L["muted"]}">Sent by Ona for Tolu &amp; Marco’s wedding, because you replied to their invitation.</p>'
              f'<p style="margin:0;font:400 12.5px/1.6 {SANS};color:{L["muted"]}">Invitation made with Ọ̀nà</p></td></tr>')
    subj = 'Your reply to Tolu & Marco'
    pre = ('You’re coming to the White wedding, party of 3. Change your reply any time before 1 May.' if attending
           else 'Your reply and note were passed on. You can change it before 1 May.')
    look_name = 'Woven · Clay' if look_id == 'woven-clay' else 'Indigo · Forest'
    text = f'Tolu & Marco\nWhite wedding, Saturday 12 June 2027\n\n{lede}\n\n' + '\n'.join(f'{k}: {v}' for k, v in reply) + \
        '\n\nPlans change. Change your reply any time before Sat, 1 May:\nhttps://my-ona.link/r/Xk82mPq\n\nKeep this email to yourself: anyone with the link can change your reply.'
    return V(f'{"Coming" if attending else "Can’t come"} · {look_name}', subj, pre, page(subj, pre, body, bg=L['bg'], dark=False), text)


email(id='edit-reply-link', group='Guests', name='Change your reply (open link)',
      when='After a guest replies on an open link and gave an email; again when they ask for it on “This email has already replied” (Send it again).',
      to='The guest’s email', frm='Tolu & Marco via Ona <hello@onarsvp.com>', status='Built (plain text only)', source='guest/rsvp/rsvp.service.ts · sendEditLink',
      notes=['The guest mood, not Ona’s: the invitation’s own look (theme × palette), the couple’s names, “Invitation made with Ọ̀nà” as the only Ona mark.',
             'Names use Fraunces italic: the couple’s script name style doesn’t load in Gmail, so it isn’t attempted.',
             'Fixed to the invitation’s look (no dark-mode switch): the couple chose it, as on the page itself.',
             'When the guest gave both an email and a phone, send this and skip WhatsApp: the WhatsApp edit link is the only message Ona still pays for.'],
      variants=[edit_link('woven-clay', True), edit_link('woven-clay', False), edit_link('indigo-forest', True)])


# =====================================================================================================  WEDDING

def keepsake_ready():
    cover = (f'<table role="presentation" cellpadding="0" cellspacing="0" width="190" style="background:#5B2414;border-radius:6px"><tr><td style="padding:10px">'
             f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1.5px solid {GOLD};border-radius:3px"><tr><td align="center" style="padding:26px 10px 24px">'
             f'<p style="margin:0 0 10px;font:700 8px/1.4 {SANS};letter-spacing:.22em;text-transform:uppercase;color:{GOLD}">The guest book of</p>'
             f'<p style="margin:0 0 10px;font:italic 400 24px/1.1 {SERIF};color:#E8C77A">Tolu &amp;<br>Marco</p>'
             f'<p style="margin:0;font:600 8px/1.4 {SANS};letter-spacing:.2em;color:{GOLD}">MMXXVII · LAGOS</p></td></tr></table></td></tr></table>')
    body = (header()
            + card(row(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="stack stackgap" width="210" valign="top" style="padding-right:24px">{cover}</td>'
                       f'<td class="stack" valign="top">{eyebrow("Your keepsake is ready")}{h1("Tolu &amp; Marco’s guest book", size=28)}'
                       f'{p("Who came, every note and the songs they asked for, in the Signature design. The PDF is attached to this email.", color=MUTED, cls="mu", margin="0")}</td></tr></table>', '34px 40px 24px')
                   + row(attachment('tolu-marco-guest-book.pdf', 'Signature · 12 pages · 3.4 MB'), '0 40px 22px')
                   + row(note('<b>Save this copy somewhere safe.</b> Ona doesn’t keep keepsakes: the download in the app stops working on Tue at 06:31, but this attachment is yours for good.'), '0 40px 22px')
                   + row(p('Want a different size, or to add late notes? You can make it again as often as you like until guest details are deleted on <b>12 Dec 2027</b>.', size=15), '0 40px 6px')
                   + row(ghost('Open the keepsake', APP + '/keepsake'), '0 40px 34px'))
            + footer(FOOT_ACCOUNT))
    subj = 'Tolu & Marco · Your guest book keepsake'
    pre = 'Who came, every note and every song, in one book. The PDF is attached.'
    return V('Signature', subj, pre, page(subj, pre, body), f'''Your keepsake is ready

Tolu & Marco's guest book: who came, every note and the songs they asked for, in the Signature design. The PDF is attached to this email.

Save this copy somewhere safe. Ona doesn't keep keepsakes: the download in the app stops working on Tue at 06:31, but this attachment is yours for good.

You can make it again as often as you like until guest details are deleted on 12 Dec 2027: {APP}/keepsake''')


email(id='keepsake-ready', group='Wedding', name='Keepsake ready (PDF attached)',
      when='When a keepsake job finishes (DESIGN §19.15).', to='Whoever made it, if their account has an email', frm=FROM,
      attachments='tolu-marco-guest-book.pdf (application/pdf)', status='Built (plain text only)', source='public/keepsakes/keepsakes.service.ts · emailIt',
      notes=['The cover is drawn in HTML from the chosen design’s colours (Signature’s deep cover for the look), so it shows without images.',
             'Big PDFs: Resend allows 40 MB per email; keepsakes are a few MB.'],
      variants=[keepsake_ready()])


def wedding_done():
    st = LOOKS['woven-clay']['st']
    body = (header()
            + card(band(st * 2, 72)
                   + row(eyebrow('Married · Saturday, 12 June 2027 · Lagos'), '36px 40px 0')
                   + row(h1('Congratulations, <i>Tolu &amp; Marco</i>', size=40, cls='hero'))
                   + row(p('From all of us at Ona: we hope it was everything you wanted. Here’s your day in numbers.', color=MUTED, cls='mu', size=17, margin='0 0 22px'))
                   + row(stats([('153', 'came to celebrate'), ('43', 'notes for you'), ('12', 'songs requested')]), '0 40px 24px')
                   + row(f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="tint" style="background:{GOLD_TINT};border-radius:14px"><tr><td style="padding:22px 24px">'
                         f'<p class="ac" style="margin:0 0 6px;font:400 40px/0.6 {SERIF};color:{GOLD}">“</p>'
                         f'<p class="tx" style="margin:0 0 10px;font:italic 400 18px/1.5 {SERIF};color:{INK}">Watching you two dance was the best part of my year. Ẹ ku oriire, and here’s to forever.</p>'
                         f'<p class="mu" style="margin:0;font:600 13px/1.4 {SANS};color:{MUTED}">Amara · one of 43 notes from your guests</p></td></tr></table>', '0 40px 28px')
                   + row(h2('While it’s fresh', size=22, margin='0 0 14px'))
                   + row(steps([
                       ('Make your guest book keepsake', 'Who came, every note and song, in a designed book. Classic is free; Heirloom and Signature are extras.'),
                       ('Download your guest list', 'Guest details are deleted on <b>12 Dec 2027</b>, as you chose. Save a copy, or keep them longer, before then.'),
                       ('Your guests see your thank-you page', 'Their invitation links now show your thank-you message. You can change it until 19 June.')]))
                   + row(buttons(button('Make our keepsake', APP + '/keepsake'), ghost('Download guest list', APP + '/export')), '4px 40px 34px'))
            + footer(['Sent once, the morning after your last event.', FOOT_ADDR]))
    subj = 'Congratulations, Tolu & Marco'
    pre = '153 people came to celebrate. Here’s what to do while it’s fresh.'
    return V('Woven · Clay', subj, pre, page(subj, pre, body), f'''Congratulations, Tolu & Marco
Married, Saturday 12 June 2027, Lagos

From all of us at Ona: we hope it was everything you wanted.

153 came to celebrate · 43 notes for you · 12 songs requested

"Watching you two dance was the best part of my year. Ẹ ku oriire, and here's to forever." (Amara, one of 43 notes from your guests)

While it's fresh
1. Make your guest book keepsake: {APP}/keepsake
2. Download your guest list. Guest details are deleted on 12 Dec 2027, as you chose.
3. Your guests see your thank-you page. You can change it until 19 June.''')


email(id='wedding-complete', group='Wedding', name='Congratulations (after the wedding)',
      when='10:00 the morning after the wedding’s last event, in its time zone, once (the email side of the keepsake nudge push). Also the first reminder about the guest data deadline.',
      to='Owner and co-hosts', frm=FROM, status='New (the push exists: scheduled-notices · keepsakeReady)', source='notifications/services/scheduled-notices.service.ts · keepsakeReady',
      notes=['The band uses the colours of the couple’s first invitation, so it feels like theirs.',
             'The quote is one guest note, picked at random from notes under 200 characters (first name only). Leave the card out when there are none.',
             'Contributors and planners don’t get it: the keepsake and the data are the couple’s.'],
      variants=[wedding_done()])


def retention(days):
    urgent = days <= 7
    body = (header()
            + card(row(eyebrow('Guest details · Tolu & Marco'), '34px 40px 0')
                   + row(h1(f'Guest details are deleted in {days} days', size=28))
                   + row(p('On <b>Sun, 12 Dec 2027</b>, as you chose in Privacy &amp; data, Ona deletes your guests’ names, contacts, notes and replies. Only a summary stays: how many came, and the top songs.', color=MUTED, cls='mu', margin='0 0 22px'))
                   + row(steps([('Download your guest list', 'A spreadsheet of every party, with contacts and replies.'),
                                ('Make your keepsake', 'Who came, their notes and songs, as a designed book. It can’t be made after the deletion.'),
                                ('Or keep them longer', 'Change the setting in Privacy &amp; data.')]))
                   + row(buttons(button('Download guest list', APP + '/export'), ghost('Make a keepsake', APP + '/keepsake')), '4px 40px 18px')
                   + row(muted('On the day, we’ll also email the full list to you and your co-hosts.', margin='0'), '0 40px 34px'))
            + footer(['You’re getting this because you’re a host of this wedding.', FOOT_ADDR]))
    subj = f'Tolu & Marco · Guest details are deleted in {days} days'
    pre = 'Download your guest list or make your keepsake before 12 Dec 2027.'
    return V(f'{days} days before', subj, pre, page(subj, pre, body), f'''Guest details are deleted in {days} days

On Sun, 12 Dec 2027, as you chose in Privacy & data, Ona deletes your guests' names, contacts, notes and replies. Only a summary stays.

1. Download your guest list: {APP}/export
2. Make your keepsake: {APP}/keepsake
3. Or keep them longer in Privacy & data.

On the day, we'll also email the full list to you and your co-hosts.''')


email(id='retention-reminder', group='Wedding', name='Guest details deadline',
      when='30 days and 7 days before the retention purge.', to='Owner and co-hosts', frm=FROM, status='Built (generic notification text)', source='maintenance/retention.service.ts · remind',
      notes=['Sent by email and push whatever the notification settings say: it’s about losing data.'],
      variants=[retention(30), retention(7)])


def purged():
    body = (header()
            + card(row(eyebrow('Guest details · Tolu & Marco'), '34px 40px 0') + row(h1('Your guest list, as promised', size=28))
                   + row(p('As you chose in Privacy &amp; data, the guest details for Tolu &amp; Marco were deleted from Ona today. Your full list is attached.', color=MUTED, cls='mu', margin='0 0 20px'))
                   + row(attachment('tolu-marco-guests.csv', '212 parties · names, contacts, replies, notes', kind='CSV'), '0 40px 20px')
                   + row(note('It includes phone numbers and emails, so keep it somewhere private.'), '0 40px 20px')
                   + row(p('Your past wedding still shows how it went: how many came to each event, and the songs your guests asked for most.', size=15, margin='0'), '0 40px 34px'))
            + footer(['You’re getting this because you’re a host of this wedding.', FOOT_ADDR]))
    subj = 'Your guest list for Tolu & Marco'
    pre = 'Guest details were deleted today, as you chose. Your full list is attached.'
    return V('Purge day', subj, pre, page(subj, pre, body), '''Your guest list, as promised

As you chose in Privacy & data, the guest details for Tolu & Marco were deleted from Ona today. Your full list is attached (tolu-marco-guests.csv).

It includes phone numbers and emails, so keep it somewhere private.

Your past wedding still shows how it went: how many came to each event, and the songs your guests asked for most.''')


email(id='guest-list-deleted', group='Wedding', name='Guest list (purge day, CSV attached)',
      when='The day the retention purge runs. A failed send holds the purge for up to the retry days.', to='Owner and co-hosts with an email', frm=FROM,
      attachments='tolu-marco-guests.csv (text/csv)', status='Built (plain text only)', source='maintenance/retention.service.ts · purge', notes=[], variants=[purged()])


def receipt():
    body = (header(right='Receipt')
            + card(row(eyebrow('Thank you'), '34px 40px 0') + row(h1('Signature is unlocked for Tolu &amp; Marco', size=28))
                   + row(p('Make the PDF as often as you like until guest details are deleted. Your co-hosts can use it too.', color=MUTED, cls='mu', margin='0 0 20px'))
                   + row(kv([('Item', 'Guest book keepsake · Signature'), ('Wedding', 'Tolu &amp; Marco'), ('Amount', '<b>₦12,000.00</b>'),
                             ('Paid with', 'Paystack · Visa •••• 4081'), ('Reference', '<span style="font-family:' + MONO + '">ONA-KS-7QF2M9</span>'),
                             ('Date', 'Mon, 14 Jun 2027, 10:42 WAT'), ('Paid by', 'Tolu Adeyemi')]), '0 40px 22px')
                   + row(button('Make the Signature PDF', APP + '/keepsake'), '0 40px 22px')
                   + row(muted('Something wrong with this payment? Reply to this email with the reference.', margin='0'), '0 40px 34px'))
            + footer(['You’re getting this because you paid for a keepsake on Ona.', FOOT_ADDR, 'Receipt from Big Box']))
    subj = 'Receipt · Signature keepsake for Tolu & Marco'
    pre = '₦12,000.00 paid with Paystack. Signature is unlocked for your wedding.'
    return V('Paystack', subj, pre, page(subj, pre, body), f'''Signature is unlocked for Tolu & Marco

Item: Guest book keepsake, Signature
Wedding: Tolu & Marco
Amount: NGN 12,000.00
Paid with: Paystack, Visa ending 4081
Reference: ONA-KS-7QF2M9
Date: Mon, 14 Jun 2027, 10:42 WAT
Paid by: Tolu Adeyemi

Make the Signature PDF: {APP}/keepsake
Something wrong with this payment? Reply to this email with the reference.

Ona is made by Big Box. Receipt from Big Box.''')


email(id='keepsake-receipt', group='Wedding', name='Keepsake receipt',
      when='When a keepsake payment is confirmed (Paystack or Flutterwave webhook). New; store purchases get Apple’s and Google’s own receipts instead.',
      to='The buyer', frm=FROM, status='New', source='— (payments webhook)',
      notes=['The provider sends its own receipt too; ours ties the payment to the wedding and the design.'],
      variants=[receipt()])


# =====================================================================================================  NOTIFICATIONS

FOOT_NOTIFY = ['You get these because your notifications are set to <b>Every reply</b> by email. ' + a('Change what Ona emails you', APP + '/settings/notifications', color=MUTED, weight=600), FOOT_ADDR]


def notification(label, subj, pre, headline, *, detail='', cta=('', ''), cta2=None, foot=FOOT_NOTIFY, text='', eyebrow_t='Tolu &amp; Marco'):
    btn = buttons(button(*cta), ghost(*cta2)) if cta2 else button(*cta)
    body = (header()
            + card(row(eyebrow(eyebrow_t), '30px 40px 0') + row(h2(headline, size=24, margin='0 0 18px'))
                   + (row(detail, '0 40px 22px') if detail else '')
                   + row(btn, '0 40px 32px'))
            + footer(foot))
    return V(label, subj, pre, page(subj, pre, body), text)


def n_reply():
    d1 = kv([('Reply', badge('attending', 'Attending · 3')), ('Event', 'White wedding · Sat, 12 June'), ('Who', 'Amara, Chidi and Ada Okafor'), ('Dietary', 'Chidi: vegetarian'), ('Song', 'Ye · Burna Boy')])
    d2 = kv([('Reply', badge('declined', 'Can’t make it')), ('Event', 'Traditional · Thu, 10 June'), ('Note', '“So sorry to miss it. All my love from Toronto.”')])
    return [notification('Coming', 'Amara Okafor is coming · party of 3', 'White wedding · Attending · 3', 'Amara Okafor is coming to the White wedding, party of 3',
                         detail=d1, cta=('See their reply', APP + '/parties/1'),
                         text=f'Tolu & Marco\n\nAmara Okafor is coming to the White wedding, party of 3.\nWho: Amara, Chidi and Ada Okafor\nDietary: Chidi, vegetarian\nSong: Ye, Burna Boy\n\nSee their reply: {APP}/parties/1'),
            notification('Can’t come', 'Kemi Bello can’t make the Traditional', 'Traditional · Can’t make it · with a note', 'Kemi Bello can’t make the Traditional',
                         detail=d2, cta=('See their reply', APP + '/parties/2'),
                         text=f'Tolu & Marco\n\nKemi Bello can\'t make the Traditional.\nNote: "So sorry to miss it. All my love from Toronto."\n\nSee their reply: {APP}/parties/2')]


email(id='notify-reply', group='Notifications', name='New reply', when='Each reply, for members whose notifications are set to Every reply (hosts; contributors for their own guests).',
      to='Hosts; the contributor who added the guest', frm=FROM, status='Built (plain text only)', source='notifications/services/event-notices.service.ts · reply',
      notes=['All notification emails share one template: wedding eyebrow, one sentence, optional details, one button.', 'The status badge uses the §17.6 colours and always carries a label.',
             'Subject leads with the news, not the wedding: “Amara Okafor is coming · party of 3”.'],
      variants=n_reply())

email(id='notify-approval', group='Notifications', name='Waiting for your OK', when='A guest needs approval: a helper’s guest or an open-link reply set to Approve each reply.',
      to='Hosts with Approvals on', frm=FROM, status='Built (plain text only)', source='event-notices.service.ts · approvalPending', notes=[],
      variants=[notification('One guest', 'Uncle Sola is waiting for your OK', 'Added by Mrs Bisi Adeyemi · Traditional', 'Uncle Sola is waiting for your OK',
                             detail=kv([('Status', badge('approval', 'Needs approval')), ('Added by', 'Mrs Bisi Adeyemi'), ('Event', 'Traditional'), ('Seats', '1 + 2 plus-ones')]),
                             cta=('Review', APP + '/approvals'), text=f'Tolu & Marco\n\nUncle Sola is waiting for your OK (added by Mrs Bisi Adeyemi, Traditional).\n\nReview: {APP}/approvals'),
                notification('Several', '6 guests are waiting for your OK', 'From your open link “Office friends” and Mrs Adeyemi', '6 guests are waiting for your OK',
                             cta=('Review them', APP + '/approvals'), text=f'Tolu & Marco\n\n6 guests are waiting for your OK.\n\nReview them: {APP}/approvals')])

email(id='notify-helper-added', group='Notifications', name='A helper added guests', when='A contributor adds guests (hosts with Helpers on and Every reply).',
      to='Hosts', frm=FROM, status='Built (plain text only)', source='event-notices.service.ts · helperAdded', notes=[],
      variants=[notification('Batch', 'Mrs Bisi Adeyemi added 4 guests', '38 of her 60 parties so far', 'Mrs Bisi Adeyemi added 4 guests',
                             detail=p('That’s 38 of her 60 parties so far.', size=15, margin='0 0 10px', color=MUTED, cls='mu') + meter([('attending', 38), ('notsent', 22)], 60),
                             cta=('See her guests', APP + '/parties?addedBy=1'), text=f'Tolu & Marco\n\nMrs Bisi Adeyemi added 4 guests (38 of her 60 so far).\n\nSee her guests: {APP}/parties?addedBy=1')])

email(id='notify-helper-joined', group='Notifications', name='A helper joined', when='Someone accepts a helper invite (DESIGN §17.7a).', to='Owner and co-hosts', frm=FROM,
      status='Built (plain text only)', source='event-notices.service.ts · helperJoined',
      notes=['The email is masked here (first letter and domain), because emails get forwarded and show in lock-screen previews. Hosts & helpers in the app shows it in full.', 'Apple hidden emails read “Uncle Dele joined (email hidden by Apple)”.', 'Always sent, whatever the frequency setting: it’s about who can see the guest list.'],
      variants=[notification('Joined', 'Uncle Dele joined as u•••@gmail.com', 'He can add up to 10 guests to the Traditional.', 'Uncle Dele joined as u•••@gmail.com',
                             detail=p('He can now add up to 10 guests to the Traditional. Not him? See the full address in Hosts &amp; helpers, then remove this account and send him a new invite.', size=15, color=MUTED, cls='mu', margin='0'),
                             cta=('See hosts &amp; helpers', APP + '/members'), foot=['You get these because you’re a host of this wedding.', FOOT_ADDR],
                             text=f'Tolu & Marco\n\nUncle Dele joined as u•••@gmail.com. He can add up to 10 guests to the Traditional.\nNot him? Remove this account and send him a new invite: {APP}/members')])

email(id='notify-approved', group='Notifications', name='Your guest was approved (to the helper)', when='The couple approves a guest a contributor added.', to='The contributor', frm=FROM,
      status='Built (plain text only)', source='event-notices.service.ts · approved', notes=['The eyebrow is the couple the helper is helping, not the helper’s own wedding.'],
      variants=[notification('Approved', 'Adaeze & Femi approved Uncle Sola', 'His link is ready to send.', 'Adaeze &amp; Femi approved Uncle Sola. His link is ready to send.',
                             cta=('Send his link', APP + '/my-guests/1'), eyebrow_t='Adaeze &amp; Femi', foot=['You get these because you’re helping with Adaeze &amp; Femi’s guest list.', FOOT_ADDR],
                             text=f'Adaeze & Femi approved Uncle Sola. His link is ready to send.\n\n{APP}/my-guests/1')])


def n_milestone():
    detail = (meter([('attending', 62), ('declined', 8), ('awaiting', 69)], 139)
              + f'<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:10px"><tr>'
              + ''.join(f'<td style="padding-right:16px;font:400 13px/1.5 {SANS};color:{MUTED}" class="mu"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:{c};margin-right:6px"></span>{t}</td>'
                        for c, t in (('#2F6B3F', '<b>62</b> coming'), ('#6E4A5E', '<b>8</b> can’t'), ('#C9932E', '<b>69</b> to reply')))
              + '</tr></table>')
    return notification('Half', 'Half your guests have replied to the White wedding', '70 of 139 parties · 162 people coming', 'Half your guests have replied to the White wedding',
                        detail=p('70 of 139 parties, and 162 people coming so far.', size=15, color=MUTED, cls='mu', margin='0 0 14px') + detail,
                        cta=('See who’s coming', APP + '/parties?status=attending'), foot=['You get these because your notifications are set to <b>Milestones</b>. ' + a('Change what Ona emails you', APP + '/settings/notifications', color=MUTED), FOOT_ADDR],
                        text=f'Tolu & Marco\n\nHalf your guests have replied to the White wedding: 70 of 139 parties, 162 people coming.\n\n{APP}/parties?status=attending')


email(id='notify-milestone', group='Notifications', name='Milestone', when='At 25, 50, 75 and 100% of parties replied, per event, for members set to Milestones.',
      to='Hosts set to Milestones', frm=FROM, status='Built (plain text only)', source='event-notices.service.ts · milestones', notes=['100% reads “Everyone has replied to the White wedding”.'],
      variants=[n_milestone()])

email(id='notify-reply-by', group='Notifications', name='Reply-by reminder', when='3 days before the reply-by date, and on the day (09:00 where the event is).', to='Hosts with Reminders on', frm=FROM,
      status='Built (plain text only)', source='scheduled-notices.service.ts · replyBy', notes=[],
      variants=[notification('3 days before', '3 days to the reply-by date for the White wedding', '42 parties haven’t replied yet.', '3 days to the reply-by date for the White wedding. 42 parties haven’t replied.',
                             detail=p('A nudge on WhatsApp from you works better than anything we could send. Start with the 18 who opened the invitation but didn’t reply.', size=15, color=MUTED, cls='mu', margin='0'),
                             cta=('See who hasn’t replied', APP + '/parties?status=awaiting'), foot=['You get these because Reminders are on. ' + a('Change what Ona emails you', APP + '/settings/notifications', color=MUTED), FOOT_ADDR],
                             text=f'Tolu & Marco\n\n3 days to the reply-by date for the White wedding. 42 parties haven\'t replied (18 opened it).\n\n{APP}/parties?status=awaiting'),
                notification('On the day', 'Replies for the White wedding are due today', '42 parties haven’t replied yet.', 'Replies for the White wedding are due today. 42 parties haven’t replied.',
                             cta=('See who hasn’t replied', APP + '/parties?status=awaiting'), foot=['You get these because Reminders are on. ' + a('Change what Ona emails you', APP + '/settings/notifications', color=MUTED), FOOT_ADDR],
                             text=f'Tolu & Marco\n\nReplies for the White wedding are due today. 42 parties haven\'t replied.\n\n{APP}/parties?status=awaiting')])


def digest():
    def wedding_block(names, role, chips, link, last=False):
        c = ' '.join(chips)
        return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:0 0 4px"><p class="tx" style="margin:0;font:400 21px/1.3 {SERIF};color:{INK}">{names}</p>'
                f'<p class="mu" style="margin:2px 0 12px;font:400 13px/1.4 {SANS};color:{MUTED}">{role}</p><p style="margin:0 0 12px;line-height:2.2">{c}</p>{a("Open " + names, link)}</td></tr></table>'
                + ('' if last else hr('20px 0')))
    blocks = (wedding_block('Tolu &amp; Marco', 'You’re the owner', [badge('attending', '12 coming'), badge('declined', '2 can’t make it'), badge('approval', '3 waiting for your OK')], APP + '/w/1')
              + wedding_block('Adaeze &amp; Femi', 'You’re helping · your guests only', [badge('attending', '3 coming')], APP + '/w/2', last=True))
    body = (header(right='Sun, 13 Dec')
            + card(row(eyebrow('Your daily digest'), '30px 40px 0') + row(h2('Today’s replies', size=26, margin='0 0 20px')) + row(blocks, '0 40px 32px'))
            + footer(['You get these because your notifications are set to <b>Daily digest</b>. ' + a('Change what Ona emails you', APP + '/settings/notifications', color=MUTED), FOOT_ADDR]))
    subj = 'Today’s replies: 15 coming, 2 can’t make it'
    pre = 'Tolu & Marco: 12 coming, 2 can’t, 3 waiting for your OK · Adaeze & Femi: 3 coming'
    return V('Two weddings', subj, pre, page(subj, pre, body), f'''Today's replies

Tolu & Marco (you're the owner)
12 coming, 2 can't make it, 3 waiting for your OK
{APP}/w/1

Adaeze & Femi (you're helping, your guests only)
3 coming
{APP}/w/2''')


email(id='notify-digest', group='Notifications', name='Daily digest', when='Once a day (the evening, in the person’s time zone), one email across all weddings with news, for members set to Daily digest.',
      to='Members set to Daily digest', frm=FROM, status='Built (plain text only)', source='scheduled-notices.service.ts · digest',
      notes=['Subject carries the totals, so it’s useful unopened. Skipped on days with nothing new.', 'Contributors’ lines only count their own guests (as now).'],
      variants=[digest()])


def weekly():
    def block(names, role, week, total, invited, due, link, last=False):
        pct = round(total / invited * 100)
        return (f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td>'
                f'<p class="tx" style="margin:0;font:400 21px/1.3 {SERIF};color:{INK}">{names}</p>'
                f'<p class="mu" style="margin:2px 0 12px;font:400 13px/1.4 {SANS};color:{MUTED}">{role}</p>'
                f'<p style="margin:0 0 14px;line-height:2.2">{" ".join(week)}</p>'
                f'<p class="tx" style="margin:0 0 8px;font:600 14px/1.4 {SANS};color:{INK}">{total} of {invited} parties have replied ({pct}%)</p>'
                + meter([('attending', total), ('notsent', invited - total)], invited)
                + f'<p class="mu" style="margin:10px 0 12px;font:400 13px/1.5 {SANS};color:{MUTED}">{due}</p>{a("Open " + names, link)}</td></tr></table>'
                + ('' if last else hr('22px 0')))
    blocks = (block('Tolu &amp; Marco', 'You’re the owner · White wedding', [badge('attending', '24 coming'), badge('declined', '6 can’t make it'), badge('approval', '3 waiting for your OK')],
                    70, 139, 'Replies are due in 12 days (Sat, 1 May). 18 parties opened it but haven’t replied.', APP + '/w/1')
              + block('Adaeze &amp; Femi', 'You’re helping · your guests only', [badge('attending', '4 coming')], 9, 15, 'Replies are due in 3 weeks.', APP + '/w/2', last=True))
    body = (header(right='7–13 Dec')
            + card(row(eyebrow('Your week on Ona'), '30px 40px 0') + row(h2('34 replies this week', size=26, margin='0 0 6px'))
                   + row(muted('Across 2 weddings. Here’s where each one stands.', size=15, margin='0 0 22px')) + row(blocks, '0 40px 32px'))
            + footer(['You get these because your notifications are set to <b>Weekly summary</b>. ' + a('Change what Ona emails you', APP + '/settings/notifications', color=MUTED), FOOT_ADDR]))
    subj = 'Your week: 34 replies across 2 weddings'
    pre = 'Tolu & Marco: 70 of 139 replied, due in 12 days · Adaeze & Femi: 9 of 15'
    return V('Two weddings', subj, pre, page(subj, pre, body), f'''34 replies this week, across 2 weddings (7 to 13 Dec)

Tolu & Marco (you're the owner, White wedding)
This week: 24 coming, 6 can't make it, 3 waiting for your OK
70 of 139 parties have replied (50%). Replies are due in 12 days (Sat, 1 May). 18 opened it but haven't replied.
{APP}/w/1

Adaeze & Femi (you're helping, your guests only)
This week: 4 coming
9 of 15 have replied. Replies are due in 3 weeks.
{APP}/w/2''')


email(id='notify-weekly', group='Notifications', name='Weekly summary', when='Monday 09:00 in the person’s time zone, for members set to Weekly summary. New: an alternative to (or an option beside) the daily digest.',
      to='Members set to Weekly summary', frm=FROM, status='New', source='— (scheduled-notices.service.ts, beside digest)',
      notes=['One email a week per person instead of up to seven: the cheaper choice if email volume starts to cost real money.',
             'Adds what a daily line can’t: where each wedding stands overall and how long until replies are due.',
             'Skipped in a week with no replies and nothing pending; stops after the wedding’s last event.'],
      variants=[weekly()])


# =====================================================================================================  OTHER

def contact_ack():
    body = (header()
            + card(row(h1('We got your message, Tolu', size=28), '34px 40px 0')
                   + row(p('Thanks for writing. We’ll reply to this address as soon as we can. If you think of anything else, reply to this email.', color=MUTED, cls='mu', margin='0 0 20px'))
                   + row(kv([('Topic', 'Payments &amp; keepsakes'), ('Wedding link', 'onarsvp.com/tolu-marco'), ('Your message', 'I paid for Signature but the button still says Unlock. Reference ONA-KS-7QF2M9.')]), '0 40px 34px'))
            + footer(['You’re getting this because you wrote to us from onarsvp.com/contact.', FOOT_ADDR]))
    subj = 'We got your message'
    pre = 'We’ll reply to this address as soon as we can.'
    return V('Payments topic', subj, pre, page(subj, pre, body), '''We got your message, Tolu

Thanks for writing. We'll reply to this address as soon as we can. If you think of anything else, reply to this email.

Topic: Payments & keepsakes
Your message: I paid for Signature but the button still says Unlock.''')


email(id='contact-received', group='Other', name='Contact form: we got your message', when='After someone sends the website’s contact form. New.', to='The address they gave', frm=FROM,
      reply='The team’s contact address', status='New', source='global/contact/contact.service.ts',
      notes=['Privacy requests get the same email, from the privacy address.', 'No promised reply time until there’s a support rota.'], variants=[contact_ack()])


# =====================================================================================================  ADMIN

def admin(label, subj, title, lede, pairs, *, level='info', cta=('Open Ona Admin', 'https://admin.onarsvp.com'), text='', foot=None):
    bar = {'info': '#2E4A8C', 'warn': '#C9932E', 'urgent': CLAY}[level]
    body = (f'<tr><td style="padding:0 8px 16px">{mark(size=18, tag="ADMIN")}</td></tr>'
            + card(f'<tr><td style="height:4px;background:{bar};font-size:0;line-height:0">&nbsp;</td></tr>'
                   + row(h2(title, size=22, margin='0 0 8px'), '26px 32px 0') + row(p(lede, size=15, color=MUTED, cls='mu', margin='0 0 18px'), '0 32px')
                   + row(kv(pairs, mono_vals=True), '0 32px 20px') + row(ghost(*cta), '0 32px 28px'), radius=12)
            + f'<tr><td style="padding:20px 16px 0"><p class="mu" style="margin:0;font:400 12px/1.6 {SANS};color:{MUTED}">{foot or "Sent to the addresses in ALERT_EMAILS (else every active admin). Ona Admin, platform alerts."}</p></td></tr>')
    return V(label, subj, subj, page(subj, lede, body), text)


email(id='admin-new-account', group='Admin', name='New account', when='Each new account, up to the hourly limit; past it, one “Many new accounts this hour” instead.',
      to='ALERT_EMAILS, else every active admin', frm='Ona Alerts <alerts@onarsvp.com>', status='Built (plain text only)', source='auth/services/new-account-alerts.service.ts',
      notes=['Names the person by decision (13 Dec 2026), so it holds personal data: team only, never in the subject or the logs.', 'Utilitarian on purpose: monospace values, an Admin tag, a colour bar for how urgent it is.'],
      variants=[admin('One account', '[Ona] New account', 'Someone just created an account', 'A couple signed up with Google.',
                      [('Name', 'Tolu Adeyemi'), ('Email', 'tolu.adeyemi@gmail.com'), ('Signed up with', 'Google'), ('How', 'signing up'), ('When', '2026-12-13 14:28 UTC'), ('Accounts now', '1,284')],
                      text='Someone just created an Ona account.\nName: Tolu Adeyemi\nEmail: tolu.adeyemi@gmail.com\nSigned up with: Google\nHow: signing up\nWhen: 2026-12-13T14:28:00Z\nAccounts now: 1284'),
                admin('Many this hour', '[Ona] Many new accounts this hour', 'Many new accounts this hour', 'More than 20 accounts were created this hour. The rest aren’t emailed one by one; the next hour starts again.',
                      [('This hour', '21+'), ('Limit', '20 an hour (NEW_ACCOUNT_ALERTS_PER_HOUR)')], level='warn', cta=('See users in Ona Admin', 'https://admin.onarsvp.com/users'),
                      text='More than 20 accounts were created this hour. The rest aren\'t emailed one by one; the next hour starts again. See Users in the admin portal.')])

email(id='admin-alert', group='Admin', name='System alert', when='Platform limits and failures: the code-sending cap at 70% and when sends pause; later, payment webhooks failing, the purge stuck, the keepsake renderer down.',
      to='ALERT_EMAILS, else every active admin', frm='Ona Alerts <alerts@onarsvp.com>', status='Built (plain text only) for the code cap', source='auth/services/otp.service.ts · alertOnce',
      notes=['At most once an hour per alert. Counts and settings only: no guest or account details in any alert but the new-account one.', 'Three levels: info (blue), heads-up (amber), urgent (clay).', 'Top domain and Most to one address aren’t tracked yet: a small per-hour count in Redis on each code sent (domain and a hash of the address, never the address).'],
      variants=[admin('Heads-up', '[Ona] Sign-in codes at 70% of the hourly cap', 'Sign-in codes at 70% of the hourly cap', '2,100 of 3,000 code emails were sent in the last hour. Sends pause at the cap.',
                      [('Sent this hour', '2,100'), ('Cap', '3,000 (OTP_MAX_SENDS_PER_HOUR)'), ('Top domain', 'gmail.com (61%)'), ('Most to one address', '9 codes')], level='warn',
                      text='2,100 of 3,000 code emails were sent in the last hour. Sends pause at the cap (OTP_MAX_SENDS_PER_HOUR).'),
                admin('Urgent', '[Ona] Sign-in codes paused', 'Sign-in codes are paused', 'The hourly cap was reached, so nobody can get a code until the hour ends. Apple and Google sign-in still work.',
                      [('Sent this hour', '3,000'), ('Resumes', '15:00 UTC'), ('What to do', 'Check for abuse first; raise OTP_MAX_SENDS_PER_HOUR if it’s real traffic')], level='urgent',
                      text='The hourly cap was reached, so nobody can get a code until 15:00 UTC. Apple and Google sign-in still work. Check for abuse first; raise OTP_MAX_SENDS_PER_HOUR if it\'s real traffic.')])

email(id='admin-contact', group='Admin', name='Contact message (to the team)', when='Each message from the website’s contact form.', to='The contact address (privacy topic: the privacy address)',
      frm='Ona Alerts <alerts@onarsvp.com>', reply='The person who wrote', status='Built (plain text only)', source='global/contact/contact.service.ts', notes=['Reply straight from the inbox: Reply-To is the sender.'],
      variants=[admin('Payments topic', 'Contact (payments): Tolu Adeyemi', 'Tolu Adeyemi wrote in', 'Topic: Payments &amp; keepsakes. Reply to this email to answer them.',
                      [('From', 'Tolu Adeyemi &lt;tolu@example.com&gt;'), ('Wedding link', 'onarsvp.com/tolu-marco'), ('Message', 'I paid for Signature but the button still says Unlock. Reference ONA-KS-7QF2M9.')],
                      cta=('Open in Ona Admin', 'https://admin.onarsvp.com/contact'), foot='Saved in Ona Admin → Contact even if this email fails.',
                      text='From: Tolu Adeyemi <tolu@example.com>\nTopic: payments\nWedding link: onarsvp.com/tolu-marco\n\nI paid for Signature but the button still says Unlock. Reference ONA-KS-7QF2M9.')])

email(id='admin-recovery-code', group='Admin', name='Recovery code used (to the admin)', when='An admin signs in to Ona Admin with a recovery code.', to='That admin', frm=FROM,
      status='Built (plain text only)', source='admin/auth/admin-sign-in.service.ts · tellRecoveryCodeUsed', notes=[],
      variants=[admin('7 left', 'A recovery code was used to sign in to Ona Admin', 'A recovery code was used to sign in', 'Someone signed in to Ona Admin with one of your recovery codes.',
                      [('When', '2026-12-13 14:28 UTC'), ('Codes left', '7 of 10')], level='urgent', cta=('Get new recovery codes', 'https://admin.onarsvp.com/security'),
                      foot='If this wasn’t you, ask another admin to reset your password and two-step sign-in straight away.',
                      text='Someone signed in to Ona Admin with one of your recovery codes. You have 7 left.\n\nIf this wasn\'t you, ask another admin to reset your password and two-step sign-in straight away.')])


# =====================================================================================================  SENDERS
NOREPLY = 'Ona <no-reply@mail.onarsvp.com>'
HELLO = 'Ona <hello@onarsvp.com>'
REPLY_OK = {'welcome', 'sign-in-method-added', 'sign-in-email-changed', 'keepsake-receipt', 'contact-received'}
for _e in EMAILS:
    if _e['id'] == 'founder-note':
        continue
    if _e['id'] == 'edit-reply-link':
        _e['frm'] = 'Tolu & Marco via Ona <no-reply@mail.onarsvp.com>'
    elif _e['id'] in REPLY_OK:
        _e['frm'] = HELLO
        _e.setdefault('reply', None)
    else:
        _e['frm'] = NOREPLY
