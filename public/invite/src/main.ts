/**
 * The guest invitation's behaviour, ported from the locked prototype
 * (docs/reference/ona-guest-invite.html): the opening, music, section reveal,
 * seam, countdown, copy buttons and the RSVP flow. The page is already rendered
 * by the server; this only adds behaviour. Talks to our API only.
 */
import './invite.css';

type Mode = 'personal' | 'open' | 'edit' | 'preview';
type Diet =
  | 'vegetarian'
  | 'vegan'
  | 'halal'
  | 'kosher'
  | 'gluten_free'
  | 'dairy_free'
  | 'nut_allergy'
  | 'shellfish_allergy'
  | 'other';

interface Member {
  name: string;
  type: 'adult' | 'child';
  diet: Diet[];
  dietNote: string | null;
}

interface Song {
  rawText: string;
  title?: string;
  artist?: string;
  provider?: string;
  providerId?: string;
  artworkUrl?: string | null;
}

interface Reply {
  response: 'none' | 'attending' | 'declined';
  members: Member[];
  song: Song | null;
  message: string | null;
  contact?: { phone: string | null; email: string | null };
  editLinkSentTo?: ('phone' | 'email')[];
  editLink?: string;
}

interface PageData {
  mode: Mode;
  api: string;
  invitationId: string;
  locked: boolean;
  token?: string;
  openLinkCode?: string;
  couple: string;
  allowance: number;
  guestName: string | null;
  members: Member[];
  reply: Reply | null;
  ask: { dietary: boolean; song: boolean; note: boolean };
  closed: boolean;
  event: {
    startsAt: number | null;
    hasTime: boolean;
    timezone: string;
    dayMonth: string | null;
    fullDate: string | null;
  };
  music: {
    title: string;
    version: string | null;
    opusUrl: string;
    aacUrl: string;
  } | null;
  thanks: string | null;
}

interface SongMatch {
  title: string;
  artist: string;
  artworkUrl: string | null;
  provider: string;
  providerId: string;
}

const $ = <T extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document,
) => root.querySelector<T>(selector);
const must = <T extends Element = HTMLElement>(selector: string) =>
  $<T>(selector) as T;

const data = JSON.parse(must('#ona-data').textContent ?? '{}') as PageData;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;
const editToken =
  data.mode === 'edit' ? location.pathname.split('/').pop() : undefined;

const esc = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ] as string,
  );

async function api<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; body: T }> {
  const response = await fetch(data.api + path, {
    ...init,
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
  });
  const text = await response.text();
  return {
    ok: response.ok,
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as T,
  };
}

type ApiError = { message?: string; field?: string; code?: string };

if (data.locked) setUpUnlock();
else setUpInvite();

/* ---------------- "Code to open" ---------------- */
function setUpUnlock() {
  const form = must<HTMLFormElement>('#unlock-form');
  const input = must<HTMLInputElement>('#f-code');
  const error = must('#err-code');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const code = input.value.trim();
    if (!code) {
      error.textContent = 'Type the code from your invitation.';
      error.hidden = false;
      input.focus();
      return;
    }
    try {
      const result = await api<ApiError>('/v1/public/unlock', {
        method: 'POST',
        body: JSON.stringify({ invitationId: data.invitationId, code }),
      });
      if (result.ok) {
        location.reload();
        return;
      }
      error.textContent =
        result.body.message ?? 'Check the code and try again.';
    } catch {
      error.textContent =
        "We couldn't check the code. Check your connection and try again.";
    }
    error.hidden = false;
    input.focus();
  });
}

function setUpInvite() {
  /* ---------------- Opened beacon ----------------
     Only from here, once the page has rendered in a browser and the guest has
     opened it. Never for previews. */
  let beaconSent = false;
  function sendOpened() {
    if (beaconSent || data.mode === 'preview' || data.mode === 'edit') return;
    beaconSent = true;
    let deviceId = '';
    try {
      deviceId = localStorage.getItem('ona-device') ?? '';
      if (!deviceId) {
        deviceId = crypto.randomUUID();
        localStorage.setItem('ona-device', deviceId);
      }
    } catch {
      deviceId = crypto.randomUUID();
    }
    const body = JSON.stringify({
      ...(data.token
        ? { token: data.token }
        : { openLinkCode: data.openLinkCode }),
      deviceId,
    });
    void fetch(`${data.api}/v1/public/opened`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => undefined);
  }

  /* ---------------- Music: fetched only on the opening tap ---------------- */
  const musicBtn = $('#music-btn');
  const caption = $('#caption');
  const nowPlaying = data.music
    ? `♪ Now playing: “${data.music.title}”${data.music.version ? `, ${data.music.version}` : ''}`
    : '';
  let audio: HTMLAudioElement | null = null;
  let playing = false;
  let fadeFrame = 0;

  function fade(to: number, seconds: number) {
    if (!audio) return;
    cancelAnimationFrame(fadeFrame);
    const from = audio.volume;
    const start = performance.now();
    const step = (now: number) => {
      if (!audio) return;
      const t = Math.min(1, (now - start) / (seconds * 1000));
      audio.volume = from + (to - from) * t;
      if (t < 1) fadeFrame = requestAnimationFrame(step);
      else if (to === 0) audio.pause();
    };
    fadeFrame = requestAnimationFrame(step);
  }
  function play(): boolean {
    if (!data.music) return false;
    if (!audio) {
      audio = new Audio();
      audio.loop = true;
      audio.preload = 'none';
      audio.src = audio.canPlayType('audio/ogg; codecs="opus"')
        ? data.music.opusUrl
        : data.music.aacUrl;
      audio.volume = 0;
    }
    void audio.play().catch(() => setMusicUI(false));
    fade(1, reduce ? 0.3 : 2);
    playing = true;
    return true;
  }
  function pause() {
    fade(0, 0.35);
    playing = false;
  }
  function setMusicUI(on: boolean) {
    musicBtn?.setAttribute('aria-pressed', String(on));
    musicBtn?.setAttribute('aria-label', on ? 'Mute music' : 'Play music');
  }
  let captionTimer = 0;
  function say(text: string) {
    if (!caption) return;
    caption.textContent = text;
    caption.classList.add('show');
    clearTimeout(captionTimer);
    captionTimer = window.setTimeout(
      () => caption.classList.remove('show'),
      3800,
    );
  }
  musicBtn?.addEventListener('click', () => {
    if (playing) {
      pause();
      setMusicUI(false);
      say('Music off');
    } else if (play()) {
      setMusicUI(true);
      say(nowPlaying);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!audio) return;
    if (document.hidden) audio.pause();
    else if (playing) void audio.play().catch(() => undefined);
  });

  /* ---------------- Opening ---------------- */
  const cover = must('#cover');
  root.classList.add('locked');
  function openInvite(withMusic: boolean) {
    if (cover.classList.contains('opening')) return;
    sendOpened();
    if (withMusic && !playing && play()) setMusicUI(true);
    cover.classList.add('opening');
    setTimeout(
      () => {
        cover.hidden = true;
        root.classList.remove('locked');
        const music = $('#music');
        if (music) music.hidden = false;
        if (playing) say(nowPlaying);
        $('#hero-title')?.focus({ preventScroll: true });
      },
      reduce ? 260 : 1300,
    );
  }
  must('#open-btn').addEventListener('click', () => openInvite(true));
  $('#open-quiet')?.addEventListener('click', () => openInvite(false));
  cover.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') openInvite(false);
  });
  must('#open-btn').focus({ preventScroll: true });

  /* ---------------- Section reveal ---------------- */
  document.querySelectorAll('.strip').forEach((section) => {
    const body = document.createElement('div');
    body.className = 'strip-body';
    [...section.children]
      .filter((child) => !child.matches('.node, .deco, .strip-head'))
      .forEach((child) => body.appendChild(child));
    section.appendChild(body);
  });
  if (!reduce && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.remove('rv');
            observer.unobserve(entry.target);
          }
        }),
      { rootMargin: '0px 0px -12% 0px' },
    );
    document.querySelectorAll('.strip, .journey > .divider').forEach((el) => {
      if (el.getBoundingClientRect().top > innerHeight) {
        el.classList.add('rv');
        observer.observe(el);
      }
    });
  }

  /* ---------------- Seam fill (transform only) ---------------- */
  const fill = must('#seam-fill');
  const journey = must('#journey');
  let ticking = false;
  function seam() {
    const rect = journey.getBoundingClientRect();
    fill.style.transform = `scaleY(${Math.min(1, Math.max(0, (innerHeight * 0.6 - rect.top) / rect.height))})`;
    ticking = false;
  }
  addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(seam);
      }
    },
    { passive: true },
  );
  addEventListener('resize', seam);
  seam();

  /* ---------------- Countdown and the guest's own time ---------------- */
  const target = data.event.startsAt;
  if (target && $('#countdown')) {
    const pad = (n: number) => String(n).padStart(2, '0');
    const tick = () => {
      let s = Math.max(0, Math.floor((target - Date.now()) / 1000));
      const days = Math.floor(s / 86400);
      s %= 86400;
      must('#cd-d').textContent = String(days);
      must('#cd-h').textContent = pad(Math.floor(s / 3600));
      must('#cd-m').textContent = pad(Math.floor((s % 3600) / 60));
      must('#cd-s').textContent = pad(s % 60);
    };
    tick();
    setInterval(tick, 1000);
  }
  if (target && data.event.hasTime) {
    try {
      const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const format = (options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(undefined, options).format(new Date(target));
      const there = format({
        timeZone: data.event.timezone,
        hour: 'numeric',
        minute: '2-digit',
      });
      const note = $('#tz-note');
      if (
        note &&
        here &&
        here !== data.event.timezone &&
        format({ hour: 'numeric', minute: '2-digit' }) !== there
      ) {
        note.textContent = `That's ${format({ hour: 'numeric', minute: '2-digit', weekday: 'short' })} where you are (${here.replace(/_/g, ' ')})`;
        note.hidden = false;
      }
    } catch {
      /* The note is a nicety. */
    }
  }

  /* ---------------- Copy buttons ---------------- */
  document.addEventListener('click', async (event) => {
    const button = (event.target as Element).closest<HTMLElement>(
      '[data-copy]',
    );
    if (!button) return;
    const value = button.dataset.copy ?? '';
    let ok = true;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      ok = false;
    }
    button.textContent = ok ? 'Copied' : value;
    button.classList.toggle('ok', ok);
    setTimeout(() => {
      button.textContent = button.dataset.label ?? 'Copy';
      button.classList.remove('ok');
    }, 2200);
  });

  if (!data.closed) setUpRsvp();
}

/* ---------------- RSVP ---------------- */
function setUpRsvp() {
  const DIETS: [Diet, string][] = [
    ['vegetarian', 'Vegetarian'],
    ['vegan', 'Vegan'],
    ['halal', 'Halal'],
    ['kosher', 'Kosher'],
    ['gluten_free', 'Gluten-free'],
    ['dairy_free', 'Dairy-free'],
    ['nut_allergy', 'Nut allergy'],
    ['shellfish_allergy', 'Shellfish allergy'],
  ];
  const DIET_LABEL = new Map(DIETS);
  const couple = data.couple;
  const opensContact = data.mode === 'open' || data.mode === 'edit';
  const MAX_GUESTS = data.allowance;

  interface DietState {
    tags: Diet[];
    other: string;
    open: boolean;
    otherOpen: boolean;
  }
  interface Guest {
    name: string;
    type: 'adult' | 'child';
  }
  const S = {
    name: data.guestName ?? '',
    attending: null as 'yes' | 'no' | null,
    guests: [] as Guest[],
    diet: {} as Record<string, DietState>,
    song: '',
    songPick: null as SongMatch | null,
    email: '',
    phone: '',
  };

  /** Prefill from an earlier reply, or the people the couple named. */
  function load(reply: Reply | null) {
    const members = reply?.members.length ? reply.members : data.members;
    S.name = members[0]?.name ?? data.guestName ?? '';
    S.guests = members
      .slice(1, MAX_GUESTS + 1)
      .map((m) => ({ name: m.name, type: m.type }));
    S.diet = {};
    members.slice(0, MAX_GUESTS + 1).forEach((member, i) => {
      const other = member.diet.includes('other')
        ? (member.dietNote ?? '')
        : '';
      S.diet[i === 0 ? 'you' : `g${i - 1}`] = {
        tags: member.diet.filter((d) => d !== 'other'),
        other,
        open: false,
        otherOpen: Boolean(other),
      };
    });
    S.attending =
      reply?.response === 'attending'
        ? 'yes'
        : reply?.response === 'declined'
          ? 'no'
          : null;
    S.email = reply?.contact?.email ?? '';
    S.phone = reply?.contact?.phone ?? '';
    S.songPick = null;
    S.song = reply?.song?.rawText ?? '';
    const nameInput = must<HTMLInputElement>('#f-name');
    nameInput.value = S.name;
    const email = $<HTMLInputElement>('#f-email');
    const phone = $<HTMLInputElement>('#f-phone');
    if (email) email.value = S.email;
    if (phone) phone.value = S.phone;
    const song = $<HTMLInputElement>('#f-song');
    if (song) song.value = S.song;
    const note = $<HTMLTextAreaElement>('#f-msg');
    if (note && reply?.response === 'attending')
      note.value = reply.message ?? '';
    const decline = must<HTMLTextAreaElement>('#f-decline');
    if (reply?.response === 'declined') decline.value = reply.message ?? '';
    form
      .querySelectorAll('[data-attend]')
      .forEach((b) =>
        b.setAttribute(
          'aria-pressed',
          String((b as HTMLElement).dataset.attend === S.attending),
        ),
      );
    must('#decline-note').hidden = S.attending !== 'no';
    updateContact();
  }

  const form = must<HTMLFormElement>('#rsvp-form');
  const stepsAll = [...form.querySelectorAll<HTMLElement>('.step')];
  let flow = ['reply'];
  let idx = 0;
  let sending = false;
  const flowFor = () =>
    S.attending === 'yes'
      ? [
          'reply',
          ...(MAX_GUESTS > 0 ? ['guests'] : []),
          ...(data.ask.dietary ? ['diet'] : []),
          ...(data.ask.song || data.ask.note ? ['song'] : []),
        ]
      : ['reply'];
  const people = () => [
    { key: 'you', name: S.name || 'You' },
    ...S.guests.map((g, i) => ({
      key: `g${i}`,
      name: g.name || `Guest ${i + 1}`,
    })),
  ];

  function updateContact() {
    const contact = $('#contact');
    if (!contact) return;
    contact.hidden = !(opensContact && S.attending);
    must('#contact-hint').textContent =
      S.attending === 'no'
        ? 'Optional. Leave a way to reach you if you’d like to hear about any changes.'
        : 'Email or phone, one is enough. Only used for wedding updates.';
    must('#err-contact').hidden = true;
  }
  const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  const phoneOk = (v: string) => v.replace(/\D/g, '').length >= 7;

  function renderProgress() {
    const progress = must('#progress');
    progress.innerHTML = '';
    flow.forEach((_, i) => {
      const bar = document.createElement('i');
      bar.classList.toggle('done', i <= idx);
      progress.appendChild(bar);
    });
    must('#step-count').textContent =
      flow.length > 1 ? `Step ${idx + 1} of ${flow.length}` : 'One step';
  }

  function renderGuests() {
    const list = must('#guest-list');
    list.innerHTML = '';
    S.guests.forEach((guest, i) => {
      const el = document.createElement('div');
      el.className = 'person';
      el.innerHTML = `
        <div class="person-head"><span class="guest-no">Guest ${i + 1}</span>
          <div class="seg" role="group" aria-label="Guest ${i + 1} age">
            <button type="button" data-type="adult" aria-pressed="${guest.type === 'adult'}">Adult</button>
            <button type="button" data-type="child" aria-pressed="${guest.type === 'child'}">Child</button>
          </div></div>
        <div class="field"><label for="g-name-${i}">Guest's full name</label>
          <input class="input" id="g-name-${i}" autocomplete="off" maxlength="120" value="${esc(guest.name)}" placeholder="So we can write their place card"></div>
        <button type="button" class="link-btn" data-remove>Remove guest</button>`;
      el.querySelector('input')?.addEventListener('input', (e) => {
        guest.name = (e.target as HTMLInputElement).value;
      });
      el.querySelectorAll<HTMLElement>('[data-type]').forEach((b) =>
        b.addEventListener('click', () => {
          guest.type = b.dataset.type as Guest['type'];
          renderGuests();
          list
            .querySelectorAll('.person')
            [i]?.querySelector<HTMLElement>(`[data-type="${guest.type}"]`)
            ?.focus();
        }),
      );
      el.querySelector('[data-remove]')?.addEventListener('click', () => {
        S.guests.splice(i, 1);
        const next: Record<string, DietState> = { you: S.diet.you };
        S.guests.forEach((_, j) => {
          const from = j >= i ? j + 1 : j;
          if (S.diet[`g${from}`]) next[`g${j}`] = S.diet[`g${from}`];
        });
        S.diet = next;
        renderGuests();
        must('#add-guest').focus();
      });
      list.appendChild(el);
    });
    const left = MAX_GUESTS - S.guests.length;
    const add = must('#add-guest');
    add.hidden = left <= 0;
    add.textContent = S.guests.length
      ? `+ Add another guest (${left} left)`
      : '+ Add a guest';
    must('#you-label').textContent = S.name || 'You';
  }
  must('#add-guest').addEventListener('click', () => {
    S.guests.push({ name: '', type: 'adult' });
    renderGuests();
    $<HTMLInputElement>('#guest-list .person:last-child input')?.focus();
  });

  const dietText = (d: DietState) =>
    [...d.tags.map((t) => DIET_LABEL.get(t) ?? t), d.other].filter(Boolean);

  function renderDiet() {
    const list = must('#diet-list');
    list.innerHTML = '';
    people().forEach((person) => {
      const d = (S.diet[person.key] ??= {
        tags: [],
        other: '',
        open: false,
        otherOpen: false,
      });
      const all = dietText(d);
      const el = document.createElement('div');
      el.className = 'person';
      el.innerHTML = `
        <div class="diet-row"><div><b></b><span class="diet-val ${all.length ? 'has' : ''}"></span></div>
          <button type="button" class="btn ghost tiny" data-toggle aria-expanded="${d.open}" aria-controls="dc-${person.key}">${d.open ? 'Done' : all.length ? 'Edit' : 'Add'}</button></div>
        <div id="dc-${person.key}" class="stack" ${d.open ? '' : 'hidden'}>
          <div class="chips" role="group" aria-label="Dietary needs for ${esc(person.name)}">
            ${DIETS.map(([value, label]) => `<button type="button" class="chip" data-tag="${value}" aria-pressed="${d.tags.includes(value)}">${label}</button>`).join('')}
            <button type="button" class="chip" data-other aria-pressed="${d.otherOpen || Boolean(d.other)}">Other…</button>
          </div>
          <div class="field" ${d.otherOpen || d.other ? '' : 'hidden'}>
            <label for="o-${person.key}">Tell us more</label>
            <input class="input" id="o-${person.key}" maxlength="300" value="${esc(d.other)}" placeholder="e.g. no pork, allergic to sesame">
          </div>
        </div>`;
      (el.querySelector('b') as HTMLElement).textContent = person.name;
      (el.querySelector('.diet-val') as HTMLElement).textContent = all.length
        ? all.join(', ')
        : 'No dietary needs';
      el.querySelector('[data-toggle]')?.addEventListener('click', () => {
        d.open = !d.open;
        renderDiet();
        list
          .querySelector<HTMLElement>(`[aria-controls="dc-${person.key}"]`)
          ?.focus();
      });
      el.querySelectorAll<HTMLElement>('[data-tag]').forEach((b) =>
        b.addEventListener('click', () => {
          const tag = b.dataset.tag as Diet;
          d.tags = d.tags.includes(tag)
            ? d.tags.filter((x) => x !== tag)
            : [...d.tags, tag];
          renderDiet();
          list
            .querySelector<HTMLElement>(`#dc-${person.key} [data-tag="${tag}"]`)
            ?.focus();
        }),
      );
      el.querySelector('[data-other]')?.addEventListener('click', () => {
        d.otherOpen = !d.otherOpen;
        if (!d.otherOpen) d.other = '';
        renderDiet();
        if (d.otherOpen) $<HTMLInputElement>(`#o-${person.key}`)?.focus();
      });
      el.querySelector('input')?.addEventListener('input', (e) => {
        d.other = (e.target as HTMLInputElement).value;
        const value = el.querySelector('.diet-val') as HTMLElement;
        const now = dietText(d);
        value.textContent = now.length ? now.join(', ') : 'No dietary needs';
        value.classList.toggle('has', now.length > 0);
      });
      list.appendChild(el);
    });
  }

  /* ---------------- Song search: our API only ---------------- */
  const ART = [
    ['#B4532A', '#8E3F1F'],
    ['#1F1B16', '#6E4A5E'],
    ['#4F6B45', '#2F4A35'],
    ['#D9A441', '#B4532A'],
    ['#3A4A8C', '#1E2A5A'],
    ['#7A8B6F', '#3F5A37'],
    ['#6E4A5E', '#B5643C'],
  ];
  const norm = (s: string) =>
    s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const initials = (title: string) =>
    title
      .replace(/\(.*?\)/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] ?? '')
      .join('')
      .toUpperCase();
  function artHTML(
    song: { title: string; artworkUrl?: string | null },
    cls = '',
    id = '',
  ) {
    const [a, b] =
      ART[
        song.title.split('').reduce((h, c) => h + c.charCodeAt(0), 0) %
          ART.length
      ];
    const img = song.artworkUrl
      ? `<img src="${esc(song.artworkUrl)}" alt="" loading="lazy" decoding="async">`
      : '';
    return `<span class="art ${cls}"${id ? ` id="${id}"` : ''} style="--a:${a};--b:${b}" aria-hidden="true">${esc(initials(song.title))}${img}</span>`;
  }

  // Artwork that fails to load leaves the woven initials showing. (No inline
  // handlers: the page's Content-Security-Policy blocks them.)
  document.addEventListener(
    'error',
    (event) => {
      const target = event.target as Element;
      if (
        target instanceof HTMLImageElement &&
        target.parentElement?.classList.contains('art')
      ) {
        target.remove();
      }
    },
    true,
  );

  const songInput = $<HTMLInputElement>('#f-song');
  const songList = $('#song-list');
  const songStatus = $('#song-status');
  let songOpts: (
    { kind: 'track'; t: SongMatch } | { kind: 'typed'; raw: string }
  )[] = [];
  let songActive = -1;
  let songTimer = 0;
  let songController: AbortController | null = null;

  async function searchSongs(query: string): Promise<SongMatch[]> {
    songController?.abort();
    songController = new AbortController();
    try {
      const response = await fetch(
        `${data.api}/v1/songs/search?search=${encodeURIComponent(query)}`,
        {
          signal: songController.signal,
        },
      );
      if (!response.ok) return [];
      const body = (await response.json()) as { data?: SongMatch[] };
      return body.data ?? [];
    } catch {
      return [];
    }
  }
  function highlight(text: string, query: string) {
    const first = query.trim().split(/\s+/)[0] ?? '';
    const i = norm(text).indexOf(norm(first));
    if (!first || i < 0) return esc(text);
    return `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + first.length))}</mark>${esc(text.slice(i + first.length))}`;
  }
  function closeSongs() {
    if (!songList || !songInput) return;
    songList.hidden = true;
    songInput.setAttribute('aria-expanded', 'false');
    songInput.removeAttribute('aria-activedescendant');
    songActive = -1;
  }
  function setActive(i: number) {
    if (!songList || !songInput) return;
    songActive = i;
    const options = songList.querySelectorAll<HTMLElement>('[role=option]');
    options.forEach((o, j) => o.setAttribute('aria-selected', String(j === i)));
    if (i >= 0) {
      songInput.setAttribute('aria-activedescendant', options[i].id);
      options[i].scrollIntoView({ block: 'nearest' });
    } else songInput.removeAttribute('aria-activedescendant');
  }
  function renderSongs(query: string, hits: SongMatch[]) {
    if (!songList || !songInput || !songStatus) return;
    const raw = query.trim();
    songOpts = [
      ...hits.map((t) => ({ kind: 'track' as const, t })),
      { kind: 'typed' as const, raw },
    ];
    songList.innerHTML =
      (hits.length
        ? ''
        : `<li class="song-msg" role="presentation">No match in the catalogue. That's fine, we'll pass it on as you typed it.</li>`) +
      songOpts
        .map((o, i) =>
          o.kind === 'track'
            ? `<li class="song-opt" role="option" id="so-${i}" aria-selected="false" data-i="${i}">${artHTML(o.t)}<div><b>${highlight(o.t.title, query)}</b><span class="by">${esc(o.t.artist)}</span></div></li>`
            : `<li class="song-opt typed" role="option" id="so-${i}" aria-selected="false" data-i="${i}"><span class="art typed-art" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 3.5l3 3L7 16H4v-3z"/></svg></span><div><b>Use “${esc(o.raw)}”</b><span class="by">Send it as you typed it</span></div></li>`,
        )
        .join('');
    songList.hidden = false;
    songInput.setAttribute('aria-expanded', 'true');
    songStatus.textContent = hits.length
      ? `${hits.length} song${hits.length > 1 ? 's' : ''} found. Use the arrow keys to choose.`
      : 'No songs found. You can send it as typed.';
    setActive(-1);
  }
  function pickSong(option: (typeof songOpts)[number]) {
    if (!songStatus) return;
    if (option.kind === 'typed') {
      S.songPick = null;
      S.song = option.raw;
      closeSongs();
      songStatus.textContent = `“${option.raw}” will be sent as typed.`;
      return;
    }
    S.songPick = option.t;
    S.song = `${option.t.title} — ${option.t.artist}`;
    closeSongs();
    must('#song-combo').hidden = true;
    must('#song-picked').hidden = false;
    must('#picked-art').outerHTML = artHTML(option.t, 'lg', 'picked-art');
    must('#picked-title').textContent = option.t.title;
    must('#picked-artist').textContent = option.t.artist;
    must('#song-change').setAttribute(
      'aria-label',
      `Change song request, currently ${option.t.title} by ${option.t.artist}`,
    );
    songStatus.textContent = `Selected ${option.t.title} by ${option.t.artist}.`;
    must('#song-change').focus();
  }
  if (songInput && songList) {
    songInput.addEventListener('input', () => {
      S.songPick = null;
      S.song = songInput.value.trim();
      clearTimeout(songTimer);
      const query = songInput.value;
      if (query.trim().length < 2) {
        closeSongs();
        return;
      }
      songTimer = window.setTimeout(async () => {
        songList.hidden = false;
        songInput.setAttribute('aria-expanded', 'true');
        if (!songList.children.length) {
          songList.innerHTML =
            '<li class="song-msg" role="presentation">Searching…</li>';
        }
        const hits = await searchSongs(query);
        if (songInput.value === query) renderSongs(query, hits); // ignore stale responses
      }, 300);
    });
    songInput.addEventListener('keydown', (event) => {
      if (songList.hidden) return;
      const n = songOpts.length;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive((songActive + 1) % n);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive(songActive <= 0 ? n - 1 : songActive - 1);
      } else if (event.key === 'Enter' && songActive >= 0) {
        event.preventDefault();
        pickSong(songOpts[songActive]);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeSongs();
      }
    });
    songList.addEventListener('mousedown', (event) => event.preventDefault());
    songList.addEventListener('click', (event) => {
      const li = (event.target as Element).closest<HTMLElement>(
        '[role=option]',
      );
      if (li) pickSong(songOpts[Number(li.dataset.i)]);
    });
    songInput.addEventListener('blur', () => setTimeout(closeSongs, 120));
    must('#song-change').addEventListener('click', () => {
      must('#song-picked').hidden = true;
      must('#song-combo').hidden = false;
      songInput.value = S.songPick ? S.songPick.title : songInput.value;
      S.songPick = null;
      S.song = songInput.value;
      songInput.focus();
      songInput.select();
    });
  }

  /* ---------------- Steps ---------------- */
  function show() {
    const key = flow[idx];
    stepsAll.forEach((step) => (step.hidden = step.dataset.step !== key));
    must('#done').hidden = true;
    must('#nav').hidden = false;
    must('#rsvp-top').hidden = false;
    must('#back').hidden = idx === 0;
    const last = idx === flow.length - 1;
    must('#next').textContent =
      S.attending === 'no'
        ? 'Send reply'
        : last && S.attending === 'yes'
          ? 'Send RSVP'
          : 'Continue';
    if (key === 'guests') renderGuests();
    if (key === 'diet') renderDiet();
    renderProgress();
  }

  form.querySelectorAll<HTMLElement>('[data-attend]').forEach((button) =>
    button.addEventListener('click', () => {
      S.attending = button.dataset.attend as 'yes' | 'no';
      form
        .querySelectorAll('[data-attend]')
        .forEach((x) => x.setAttribute('aria-pressed', String(x === button)));
      must('#decline-note').hidden = S.attending !== 'no';
      must('#err-reply').hidden = true;
      updateContact();
      flow = flowFor();
      show();
    }),
  );
  must<HTMLInputElement>('#f-name').addEventListener('input', (e) => {
    S.name = (e.target as HTMLInputElement).value.trim();
  });
  $<HTMLInputElement>('#f-email')?.addEventListener('input', (e) => {
    S.email = (e.target as HTMLInputElement).value.trim();
  });
  $<HTMLInputElement>('#f-phone')?.addEventListener('input', (e) => {
    S.phone = (e.target as HTMLInputElement).value.trim();
  });

  function showError(id: string, message: string, focus?: string) {
    const el = must(id);
    el.textContent = message;
    el.hidden = false;
    if (focus) $<HTMLElement>(focus)?.focus();
  }

  function validate(): boolean {
    const key = flow[idx];
    if (key === 'reply') {
      if (!S.name) {
        showError(
          '#err-reply',
          `Please add your name so ${couple} know who replied.`,
          '#f-name',
        );
        return false;
      }
      if (!S.attending) {
        showError(
          '#err-reply',
          'Choose whether you can come.',
          '[data-attend]',
        );
        return false;
      }
      if (opensContact) {
        if (S.email && !emailOk(S.email)) {
          showError(
            '#err-contact',
            'That email looks incomplete. Check it, or clear it and use your phone instead.',
            '#f-email',
          );
          return false;
        }
        if (S.phone && !phoneOk(S.phone)) {
          showError(
            '#err-contact',
            'That phone number looks too short. Include your country code, like +234.',
            '#f-phone',
          );
          return false;
        }
        if (S.attending === 'yes' && !S.email && !S.phone) {
          showError(
            '#err-contact',
            `Add an email or phone number so ${couple} can reach you if plans change.`,
            '#f-email',
          );
          return false;
        }
        must('#err-contact').hidden = true;
      }
    }
    if (key === 'guests') {
      const missing = S.guests.findIndex((g) => !g.name.trim());
      if (missing > -1) {
        showError(
          '#err-guests',
          `Add Guest ${missing + 1}'s name, or remove them.`,
          `#g-name-${missing}`,
        );
        return false;
      }
      must('#err-guests').hidden = true;
    }
    return true;
  }

  function payload() {
    const attending = S.attending === 'yes';
    const memberOf = (key: string, name: string, type: Guest['type']) => {
      const d = S.diet[key];
      const diet: Diet[] = d
        ? [...d.tags, ...(d.other.trim() ? (['other'] as Diet[]) : [])]
        : [];
      return {
        name: name.trim(),
        type,
        ...(data.ask.dietary && { diet, dietNote: d?.other.trim() || '' }),
      };
    };
    const members = attending
      ? [
          memberOf('you', S.name, 'adult'),
          ...S.guests.map((g, i) => memberOf(`g${i}`, g.name, g.type)),
        ]
      : [{ name: S.name.trim() }];
    if (!songInput || S.songPick === null)
      S.song = songInput?.value.trim() ?? '';
    const song =
      !attending || !data.ask.song
        ? null
        : S.songPick
          ? {
              rawText: `${S.songPick.title} — ${S.songPick.artist}`,
              title: S.songPick.title,
              artist: S.songPick.artist,
              provider: S.songPick.provider,
              providerId: S.songPick.providerId,
            }
          : S.song
            ? { rawText: S.song }
            : null;
    const message = attending
      ? ($<HTMLTextAreaElement>('#f-msg')?.value.trim() ?? '')
      : must<HTMLTextAreaElement>('#f-decline').value.trim();
    return {
      ...(data.mode === 'personal' && { token: data.token }),
      ...(data.mode === 'open' && { openLinkCode: data.openLinkCode }),
      ...(data.mode === 'edit' && { editToken }),
      response: attending ? 'attending' : 'declined',
      members,
      song,
      ...(message && { message }),
      ...(opensContact && {
        contact: { phone: S.phone || null, email: S.email || null },
      }),
    };
  }

  async function send() {
    if (sending) return;
    const errorTarget = flow[idx] === 'song' ? '#err-song' : '#err-reply';
    if (data.mode === 'preview') {
      showError(errorTarget, 'This is a preview. Replies are turned off.');
      return;
    }
    sending = true;
    const next = must<HTMLButtonElement>('#next');
    next.disabled = true;
    try {
      const result = await api<{ data?: Reply } & ApiError>('/v1/public/rsvp', {
        method: 'POST',
        body: JSON.stringify(payload()),
      });
      if (result.ok && result.body.data) {
        finish(result.body.data);
        return;
      }
      const { message, field } = result.body;
      const text =
        message ?? "We couldn't send your reply. Try again in a moment.";
      if (field?.startsWith('contact') && $('#err-contact')) {
        idx = 0;
        show();
        showError('#err-contact', text);
      } else if (field?.startsWith('members') && flow.includes('guests')) {
        idx = flow.indexOf('guests');
        show();
        showError('#err-guests', text);
      } else {
        showError(errorTarget, text);
      }
    } catch {
      showError(
        errorTarget,
        "We couldn't send your reply. Check your connection and try again.",
      );
    } finally {
      sending = false;
      next.disabled = false;
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!validate()) return;
    if (idx < flow.length - 1) {
      idx++;
      show();
      form.querySelector('.step:not([hidden]) legend')?.scrollIntoView({
        block: 'nearest',
        behavior: reduce ? 'auto' : 'smooth',
      });
      return;
    }
    void send();
  });
  must('#back').addEventListener('click', () => {
    if (idx > 0) {
      idx--;
      show();
    }
  });

  const MAIL =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="M3 5.5l7 5.5 7-5.5"/></svg>';
  const PHONE =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="2" width="9" height="16" rx="2"/><path d="M9 15h2"/></svg>';

  /** The confirmation, from what the server saved. */
  function finish(
    reply: Reply,
    options: { scroll?: boolean } = { scroll: true },
  ) {
    stepsAll.forEach((step) => (step.hidden = true));
    must('#nav').hidden = true;
    must('#rsvp-top').hidden = true;
    const done = must('#done');
    done.hidden = false;
    const rows: [string, string][] = [];
    const [you, ...guests] = reply.members;
    const firstName = (you?.name ?? '').split(' ')[0];
    if (reply.response === 'attending') {
      must('#done-title').textContent = guests.length
        ? `You're on the list, party of ${guests.length + 1}`
        : "You're on the list";
      must('#done-sub').textContent =
        data.thanks ??
        (data.event.dayMonth
          ? `See you on ${data.event.dayMonth}, ${firstName}.`
          : `See you there, ${firstName}.`);
      rows.push([
        'Coming',
        esc(
          reply.members
            .map((m, i) => m.name + (i && m.type === 'child' ? ' (child)' : ''))
            .join(', '),
        ),
      ]);
      if (data.ask.dietary) {
        const diets = reply.members
          .map((m) => {
            const all = [
              ...m.diet
                .filter((d) => d !== 'other')
                .map((d) => DIET_LABEL.get(d) ?? d),
              ...(m.diet.includes('other') && m.dietNote ? [m.dietNote] : []),
            ];
            return all.length
              ? `${esc(m.name.split(' ')[0])}: ${esc(all.join(', '))}`
              : null;
          })
          .filter(Boolean);
        rows.push(['Dietary', diets.length ? diets.join('<br>') : 'None']);
      }
      const song = reply.song;
      if (song?.title) {
        rows.push([
          'Song',
          `<span class="song-sum">${artHTML({ title: song.title, artworkUrl: song.artworkUrl }, 'sm')}<span>${esc(song.title)}<br><span class="muted">${esc(song.artist ?? '')}</span></span></span>`,
        ]);
      } else if (song?.rawText) {
        rows.push([
          'Song',
          `${esc(song.rawText)}<br><span class="muted">As typed</span>`,
        ]);
      }
      if (reply.message) rows.push(['Note', esc(reply.message)]);
    } else {
      must('#done-title').textContent = 'Thank you for letting us know';
      must('#done-sub').textContent =
        `${couple} will miss you. Your reply has been sent.`;
      if (reply.message) rows.push(['Note', esc(reply.message)]);
    }
    const contact = reply.contact;
    if (opensContact && (contact?.email || contact?.phone)) {
      const lines = [
        contact.email &&
          `<span class="c-line">${MAIL}<span><span class="sr-only">Email: </span>${esc(contact.email).replace('@', '@<wbr>')}</span></span>`,
        contact.phone &&
          `<span class="c-line">${PHONE}<span><span class="sr-only">Phone: </span>${esc(contact.phone)}</span></span>`,
      ].filter(Boolean);
      rows.push(['Contact', `<span class="stack">${lines.join('')}</span>`]);
    }
    const summary = must('#summary');
    summary.innerHTML = rows
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
      .join('');
    summary.hidden = !rows.length;
    const sentTo = reply.editLinkSentTo ?? [];
    must('#done-edit').textContent =
      data.mode === 'personal'
        ? 'Plans changed? Open this same link to update your reply.'
        : data.mode === 'edit'
          ? 'Plans changed? Open the link we sent you to update your reply.'
          : sentTo.length === 2
            ? "We've sent a link to your email and phone so you can update your reply any time."
            : sentTo.length === 1
              ? `We've sent a link to ${sentTo[0] === 'email' ? contact?.email : contact?.phone} so you can update your reply any time.`
              : '';
    // A new open-link reply: the link to change it, which isn't shown again.
    must('#done-link').hidden = !reply.editLink;
    if (reply.editLink) {
      const url = must<HTMLAnchorElement>('#done-url');
      url.href = reply.editLink;
      url.textContent = reply.editLink;
      must('#done-copy').dataset.copy = reply.editLink;
    }
    if (options.scroll) {
      done.focus({ preventScroll: true });
      done.scrollIntoView({
        block: 'center',
        behavior: reduce ? 'auto' : 'smooth',
      });
    }
    lastReply = reply;
  }

  let lastReply: Reply | null = data.reply;
  must('#edit').addEventListener('click', () => {
    // A brand-new open-link reply can't be changed from here: the edit link can.
    if (data.mode === 'open' && lastReply) {
      if (lastReply.editLink) {
        location.assign(lastReply.editLink);
        return;
      }
      must('#done-edit').textContent =
        'To change your reply, open the link we sent you.';
      return;
    }
    load(lastReply);
    idx = 0;
    flow = flowFor();
    show();
    must('#f-name').focus();
  });

  load(data.reply);
  flow = flowFor();
  if (data.reply) finish(data.reply, { scroll: false });
  else show();
}
