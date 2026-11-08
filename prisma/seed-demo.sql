-- Development only: a published demo invitation with open links, to try the
-- guest page. Run after seed.sql (for its music). Safe to run more than once:
-- it replaces the demo wedding each time.
--
--   Open link:        http://localhost:3000/api/i/demo-tolu-marco/trad
--   A group's link:   http://localhost:3000/api/i/demo-tolu-marco/trad?l=demo-church-group-link-01
--   Sign in as the couple with +2348000000001 (the code is printed in the API log).

DELETE FROM weddings WHERE id = 'de000000-0000-4000-8000-000000000001';

INSERT INTO users (id, name, phone, updated_at)
VALUES ('de000000-0000-4000-8000-0000000000a1', 'Demo Owner', '+2348000000001', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth_identities (id, user_id, provider, subject)
VALUES ('de000000-0000-4000-8000-0000000000a2', 'de000000-0000-4000-8000-0000000000a1', 'phone', '+2348000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO weddings (id, slug, name_a, name_b, emblem, music_track_id, timezone, created_by_id, updated_at)
VALUES ('de000000-0000-4000-8000-000000000001', 'demo-tolu-marco', 'Tolu', 'Marco', 'rings',
        (SELECT id FROM music_tracks WHERE id = '5d0c3a52-6a3e-4b8e-9a51-0c1f1a6b2e01'),
        'Africa/Lagos', 'de000000-0000-4000-8000-0000000000a1', now());

INSERT INTO wedding_members (id, wedding_id, user_id, role, joined_at)
VALUES ('de000000-0000-4000-8000-000000000002', 'de000000-0000-4000-8000-000000000001',
        'de000000-0000-4000-8000-0000000000a1', 'owner', now());

INSERT INTO invitations (id, wedding_id, slug, kind, date, timezone, position, state, draft, published_at, updated_at)
VALUES ('de000000-0000-4000-8000-000000000003', 'de000000-0000-4000-8000-000000000001', 'trad',
        'traditional', '2027-06-12', 'Africa/Lagos', 0, 'live', '{"where": {"shown": true, "venue": "The Ọ̀rẹ́ Gardens", "address": "14 Bourdillon Road, Ikoyi, Lagos", "startTime": "16:00", "notes": "Valet parking at the north gate", "showMaps": true}, "day": {"shown": true, "items": [{"time": "15:30", "title": "Guests arrive", "note": "Zobo and chapman on the terrace"}, {"time": "16:00", "title": "Ceremony", "note": "On the garden lawn"}, {"time": "17:30", "title": "Cocktails & photos", "note": "Small chops and live highlife"}, {"time": "19:00", "title": "Dinner & toasts", "note": "Under the canopy"}, {"time": "21:00", "title": "After-party", "note": "Same venue. Bring your best moves."}]}, "dress": {"shown": true, "code": "Garden formal", "guidance": "Wear earthy tones if you can. Heels sink on the lawn, so block heels or flats are your friend.", "palette": "terracotta-sage", "custom": [{"hex": "#D9A441", "name": "Mustard"}]}, "asoebi": {"shown": true, "fabric": "Burnt clay damask gele & wrapper set", "price": {"amount": 4500000, "currency": "NGN"}, "priceUnit": "per set", "orderBy": "2027-03-15", "howToOrder": "Transfer to Zenith Bank 1012345678 (Funmilayo Adeyemi), then send your receipt to Aunty Funmi on WhatsApp."}, "stay": {"shown": true, "places": [{"name": "The Lagoon House", "description": "Victoria Island · about 10 minutes'' drive", "bookingCode": "TOLUMARCO27", "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Victoria+Island+Lagos"}, {"name": "Courtyard Suites Ikoyi", "description": "Ikoyi · 5 minutes'' walk"}]}, "gifts": {"shown": true, "ideas": [{"name": "Dutch oven", "icon": "pot", "note": "For jollof in our first home"}, {"name": "Honeymoon fund", "icon": "plane", "note": "Zanzibar, via the accounts below"}], "accounts": [{"label": "Naira account", "currency": "NGN", "bank": "GTBank", "accountNumber": "0123456789", "accountName": "Tolu Bakare & Marco Rossi"}, {"label": "Sending from abroad", "currency": "GBP", "bank": "Barclays", "accountNumber": "12345678", "sortCode": "040075", "accountName": "Tolu Bakare", "reference": "Wedding gift"}]}, "faq": {"shown": true, "items": [{"question": "Can I bring my children?", "answer": "Children are very welcome if they''re named on your invitation."}, {"question": "Is there parking?", "answer": "Yes. Valet parking is at the north gate, and it''s free."}]}, "rsvp": {"replyBy": "2027-05-01", "defaultPlusOnes": 1, "askDietary": true, "askSong": true, "askNote": true}, "thanks": {"message": "Thank you. We can''t wait to celebrate with you."}}'::jsonb, now(), now());

-- The published snapshot: what guestSnapshot() would freeze at publish.
INSERT INTO invitation_versions (id, invitation_id, content, hash, published_by_id)
SELECT 'de000000-0000-4000-8000-000000000004', i.id,
       jsonb_build_object(
         'nameA', w.name_a, 'nameB', w.name_b, 'nameStyle', w.name_style, 'emblem', w.emblem,
         'theme', w.theme, 'palette', w.palette, 'currency', w.currency,
         'music', (SELECT jsonb_build_object('id', t.id, 'title', t.title, 'version', t.version,
                     'durationSec', t.duration_sec, 'opusUrl', t.opus_url, 'aacUrl', t.aac_url)
                   FROM music_tracks t WHERE t.id = w.music_track_id),
         'event', jsonb_build_object('kind', i.kind, 'name', i.name, 'date', '2027-06-12',
                    'noDateYet', false, 'timezone', i.timezone),
         'content', i.draft),
       'demo', w.created_by_id
FROM invitations i JOIN weddings w ON w.id = i.wedding_id
WHERE i.id = 'de000000-0000-4000-8000-000000000003';

-- The hash doesn't match, so the builder shows "unpublished changes"; publishing from the app fixes it.
UPDATE invitations
SET published_version_id = 'de000000-0000-4000-8000-000000000004', published_hash = 'demo'
WHERE id = 'de000000-0000-4000-8000-000000000003';

INSERT INTO open_links (id, invitation_id, default_for, label, code)
VALUES ('de000000-0000-4000-8000-000000000005', 'de000000-0000-4000-8000-000000000003',
        'de000000-0000-4000-8000-000000000003', 'Invitation link', 'demo-main-invitation-link');

INSERT INTO open_links (id, invitation_id, label, code, plus_ones, requires_approval)
VALUES ('de000000-0000-4000-8000-000000000006', 'de000000-0000-4000-8000-000000000003',
        'Church WhatsApp group', 'demo-church-group-link-01', 2, true);
