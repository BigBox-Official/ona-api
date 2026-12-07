-- Development only: two published demo invitations (traditional and white
-- wedding) with open links, to try the guest page. Run after seed.sql (for its music). Safe to run more than once:
-- it replaces the demo wedding each time.
--
--   Open link:        http://localhost:3000/i/demo-tolu-marco/trad
--   Second event:     http://localhost:3000/i/demo-tolu-marco/white
--   A group's link:   http://localhost:3000/i/demo-tolu-marco/trad?l=demo-church-group-link-01
--   Sign in as the couple with +2348000000001 (the code is printed in the API log).
--
-- A second wedding, Kemi & Sola (/i/demo-kemi-sola/trad), is owned by someone
-- else (+2348000000002) and has the first user (+2348000000001) as a
-- contributor: a quota, one allowed event, a plus-one cap and approval. See the
-- end of this file for what it holds.

DELETE FROM weddings WHERE id IN ('de000000-0000-4000-8000-000000000001', 'de000000-0000-4000-8000-000000000101');

INSERT INTO users (id, name, phone, updated_at)
VALUES ('de000000-0000-4000-8000-0000000000a1', 'Demo Owner', '+2348000000001', now())
ON CONFLICT (id) DO NOTHING;

-- Sign in by email code as demo-owner@example.com (the code is in the log).
UPDATE users SET email = 'demo-owner@example.com' WHERE id = 'de000000-0000-4000-8000-0000000000a1';
INSERT INTO auth_identities (id, user_id, provider, subject)
VALUES ('de000000-0000-4000-8000-0000000000a3', 'de000000-0000-4000-8000-0000000000a1', 'email', 'demo-owner@example.com')
ON CONFLICT DO NOTHING;

INSERT INTO weddings (id, slug, name_a, name_b, timezone, created_by_id, updated_at)
VALUES ('de000000-0000-4000-8000-000000000001', 'demo-tolu-marco', 'Tolu', 'Marco',
        'Africa/Lagos', 'de000000-0000-4000-8000-0000000000a1', now());

INSERT INTO wedding_members (id, wedding_id, user_id, role, joined_at)
VALUES ('de000000-0000-4000-8000-000000000002', 'de000000-0000-4000-8000-000000000001',
        'de000000-0000-4000-8000-0000000000a1', 'owner', now());

INSERT INTO invitations (id, wedding_id, slug, kind, date, timezone, position, state, emblem, music_track_id, draft, published_at, updated_at)
VALUES ('de000000-0000-4000-8000-000000000003', 'de000000-0000-4000-8000-000000000001', 'trad',
        'traditional', '2027-06-12', 'Africa/Lagos', 0, 'live', 'rings',
        (SELECT id FROM music_tracks WHERE id = '5d0c3a52-6a3e-4b8e-9a51-0c1f1a6b2e01'), '{"where": {"shown": true, "venue": "The Ọ̀rẹ́ Gardens", "address": "14 Bourdillon Road, Ikoyi, Lagos", "startTime": "16:00", "notes": "Valet parking at the north gate", "showMaps": true}, "day": {"shown": true, "items": [{"time": "15:30", "title": "Guests arrive", "note": "Zobo and chapman on the terrace"}, {"time": "16:00", "title": "Ceremony", "note": "On the garden lawn"}, {"time": "17:30", "title": "Cocktails & photos", "note": "Small chops and live highlife"}, {"time": "19:00", "title": "Dinner & toasts", "note": "Under the canopy"}, {"time": "21:00", "title": "After-party", "note": "Same venue. Bring your best moves."}]}, "dress": {"shown": true, "code": "Garden formal", "guidance": "Wear earthy tones if you can. Heels sink on the lawn, so block heels or flats are your friend.", "palette": "terracotta-sage", "custom": [{"hex": "#D9A441", "name": "Mustard"}]}, "asoebi": {"shown": true, "fabric": "Burnt clay damask gele & wrapper set", "price": {"amount": 4500000, "currency": "NGN"}, "priceUnit": "per set", "orderBy": "2027-03-15", "howToOrder": "Transfer to Zenith Bank 1012345678 (Funmilayo Adeyemi), then send your receipt to Aunty Funmi on WhatsApp."}, "stay": {"shown": true, "places": [{"name": "The Lagoon House", "description": "Victoria Island · about 10 minutes'' drive", "bookingCode": "TOLUMARCO27", "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Victoria+Island+Lagos"}, {"name": "Courtyard Suites Ikoyi", "description": "Ikoyi · 5 minutes'' walk"}]}, "gifts": {"shown": true, "ideas": [{"name": "Dutch oven", "icon": "pot", "note": "For jollof in our first home"}, {"name": "Honeymoon fund", "icon": "plane", "note": "Zanzibar, via the accounts below"}], "accounts": [{"label": "Naira account", "currency": "NGN", "bank": "GTBank", "accountNumber": "0123456789", "accountName": "Tolu Bakare & Marco Rossi"}, {"label": "Sending from abroad", "currency": "GBP", "bank": "Barclays", "accountNumber": "12345678", "sortCode": "040075", "accountName": "Tolu Bakare", "reference": "Wedding gift"}]}, "faq": {"shown": true, "items": [{"question": "Can I bring my children?", "answer": "Children are very welcome if they''re named on your invitation."}, {"question": "Is there parking?", "answer": "Yes. Valet parking is at the north gate, and it''s free."}]}, "rsvp": {"replyBy": "2027-05-01", "defaultPlusOnes": 1, "askDietary": true, "askSong": true, "askNote": true}, "thanks": {"message": "Thank you. We can''t wait to celebrate with you."}}'::jsonb, now(), now());

-- The published snapshot: what guestSnapshot() would freeze at publish. The
-- couple's names and currency aren't in it: guest pages read them live.
INSERT INTO invitation_versions (id, invitation_id, content, hash, published_by_id)
SELECT 'de000000-0000-4000-8000-000000000004', i.id,
       jsonb_build_object(
         'nameStyle', i.name_style, 'emblem', i.emblem, 'theme', i.theme, 'palette', i.palette,
         'music', (SELECT jsonb_build_object('id', t.id, 'title', t.title, 'version', t.version,
                     'durationSec', t.duration_sec, 'opusUrl', t.opus_url, 'aacUrl', t.aac_url)
                   FROM music_tracks t WHERE t.id = i.music_track_id),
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

-- The second event: a white wedding the day after, in a church. It copies the
-- first one's look and content, with its own venue.
INSERT INTO invitations (id, wedding_id, slug, kind, date, timezone, position, state, emblem, music_track_id, draft, published_at, updated_at)
SELECT 'de000000-0000-4000-8000-000000000007', wedding_id, 'white', 'white', '2027-06-13', timezone, 1, 'live',
       'chapel', music_track_id,
       jsonb_set(jsonb_set(draft, '{where,venue}', '"St. Saviour''s Church"'), '{where,startTime}', '"11:00"'),
       now(), now()
FROM invitations WHERE id = 'de000000-0000-4000-8000-000000000003';

INSERT INTO invitation_versions (id, invitation_id, content, hash, published_by_id)
SELECT 'de000000-0000-4000-8000-000000000008', i.id,
       jsonb_build_object(
         'nameStyle', i.name_style, 'emblem', i.emblem, 'theme', i.theme, 'palette', i.palette,
         'music', (SELECT jsonb_build_object('id', t.id, 'title', t.title, 'version', t.version,
                     'durationSec', t.duration_sec, 'opusUrl', t.opus_url, 'aacUrl', t.aac_url)
                   FROM music_tracks t WHERE t.id = i.music_track_id),
         'event', jsonb_build_object('kind', i.kind, 'name', i.name, 'date', '2027-06-13',
                    'noDateYet', false, 'timezone', i.timezone),
         'content', i.draft),
       'demo', w.created_by_id
FROM invitations i JOIN weddings w ON w.id = i.wedding_id
WHERE i.id = 'de000000-0000-4000-8000-000000000007';

UPDATE invitations
SET published_version_id = 'de000000-0000-4000-8000-000000000008', published_hash = 'demo'
WHERE id = 'de000000-0000-4000-8000-000000000007';

INSERT INTO open_links (id, invitation_id, default_for, label, code)
VALUES ('de000000-0000-4000-8000-000000000009', 'de000000-0000-4000-8000-000000000007',
        'de000000-0000-4000-8000-000000000007', 'Invitation link', 'demo-white-invitation-link');

-- ---------------------------------------------------------------------------
-- A big guest list: 1,500 generated parties on the demo wedding, for trying the
-- app's lists and Home on a device. Replaced with the wedding on every run (the
-- delete at the top cascades), and the same every time: ids and tokens come
-- from the party number, so a link you copied keeps working.
--
-- Statuses by party number (n % 100):
--    0-14  not sent          55-84  attending (every third one only partly)
--   15-39  awaiting          85-91  declined
--   40-54  opened            92-94  open-link replies waiting for approval
--   99     awaiting (sent)   95-97  open-link replies, approved
--   98     not invited to anything
-- Every 250th party shares the previous one's phone (a possible duplicate).
-- Every even-numbered host-added party is also invited to the white wedding,
-- with its own status (see the end). Every 12th has no phone. Some have diets, notes, songs and messages.
-- ---------------------------------------------------------------------------

-- Ids made from a name must be valid UUIDs the API accepts (version 4, variant
-- 8): a bare md5 cast has random version and variant digits, which
-- ParseUUIDPipe refuses.
CREATE FUNCTION pg_temp.demo_uuid(seed text) RETURNS uuid
LANGUAGE sql IMMUTABLE AS $$
  SELECT (substr(h, 1, 12) || '4' || substr(h, 14, 3) || '8' || substr(h, 18, 15))::uuid
  FROM (SELECT md5(seed) AS h) hash
$$;

CREATE TEMP TABLE demo_guest AS
WITH names AS (
  SELECT
    ARRAY['Ọlá','Adébáyọ','Ngozi','Chinedu','Funmilayo','Tunde','Amaka','Emeka','Yetunde','Kemi',
          'Segun','Ifeoma','Bola','Chioma','Femi','Aisha','Ibrahim','Zainab','Kunle','Nneka'] AS firsts,
    ARRAY['Adeyemi','Okafor','Bakare','Eze','Balogun','Adéwálé','Nwosu','Ogunleye','Mohammed','Okonkwo',
          'Abiola','Ojo','Danjuma','Chukwu','Fashola','Ibe','Lawal','Onyeama','Akin','Ṣóbọ̀wálé'] AS lasts
), base AS (
  SELECT
    n,
    n % 100 AS bucket,
    firsts[(n * 7) % 20 + 1] AS first_name,
    lasts[(n * 11) % 20 + 1] AS last_name
  FROM generate_series(1, 1500) AS n, names
)
SELECT
  n, bucket, first_name, last_name,
  1 + (n % 4 = 0)::int + (n % 9 = 0)::int + (n % 14 = 0)::int AS member_count,
  CASE
    WHEN n % 10 = 0 THEN 'The ' || last_name || ' family'
    WHEN n % 4 = 0 THEN 'Mr & Mrs ' || last_name
    ELSE first_name || ' ' || last_name
  END AS party_name,
  -- Every 12th has none, unless it is the 250th-multiple that must match the one before.
  CASE
    WHEN n % 12 = 0 AND n % 250 <> 0 THEN NULL
    WHEN n % 250 = 0 THEN '+2348030' || lpad((n - 1)::text, 6, '0')
    ELSE '+2348030' || lpad(n::text, 6, '0')
  END AS phone,
  CASE WHEN n % 5 = 0
    THEN lower(translate(first_name, 'ỌọÁáÀàÉéÈèÍíÌìÓóÒòÚúÙùṢṣ', 'OoAaAaEeEeIiIiOoOoUuUuSs')) || n || '@example.com'
  END AS email,
  now() - interval '40 days' + n * interval '25 minutes' AS created_at,
  (bucket BETWEEN 15 AND 91 OR bucket = 99) AS was_sent,
  (bucket BETWEEN 40 AND 91) AS was_opened,
  (bucket BETWEEN 55 AND 97) AS has_replied,
  CASE WHEN bucket BETWEEN 85 AND 91 THEN 'declined' WHEN bucket BETWEEN 55 AND 97 THEN 'attending' ELSE 'none' END AS response
FROM base;

CREATE TEMP TABLE demo_member AS
SELECT
  g.n, p.pos,
  CASE WHEN p.pos = 0 THEN g.first_name ELSE (
    ARRAY['Ọlá','Adébáyọ','Ngozi','Chinedu','Funmilayo','Tunde','Amaka','Emeka','Yetunde','Kemi',
          'Segun','Ifeoma','Bola','Chioma','Femi','Aisha','Ibrahim','Zainab','Kunle','Nneka']
  )[(g.n * 3 + p.pos * 5) % 20 + 1] END || ' ' || g.last_name AS name,
  (CASE WHEN p.pos >= 2 THEN 'child' ELSE 'adult' END)::member_type AS type,
  CASE
    WHEN p.pos > 0 THEN '{}'::text[]
    WHEN g.n % 23 = 0 THEN ARRAY['vegan', 'gluten_free']::text[]
    WHEN g.n % 17 = 0 THEN ARRAY['nut_allergy']::text[]
    WHEN g.n % 13 = 0 THEN ARRAY['halal']::text[]
    WHEN g.n % 11 = 0 THEN ARRAY['vegetarian']::text[]
    ELSE '{}'::text[]
  END AS diet,
  CASE WHEN p.pos = 0 AND g.n % 17 = 0 AND g.n % 23 <> 0 THEN 'Severe, carries an EpiPen' END AS diet_note,
  CASE WHEN p.pos = 0 AND g.n % 29 = 0 THEN 'Flying in from London, needs a lift from the airport' END AS note
FROM demo_guest g, LATERAL generate_series(0, g.member_count - 1) AS p(pos);

-- Parties. Open-link replies came in through a link, so no one added them.
INSERT INTO parties (id, wedding_id, name, phone, email, side, allowance, source, added_by_member_id,
                     approval, possible_duplicate_of_id, search_text, created_at, updated_at)
SELECT
  pg_temp.demo_uuid('demo-party-' || g.n),
  'de000000-0000-4000-8000-000000000001',
  g.party_name, g.phone, g.email,
  (ARRAY['bride', 'groom', 'both'])[g.n % 3 + 1]::party_side,
  greatest(g.member_count - 1, g.n % 3),
  (CASE WHEN g.bucket BETWEEN 92 AND 97 THEN 'open_link' ELSE 'host' END)::party_source,
  CASE WHEN g.bucket BETWEEN 92 AND 97 THEN NULL ELSE 'de000000-0000-4000-8000-000000000002'::uuid END,
  'none',
  CASE WHEN g.n % 250 = 0 THEN pg_temp.demo_uuid('demo-party-' || (g.n - 1)) END,
  -- What the app's search matches: names, phone digits and email, lowercase without accents.
  translate(lower(concat_ws(' ', g.party_name,
    (SELECT string_agg(m.name, ' ' ORDER BY m.pos) FROM demo_member m WHERE m.n = g.n),
    regexp_replace(g.phone, '\D', '', 'g'), g.email)),
    'ọáàéèíìóòúùṣ', 'oaaeeiioouus'),
  g.created_at, now()
FROM demo_guest g;

INSERT INTO members (id, party_id, position, name, type, diet, diet_note, note, updated_at)
SELECT pg_temp.demo_uuid('demo-member-' || m.n || '-' || m.pos), pg_temp.demo_uuid('demo-party-' || m.n),
       m.pos, m.name, m.type, m.diet, m.diet_note, m.note, now()
FROM demo_member m;

-- One record per party for the demo invitation, except the one not invited.
INSERT INTO party_invitations (id, party_id, invitation_id, token, response, sent_at, first_opened_at,
                               last_opened_at, replied_at, song, message, pending_approval,
                               source_open_link_id, updated_at)
SELECT
  pg_temp.demo_uuid('demo-record-' || g.n),
  pg_temp.demo_uuid('demo-party-' || g.n),
  'de000000-0000-4000-8000-000000000003',
  -- 24 URL-safe characters, like the app's own tokens (18 random bytes).
  translate(encode(decode(md5('demo-token-a-' || g.n) || substr(md5('demo-token-b-' || g.n), 1, 4), 'hex'), 'base64'), '+/', '-_'),
  g.response::rsvp_response,
  CASE WHEN g.was_sent THEN g.created_at + interval '1 hour' END,
  CASE WHEN g.was_opened THEN g.created_at + interval '4 hours' END,
  CASE WHEN g.was_opened THEN g.created_at + interval '4 hours' + (g.n % 5) * interval '1 day' END,
  CASE
    WHEN g.bucket BETWEEN 92 AND 97 THEN g.created_at + interval '10 minutes'
    WHEN g.has_replied THEN g.created_at + interval '1 day'
  END,
  CASE
    WHEN g.response = 'attending' AND g.n % 3 = 0 AND g.n % 6 <> 0 THEN jsonb_build_object(
      'title', (ARRAY['Calm Down', 'Essence', 'Love Nwantiti', 'Last Last', 'Water', 'Soweto'])[g.n % 6 + 1],
      'artist', (ARRAY['Rema', 'Wizkid', 'CKay', 'Burna Boy', 'Tyla', 'Victony'])[g.n % 6 + 1],
      'rawText', (ARRAY['Calm Down', 'Essence', 'Love Nwantiti', 'Last Last', 'Water', 'Soweto'])[g.n % 6 + 1])
    WHEN g.response = 'attending' AND g.n % 6 = 0 THEN jsonb_build_object('rawText', 'Anything by Asa')
  END,
  CASE
    WHEN g.response = 'declined' AND g.n % 2 = 0 THEN 'Sorry we cannot make it, but we are with you in spirit.'
    WHEN g.response = 'attending' AND g.n % 5 = 0 THEN
      (ARRAY['So happy for you both!', 'We will be there with bells on.', 'Congratulations! Sending love from London.'])[g.n % 3 + 1]
  END,
  g.bucket BETWEEN 92 AND 94,
  CASE
    WHEN g.bucket BETWEEN 92 AND 94 THEN 'de000000-0000-4000-8000-000000000006'::uuid
    WHEN g.bucket BETWEEN 95 AND 97 THEN 'de000000-0000-4000-8000-000000000005'::uuid
  END,
  now()
FROM demo_guest g
WHERE g.bucket <> 98;

-- Who is coming: everyone in the party, or only the main guest for every third.
INSERT INTO attendees (party_invitation_id, member_id)
SELECT pg_temp.demo_uuid('demo-record-' || g.n), pg_temp.demo_uuid('demo-member-' || m.n || '-' || m.pos)
FROM demo_guest g
JOIN demo_member m ON m.n = g.n
WHERE g.response = 'attending' AND (g.n % 3 <> 0 OR m.pos = 0);

-- The history each party shows. Every later open is one "last opened" row.
INSERT INTO activities (id, party_id, invitation_id, kind, meta, actor_member_id, at)
SELECT pg_temp.demo_uuid('demo-activity-added-' || g.n), pg_temp.demo_uuid('demo-party-' || g.n), NULL::uuid, 'added', '{}'::jsonb,
       CASE WHEN g.bucket BETWEEN 92 AND 97 THEN NULL ELSE 'de000000-0000-4000-8000-000000000002'::uuid END,
       g.created_at
FROM demo_guest g
WHERE g.bucket NOT BETWEEN 92 AND 97
UNION ALL
SELECT pg_temp.demo_uuid('demo-activity-sent-' || g.n), pg_temp.demo_uuid('demo-party-' || g.n),
       'de000000-0000-4000-8000-000000000003', 'marked_sent', '{}'::jsonb,
       'de000000-0000-4000-8000-000000000002', g.created_at + interval '1 hour'
FROM demo_guest g
WHERE g.was_sent
UNION ALL
SELECT pg_temp.demo_uuid('demo-activity-opened-' || g.n), pg_temp.demo_uuid('demo-party-' || g.n),
       'de000000-0000-4000-8000-000000000003', 'opened', '{}'::jsonb, NULL::uuid, g.created_at + interval '4 hours'
FROM demo_guest g
WHERE g.was_opened
UNION ALL
SELECT pg_temp.demo_uuid('demo-activity-last-opened-' || g.n), pg_temp.demo_uuid('demo-party-' || g.n),
       'de000000-0000-4000-8000-000000000003', 'last_opened', '{}'::jsonb, NULL::uuid,
       g.created_at + interval '4 hours' + (g.n % 5) * interval '1 day'
FROM demo_guest g
WHERE g.was_opened AND g.n % 2 = 0
UNION ALL
SELECT pg_temp.demo_uuid('demo-activity-replied-' || g.n), pg_temp.demo_uuid('demo-party-' || g.n),
       'de000000-0000-4000-8000-000000000003', 'replied',
       jsonb_build_object('response', g.response,
         'attending', CASE WHEN g.response = 'attending' THEN (g.n % 3 <> 0)::int * (g.member_count - 1) + 1 ELSE 0 END,
         'changed', false),
       NULL::uuid,
       CASE WHEN g.bucket BETWEEN 92 AND 97 THEN g.created_at + interval '10 minutes' ELSE g.created_at + interval '1 day' END
FROM demo_guest g
WHERE g.has_replied;

-- The white wedding: every even-numbered host-added party (not the open-link
-- replies, not the one not invited). Status by n % 5: not sent, awaiting,
-- opened, attending (everyone), declined.
INSERT INTO party_invitations (id, party_id, invitation_id, token, response, sent_at, first_opened_at,
                               last_opened_at, replied_at, pending_approval, updated_at)
SELECT
  pg_temp.demo_uuid('demo-record-white-' || g.n),
  pg_temp.demo_uuid('demo-party-' || g.n),
  'de000000-0000-4000-8000-000000000007',
  translate(encode(decode(md5('demo-token-c-' || g.n) || substr(md5('demo-token-d-' || g.n), 1, 4), 'hex'), 'base64'), '+/', '-_'),
  (CASE g.n % 5 WHEN 3 THEN 'attending' WHEN 4 THEN 'declined' ELSE 'none' END)::rsvp_response,
  CASE WHEN g.n % 5 <> 0 THEN g.created_at + interval '2 hours' END,
  CASE WHEN g.n % 5 >= 2 THEN g.created_at + interval '5 hours' END,
  CASE WHEN g.n % 5 >= 2 THEN g.created_at + interval '5 hours' END,
  CASE WHEN g.n % 5 >= 3 THEN g.created_at + interval '2 days' END,
  false, now()
FROM demo_guest g
WHERE g.n % 2 = 0 AND g.bucket NOT BETWEEN 92 AND 98;

INSERT INTO attendees (party_invitation_id, member_id)
SELECT pg_temp.demo_uuid('demo-record-white-' || g.n), pg_temp.demo_uuid('demo-member-' || m.n || '-' || m.pos)
FROM demo_guest g
JOIN demo_member m ON m.n = g.n
WHERE g.n % 2 = 0 AND g.bucket NOT BETWEEN 92 AND 98 AND g.n % 5 = 3;

INSERT INTO activities (id, party_id, invitation_id, kind, meta, actor_member_id, at)
SELECT pg_temp.demo_uuid('demo-activity-white-sent-' || g.n), pg_temp.demo_uuid('demo-party-' || g.n),
       'de000000-0000-4000-8000-000000000007'::uuid, 'marked_sent', '{}'::jsonb,
       'de000000-0000-4000-8000-000000000002', g.created_at + interval '2 hours'
FROM demo_guest g
WHERE g.n % 2 = 0 AND g.bucket NOT BETWEEN 92 AND 98 AND g.n % 5 <> 0
UNION ALL
SELECT pg_temp.demo_uuid('demo-activity-white-opened-' || g.n), pg_temp.demo_uuid('demo-party-' || g.n),
       'de000000-0000-4000-8000-000000000007', 'opened', '{}'::jsonb, NULL::uuid,
       g.created_at + interval '5 hours'
FROM demo_guest g
WHERE g.n % 2 = 0 AND g.bucket NOT BETWEEN 92 AND 98 AND g.n % 5 >= 2
UNION ALL
SELECT pg_temp.demo_uuid('demo-activity-white-replied-' || g.n), pg_temp.demo_uuid('demo-party-' || g.n),
       'de000000-0000-4000-8000-000000000007', 'replied',
       jsonb_build_object('response', CASE WHEN g.n % 5 = 3 THEN 'attending' ELSE 'declined' END,
         'attending', CASE WHEN g.n % 5 = 3 THEN g.member_count ELSE 0 END, 'changed', false),
       NULL::uuid, g.created_at + interval '2 days'
FROM demo_guest g
WHERE g.n % 2 = 0 AND g.bucket NOT BETWEEN 92 AND 98 AND g.n % 5 >= 3;

DROP TABLE demo_member;
DROP TABLE demo_guest;

-- ---------------------------------------------------------------------------
-- A wedding where the demo user is a contributor ("Mum's list"), to try the
-- helper side of the app: the couple's other wedding, owned by Demo Couple
-- (+2348000000002). The demo user may add up to 40 parties, to the traditional
-- event only, with at most 2 plus-ones each, and the couple approves them first.
--
--   Helper's guests (101-134): 5 waiting for approval, then approved ones: not
--   sent, awaiting, opened, attending (every third only partly), declined; one
--   removed (to restore). Some are also on the white wedding, which the helper
--   can't add to (hidden from them and kept when they edit). One shares a phone
--   with a guest of the couple (flagged for the couple, never shown to the helper).
--   The couple's own 12 guests, which the helper must never see.
-- ---------------------------------------------------------------------------

CREATE FUNCTION pg_temp.demo_token(seed text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT translate(encode(decode(md5('a' || seed) || substr(md5('b' || seed), 1, 4), 'hex'), 'base64'), '+/', '-_')
$$;

INSERT INTO users (id, name, phone, updated_at)
VALUES ('de000000-0000-4000-8000-0000000000b1', 'Demo Couple', '+2348000000002', now())
ON CONFLICT (id) DO NOTHING;

UPDATE users SET email = 'demo-couple@example.com' WHERE id = 'de000000-0000-4000-8000-0000000000b1';
INSERT INTO auth_identities (id, user_id, provider, subject)
VALUES ('de000000-0000-4000-8000-0000000000b3', 'de000000-0000-4000-8000-0000000000b1', 'email', 'demo-couple@example.com')
ON CONFLICT DO NOTHING;

INSERT INTO weddings (id, slug, name_a, name_b, timezone, created_by_id, updated_at)
VALUES ('de000000-0000-4000-8000-000000000101', 'demo-kemi-sola', 'Kemi', 'Sola',
        'Africa/Lagos', 'de000000-0000-4000-8000-0000000000b1', now());

INSERT INTO wedding_members (id, wedding_id, user_id, role, display_name, phone, joined_at)
VALUES ('de000000-0000-4000-8000-000000000102', 'de000000-0000-4000-8000-000000000101',
        'de000000-0000-4000-8000-0000000000b1', 'owner', 'Demo Couple', '+2348000000002', now());

INSERT INTO wedding_members (id, wedding_id, user_id, role, display_name, phone, invited_by_id,
                             quota, allowed_invitation_ids, plus_one_cap, requires_approval, joined_at)
VALUES ('de000000-0000-4000-8000-000000000103', 'de000000-0000-4000-8000-000000000101',
        'de000000-0000-4000-8000-0000000000a1', 'contributor', 'Demo Owner', '+2348000000001',
        'de000000-0000-4000-8000-000000000102',
        40, ARRAY['de000000-0000-4000-8000-000000000104']::uuid[], 2, true, now());

-- Two events, with the first demo invitation's content and their own venues.
INSERT INTO invitations (id, wedding_id, slug, kind, date, timezone, position, state, emblem, music_track_id, draft, published_at, updated_at)
SELECT v.id, 'de000000-0000-4000-8000-000000000101', v.slug, v.kind, v.date::date, 'Africa/Lagos', v.position, 'live',
       v.emblem, src.music_track_id,
       jsonb_set(jsonb_set(src.draft, '{where,venue}', to_jsonb(v.venue)), '{where,startTime}', to_jsonb(v.starts)),
       now(), now()
FROM (VALUES
  ('de000000-0000-4000-8000-000000000104'::uuid, 'trad', 'traditional', '2027-08-21', 0, 'rings', 'Eko Hotel Garden', '14:00'),
  ('de000000-0000-4000-8000-000000000105'::uuid, 'white', 'white', '2027-08-22', 1, 'chapel', 'Holy Trinity Church, Surulere', '11:00')
) AS v(id, slug, kind, date, position, emblem, venue, starts)
CROSS JOIN (SELECT music_track_id, draft FROM invitations WHERE id = 'de000000-0000-4000-8000-000000000003') src;

INSERT INTO invitation_versions (id, invitation_id, content, hash, published_by_id)
SELECT CASE i.slug WHEN 'trad' THEN 'de000000-0000-4000-8000-000000000106'::uuid ELSE 'de000000-0000-4000-8000-000000000107'::uuid END,
       i.id,
       jsonb_build_object(
         'nameStyle', i.name_style, 'emblem', i.emblem, 'theme', i.theme, 'palette', i.palette,
         'music', (SELECT jsonb_build_object('id', t.id, 'title', t.title, 'version', t.version,
                     'durationSec', t.duration_sec, 'opusUrl', t.opus_url, 'aacUrl', t.aac_url)
                   FROM music_tracks t WHERE t.id = i.music_track_id),
         'event', jsonb_build_object('kind', i.kind, 'name', i.name, 'date', i.date::text,
                    'noDateYet', false, 'timezone', i.timezone),
         'content', i.draft),
       'demo', w.created_by_id
FROM invitations i JOIN weddings w ON w.id = i.wedding_id
WHERE i.wedding_id = 'de000000-0000-4000-8000-000000000101';

UPDATE invitations
SET published_version_id = CASE slug WHEN 'trad' THEN 'de000000-0000-4000-8000-000000000106'::uuid ELSE 'de000000-0000-4000-8000-000000000107'::uuid END,
    published_hash = 'demo'
WHERE wedding_id = 'de000000-0000-4000-8000-000000000101';

INSERT INTO open_links (id, invitation_id, default_for, label, code)
VALUES ('de000000-0000-4000-8000-000000000108', 'de000000-0000-4000-8000-000000000104',
        'de000000-0000-4000-8000-000000000104', 'Invitation link', 'demo-kemi-sola-trad-link'),
       ('de000000-0000-4000-8000-000000000109', 'de000000-0000-4000-8000-000000000105',
        'de000000-0000-4000-8000-000000000105', 'Invitation link', 'demo-kemi-sola-white-link');

-- The guests: 1-12 are the couple's, 101-134 the helper's.
CREATE TEMP TABLE demo_c AS
WITH names AS (
  SELECT
    ARRAY['Ọlá','Adébáyọ','Ngozi','Chinedu','Funmilayo','Tunde','Amaka','Emeka','Yetunde','Kemi',
          'Segun','Ifeoma','Bola','Chioma','Femi','Aisha','Ibrahim','Zainab','Kunle','Nneka'] AS firsts,
    ARRAY['Adeyemi','Okafor','Bakare','Eze','Balogun','Adéwálé','Nwosu','Ogunleye','Mohammed','Okonkwo',
          'Abiola','Ojo','Danjuma','Chukwu','Fashola','Ibe','Lawal','Onyeama','Akin','Ṣóbọ̀wálé'] AS lasts
), base AS (
  SELECT n, (n > 100) AS helper, n - 100 AS k,
         firsts[(n * 7) % 20 + 1] AS first_name, lasts[(n * 11) % 20 + 1] AS last_name
  FROM generate_series(1, 12) AS n, names
  UNION ALL
  SELECT n, true, n - 100, firsts[(n * 7) % 20 + 1], lasts[(n * 11) % 20 + 1]
  FROM generate_series(101, 134) AS n, names
), staged AS (
  SELECT *,
    CASE
      WHEN NOT helper THEN (ARRAY['unsent', 'awaiting', 'attending', 'declined'])[n % 4 + 1]
      WHEN k <= 5 THEN 'pending'
      WHEN k <= 9 THEN 'unsent'
      WHEN k <= 14 THEN 'awaiting'
      WHEN k <= 18 THEN 'opened'
      WHEN k <= 26 THEN 'attending'
      WHEN k <= 30 THEN 'declined'
      WHEN k <= 33 THEN 'attending'
      ELSE 'removed'
    END AS stage
  FROM base
)
SELECT
  n, helper, stage, first_name, last_name,
  1 + (n % 4 = 0)::int + (n % 7 = 0)::int AS member_count,
  CASE WHEN n % 4 = 0 THEN 'The ' || last_name || ' family' ELSE first_name || ' ' || last_name END AS party_name,
  -- Helper guest 110 has the same number as the couple's guest 3.
  CASE
    WHEN n = 110 THEN '+2348052000003'
    WHEN helper THEN '+2348051' || lpad(n::text, 6, '0')
    ELSE '+2348052' || lpad(n::text, 6, '0')
  END AS phone,
  now() - interval '20 days' + n * interval '30 minutes' AS created_at,
  stage IN ('awaiting', 'opened', 'attending', 'declined') AS was_sent,
  stage IN ('opened', 'attending', 'declined') AS was_opened,
  stage IN ('attending', 'declined') AS has_replied,
  CASE WHEN stage IN ('attending', 'declined') THEN stage ELSE 'none' END AS response,
  -- The helper can't add to the white wedding; the couple put some of them there anyway.
  (NOT helper OR (k % 4 = 0 AND stage NOT IN ('pending', 'removed'))) AS on_white
FROM staged;

CREATE TEMP TABLE demo_cm AS
SELECT g.n, p.pos,
  CASE WHEN p.pos = 0 THEN g.first_name ELSE
    (ARRAY['Ọlá','Adébáyọ','Ngozi','Chinedu','Funmilayo','Tunde','Amaka','Emeka','Yetunde','Kemi'])[(g.n * 3 + p.pos * 5) % 10 + 1]
  END || ' ' || g.last_name AS name,
  (CASE WHEN p.pos >= 2 THEN 'child' ELSE 'adult' END)::member_type AS type,
  CASE WHEN p.pos = 0 AND g.n % 5 = 0 THEN ARRAY['vegetarian']::text[] ELSE '{}'::text[] END AS diet
FROM demo_c g, LATERAL generate_series(0, g.member_count - 1) AS p(pos);

INSERT INTO parties (id, wedding_id, name, phone, side, allowance, source, added_by_member_id, approval,
                     possible_duplicate_of_id, search_text, created_at, updated_at, deleted_at)
SELECT
  pg_temp.demo_uuid('democ-party-' || g.n),
  'de000000-0000-4000-8000-000000000101',
  g.party_name, g.phone,
  (ARRAY['bride', 'groom', 'both'])[g.n % 3 + 1]::party_side,
  -- The helper's plus-ones stay within their cap of 2.
  CASE WHEN g.helper THEN least(2, g.member_count - 1) ELSE g.member_count END,
  (CASE WHEN g.helper THEN 'contributor' ELSE 'host' END)::party_source,
  CASE WHEN g.helper THEN 'de000000-0000-4000-8000-000000000103'::uuid ELSE 'de000000-0000-4000-8000-000000000102'::uuid END,
  (CASE WHEN NOT g.helper THEN 'none' WHEN g.stage = 'pending' THEN 'pending' ELSE 'approved' END)::party_approval,
  CASE WHEN g.n = 110 THEN pg_temp.demo_uuid('democ-party-3') END,
  translate(lower(concat_ws(' ', g.party_name,
    (SELECT string_agg(m.name, ' ' ORDER BY m.pos) FROM demo_cm m WHERE m.n = g.n),
    regexp_replace(g.phone, '\D', '', 'g'))),
    'ọáàéèíìóòúùṣ', 'oaaeeiioouus'),
  g.created_at, now(),
  CASE WHEN g.stage = 'removed' THEN now() - interval '1 day' END
FROM demo_c g;

INSERT INTO members (id, party_id, position, name, type, diet, updated_at)
SELECT pg_temp.demo_uuid('democ-member-' || m.n || '-' || m.pos), pg_temp.demo_uuid('democ-party-' || m.n),
       m.pos, m.name, m.type, m.diet, now()
FROM demo_cm m;

-- Records: everyone on the traditional event; the couple's guests and some of
-- the helper's also on the white wedding (position 1 below).
INSERT INTO party_invitations (id, party_id, invitation_id, token, response, sent_at, first_opened_at,
                               last_opened_at, replied_at, message, pending_approval, updated_at)
SELECT
  pg_temp.demo_uuid('democ-record-' || e.slug || '-' || g.n),
  pg_temp.demo_uuid('democ-party-' || g.n),
  e.id,
  pg_temp.demo_token('democ-' || e.slug || '-' || g.n),
  g.response::rsvp_response,
  CASE WHEN g.was_sent THEN g.created_at + interval '1 hour' END,
  CASE WHEN g.was_opened THEN g.created_at + interval '3 hours' END,
  CASE WHEN g.was_opened THEN g.created_at + interval '3 hours' END,
  CASE WHEN g.has_replied THEN g.created_at + interval '1 day' END,
  CASE WHEN g.response = 'attending' AND g.n % 3 = 0 THEN 'We will be there!'
       WHEN g.response = 'declined' THEN 'So sorry, we cannot make it.' END,
  false, now()
FROM demo_c g
JOIN (VALUES ('trad', 'de000000-0000-4000-8000-000000000104'::uuid),
             ('white', 'de000000-0000-4000-8000-000000000105'::uuid)) AS e(slug, id)
  ON e.slug = 'trad' OR g.on_white
WHERE g.stage <> 'removed' OR e.slug = 'trad';

-- Who is coming, on the traditional event: everyone, or only the main guest for every third.
INSERT INTO attendees (party_invitation_id, member_id)
SELECT pg_temp.demo_uuid('democ-record-trad-' || g.n), pg_temp.demo_uuid('democ-member-' || m.n || '-' || m.pos)
FROM demo_c g JOIN demo_cm m ON m.n = g.n
WHERE g.response = 'attending' AND (g.n % 3 <> 0 OR m.pos = 0);

INSERT INTO activities (id, party_id, invitation_id, kind, meta, actor_member_id, at)
SELECT pg_temp.demo_uuid('democ-activity-added-' || g.n), pg_temp.demo_uuid('democ-party-' || g.n), NULL::uuid,
       'added', '{}'::jsonb,
       CASE WHEN g.helper THEN 'de000000-0000-4000-8000-000000000103'::uuid ELSE 'de000000-0000-4000-8000-000000000102'::uuid END,
       g.created_at
FROM demo_c g
UNION ALL
SELECT pg_temp.demo_uuid('democ-activity-approved-' || g.n), pg_temp.demo_uuid('democ-party-' || g.n), NULL::uuid,
       'approved', '{}'::jsonb, 'de000000-0000-4000-8000-000000000102'::uuid, g.created_at + interval '20 minutes'
FROM demo_c g
WHERE g.helper AND g.stage NOT IN ('pending', 'removed')
UNION ALL
SELECT pg_temp.demo_uuid('democ-activity-sent-' || g.n), pg_temp.demo_uuid('democ-party-' || g.n),
       'de000000-0000-4000-8000-000000000104'::uuid, 'marked_sent', '{}'::jsonb,
       CASE WHEN g.helper THEN 'de000000-0000-4000-8000-000000000103'::uuid ELSE 'de000000-0000-4000-8000-000000000102'::uuid END,
       g.created_at + interval '1 hour'
FROM demo_c g
WHERE g.was_sent
UNION ALL
SELECT pg_temp.demo_uuid('democ-activity-opened-' || g.n), pg_temp.demo_uuid('democ-party-' || g.n),
       'de000000-0000-4000-8000-000000000104'::uuid, 'opened', '{}'::jsonb, NULL::uuid, g.created_at + interval '3 hours'
FROM demo_c g
WHERE g.was_opened
UNION ALL
SELECT pg_temp.demo_uuid('democ-activity-replied-' || g.n), pg_temp.demo_uuid('democ-party-' || g.n),
       'de000000-0000-4000-8000-000000000104'::uuid, 'replied',
       jsonb_build_object('response', g.response,
         'attending', CASE WHEN g.response = 'attending' THEN (g.n % 3 <> 0)::int * (g.member_count - 1) + 1 ELSE 0 END,
         'changed', false),
       NULL::uuid, g.created_at + interval '1 day'
FROM demo_c g
WHERE g.has_replied
UNION ALL
SELECT pg_temp.demo_uuid('democ-activity-removed-' || g.n), pg_temp.demo_uuid('democ-party-' || g.n), NULL::uuid,
       'removed', '{}'::jsonb, 'de000000-0000-4000-8000-000000000103'::uuid, now() - interval '1 day'
FROM demo_c g
WHERE g.stage = 'removed';

DROP TABLE demo_cm;
DROP TABLE demo_c;
