-- Development only: the prototype's five tracks, with placeholder file URLs.
-- Production tracks are licensed files on the CDN, added separately.
-- Safe to run more than once.
INSERT INTO music_tracks (id, title, version, duration_sec, sample_url, opus_url, aac_url, license, position)
VALUES
  ('5d0c3a52-6a3e-4b8e-9a51-0c1f1a6b2e01', 'Ivory Morning', 'Solo piano', 161,
   'https://media.example.com/music/ivory-morning-sample.m4a',
   'https://media.example.com/music/ivory-morning.opus',
   'https://media.example.com/music/ivory-morning.m4a', 'Placeholder, development only', 1),
  ('5d0c3a52-6a3e-4b8e-9a51-0c1f1a6b2e02', 'Ọ̀nà Strings', 'Strings', 185,
   'https://media.example.com/music/ona-strings-sample.m4a',
   'https://media.example.com/music/ona-strings.opus',
   'https://media.example.com/music/ona-strings.m4a', 'Placeholder, development only', 2),
  ('5d0c3a52-6a3e-4b8e-9a51-0c1f1a6b2e03', 'Sunday Highlife', 'Highlife guitar', 178,
   'https://media.example.com/music/sunday-highlife-sample.m4a',
   'https://media.example.com/music/sunday-highlife.opus',
   'https://media.example.com/music/sunday-highlife.m4a', 'Placeholder, development only', 3),
  ('5d0c3a52-6a3e-4b8e-9a51-0c1f1a6b2e04', 'Kora Dawn', 'Kora', 202,
   'https://media.example.com/music/kora-dawn-sample.m4a',
   'https://media.example.com/music/kora-dawn.opus',
   'https://media.example.com/music/kora-dawn.m4a', 'Placeholder, development only', 4),
  ('5d0c3a52-6a3e-4b8e-9a51-0c1f1a6b2e05', 'Processional Drums', 'Talking drum and horns', 135,
   'https://media.example.com/music/processional-drums-sample.m4a',
   'https://media.example.com/music/processional-drums.opus',
   'https://media.example.com/music/processional-drums.m4a', 'Placeholder, development only', 5)
ON CONFLICT (id) DO NOTHING;
