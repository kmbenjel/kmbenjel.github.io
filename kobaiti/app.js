/* Kobaiti posts index — vanilla JS, no dependencies.
   Data contract: ../data/SCHEMA.md (posts_final.json). */
'use strict';

(() => {
  // ---------------------------------------------------------------- constants
  const DATA_URLS = ['./data/posts_final.json', '../data/posts_final.json'];

  const TYPE_META = {
    video: { label: 'فيديو', icon: '🎥' },
    photo: { label: 'صورة / وثيقة', icon: '📷' },
    text:  { label: 'كتابة', icon: '📝' },
  };
  const TYPE_ORDER = ['video', 'photo', 'text'];

  const MATCH_META = {
    text_search: { label: 'بحث نصي', badge: 'ذكر نصي', cls: 'text' },
    face_match:  { label: 'صورة عزيز الكبيطي (وجه)', badge: 'تطابق وجه', cls: 'face' },
    ocr_match:   { label: 'قراءة صورة/كتاب (OCR)', badge: 'نص في الصورة', cls: 'ocr' },
    audio_match: { label: 'صوت الفيديو (ASR)', badge: 'في صوت الفيديو', cls: 'audio' },
  };

  const DEFAULT_TOPICS = [
    { id: 'awake_claim', label: 'دعوى التلقي اليقظي' },
    { id: 'wahdat_wujud', label: 'وحدة الوجود والغلو في الغوث' },
    { id: 'lineage_forgery', label: 'تزوير النسب الإدريسي' },
    { id: 'books_critique', label: 'نقد كتبه وتناقضاتها' },
    { id: 'media_conferences', label: 'الإعلام والمؤتمرات والظهور' },
    { id: 'followers_warning', label: 'سلوك الأتباع والتحذير العام' },
    { id: 'other', label: 'متفرقات ووثائق أخرى' },
  ];
  const TOPIC_SHORT = {
    awake_claim: 'التلقي اليقظي',
    wahdat_wujud: 'وحدة الوجود',
    lineage_forgery: 'النسب الإدريسي',
    books_critique: 'نقد الكتب',
    media_conferences: 'الإعلام والمؤتمرات',
    followers_warning: 'الأتباع',
    other: 'متفرقات',
  };

  const FIRST_SCREEN = 3;      // cards rendered without content-visibility (above the fold)
  const FIRST_CHUNK = 24;      // cards rendered synchronously; the rest follow next frames
  const CHUNK = 60;
  const MAX_THUMBS = 6;

  // ------------------------------------------------------- Arabic normalizing
  // Tashkeel, Quranic marks, superscript alef, tatweel and bidi/zero-width marks are dropped.
  const DIAC_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/;
  const DIAC_G = new RegExp(DIAC_RE.source, 'g');
  const CHAR_MAP = {
    'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ٲ': 'ا', 'ٳ': 'ا',
    'ى': 'ي', 'ی': 'ي', 'ئ': 'ي',
    'ة': 'ه', 'ۀ': 'ه',
    'ؤ': 'و', 'ک': 'ك',
  };
  for (let d = 0; d < 10; d++) {
    CHAR_MAP[String.fromCharCode(0x0660 + d)] = String(d); // Arabic-Indic digits
    CHAR_MAP[String.fromCharCode(0x06F0 + d)] = String(d); // Persian digits
  }
  const MAP_RE = new RegExp('[' + Object.keys(CHAR_MAP).join('') + ']', 'g');

  /** Normalized form used for matching (lowercase, no diacritics, unified letters). */
  function norm(s) {
    if (!s) return '';
    return String(s).normalize('NFKC').toLowerCase().replace(DIAC_G, '').replace(MAP_RE, (c) => CHAR_MAP[c]);
  }

  /** Same normalization, char by char, keeping a map back to the original offsets (for <mark>). */
  function normMap(src) {
    let out = '';
    const map = [];
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (DIAC_RE.test(ch)) continue;
      const nc = ch.normalize('NFKC');
      for (let j = 0; j < nc.length; j++) {
        const c = nc[j];
        if (DIAC_RE.test(c)) continue;
        const m = CHAR_MAP[c] || c.toLowerCase();
        for (let k = 0; k < m.length; k++) { out += m[k]; map.push(i); }
      }
    }
    return { n: out, map };
  }

  const EDGE_PUNCT = /^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu;
  function tokenize(q) {
    const seen = new Set();
    for (const t of norm(q).split(/\s+/)) {
      const tok = t.replace(EDGE_PUNCT, '');
      if (tok) seen.add(tok);
    }
    // Longest first, so overlapping highlights prefer the longer term.
    return [...seen].sort((a, b) => b.length - a.length);
  }

  // ----------------------------------------------------------------- helpers
  const $ = (sel, root = document) => root.querySelector(sel);
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  const fmtInt = (n) => Number(n || 0).toLocaleString('en-US');

  let DATE_FMT;
  try {
    DATE_FMT = new Intl.DateTimeFormat('ar-MA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC', numberingSystem: 'latn' });
  } catch (_) { DATE_FMT = null; }
  function fmtDate(iso) {
    if (!iso || !/^\d{4}-\d{2}(-\d{2})?/.test(iso)) return '';
    const d = new Date(iso.length === 7 ? iso + '-01T00:00:00Z' : iso.slice(0, 10) + 'T00:00:00Z');
    if (isNaN(d)) return iso;
    return DATE_FMT ? DATE_FMT.format(d) : iso;
  }

  function highlight(src, tokens) {
    src = src == null ? '' : String(src);
    if (!src || !tokens.length) return { html: esc(src), first: -1 };
    const { n, map } = normMap(src);
    const ranges = [];
    for (const t of tokens) {
      let i = n.indexOf(t);
      while (i !== -1) {
        let end = map[i + t.length - 1] + 1;
        while (end < src.length && DIAC_RE.test(src[end])) end++; // keep trailing harakat inside the mark
        ranges.push([map[i], end]);
        i = n.indexOf(t, i + t.length);
      }
    }
    if (!ranges.length) return { html: esc(src), first: -1 };
    ranges.sort((a, b) => a[0] - b[0]);
    let html = '';
    let pos = 0;
    let cur = null;
    const flush = () => { html += esc(src.slice(pos, cur[0])) + '<mark>' + esc(src.slice(cur[0], cur[1])) + '</mark>'; pos = cur[1]; };
    for (const r of ranges) {
      if (cur && r[0] <= cur[1]) { cur[1] = Math.max(cur[1], r[1]); continue; }
      if (cur) flush();
      cur = [r[0], r[1]];
    }
    flush();
    html += esc(src.slice(pos));
    return { html, first: ranges[0][0] };
  }

  const isLong = (s, chars, lines) => !!s && (s.length > chars || s.split('\n').length > lines);

  // ------------------------------------------------------------------- state
  let DATA = null;
  let POSTS = [];
  let TOPICS = [];
  let TOPIC_LABEL = {};
  let MEDIA_BASE = new URL('./', location.href);
  let sortTouched = false;
  let renderGen = 0;
  const state = { q: '', type: 'all', match: new Set(), topic: new Set(), sort: 'newest' };

  const els = {
    q: $('#q'), sort: $('#sort'), feed: $('#feed'), status: $('#status'), empty: $('#empty'),
    count: $('#result-count'), reset: $('#reset'), stats: $('#stats-line'), toast: $('#toast'),
    fType: $('#f-type'), fMatch: $('#f-match'), fTopic: $('#f-topic'), toTop: $('#to-top'),
  };

  function mediaURL(p) {
    if (!p) return '';
    if (/^(https?:|data:|blob:|\/)/.test(p)) return p;
    let rel = p.replace(/^\.\//, '');
    if (/\/site\/$/.test(MEDIA_BASE.pathname)) rel = rel.replace(/^site\//, '');
    try { return new URL(rel, MEDIA_BASE).href; } catch (_) { return p; }
  }
  /** src + fallback (local first, remote_url if the local file is missing). */
  function imgSources(img) {
    const local = img.local_path ? mediaURL(img.local_path) : '';
    const remote = img.remote_url || '';
    return local ? { src: local, fallback: remote } : { src: remote, fallback: '' };
  }

  // ---------------------------------------------------------------- loading
  async function load() {
    const errors = [];
    for (const u of DATA_URLS) {
      const abs = new URL(u, location.href);
      try {
        const res = await fetch(abs, { cache: 'no-cache' });
        if (!res.ok) { errors.push(`${u} → HTTP ${res.status}`); continue; }
        const json = await res.json();
        MEDIA_BASE = new URL('../', res.url || abs);
        return json;
      } catch (e) {
        errors.push(`${u} → ${e && e.message ? e.message : e}`);
      }
    }
    const err = new Error('load-failed');
    err.details = errors;
    throw err;
  }

  function showError(err) {
    const isFile = location.protocol === 'file:';
    els.status.classList.add('error');
    els.status.setAttribute('role', 'alert');
    els.status.innerHTML = `
      <h2>تعذّر تحميل الفهرس</h2>
      <p>لم يُعثر على ملف البيانات <code>posts_final.json</code> بعد، أو تعذّرت قراءته. المسارات التي جُرّبت:</p>
      <ul>${(err.details || [String(err)]).map((d) => `<li><code>${esc(d)}</code></li>`).join('')}</ul>
      ${isFile ? `<p>الصفحة مفتوحة مباشرة من القرص (<code>file://</code>) والمتصفح يمنع قراءة الملفات بهذه الطريقة. شغّل خادماً محلياً من مجلد المشروع: <code>python3 -m http.server 8000</code> ثم افتح <code>http://localhost:8000/site/</code></p>` : ''}
      <p><button class="primary-btn" type="button" data-action="retry">إعادة المحاولة</button></p>`;
  }

  // ------------------------------------------------------------ preparation
  function prepare(json) {
    DATA = json || {};
    TOPICS = Array.isArray(DATA.topics) && DATA.topics.length ? DATA.topics : DEFAULT_TOPICS;
    TOPIC_LABEL = Object.fromEntries(TOPICS.map((t) => [t.id, t.label]));
    const raw = Array.isArray(DATA.posts) ? DATA.posts : [];

    POSTS = raw.map((p, i) => {
      const images = (p.media && Array.isArray(p.media.images)) ? p.media.images : [];
      const videos = (p.media && Array.isArray(p.media.videos)) ? p.media.videos : [];
      const type = TYPE_META[p.media_type] ? p.media_type : (videos.length ? 'video' : images.length ? 'photo' : 'text');
      const topics = Array.isArray(p.topics) ? p.topics.filter(Boolean) : [];
      const reasons = Array.isArray(p.match_reasons) ? p.match_reasons.filter(Boolean) : [];
      const ocrParts = images.map((im) => im.ocr_text).filter(Boolean);
      const ocrAll = ocrParts.length ? ocrParts.join('\n') : (p.ocr_summary || '');
      const asrParts = videos.map((v) => v.audio_snippet_transcript).filter(Boolean);
      const asrAll = asrParts.length ? asrParts.join('\n') : (p.audio_summary || '');
      let face = typeof p.face_max_similarity === 'number' ? p.face_max_similarity : null;
      if (face == null) {
        for (const m of [...images, ...videos]) if (typeof m.face_similarity === 'number') face = Math.max(face ?? 0, m.face_similarity);
      }
      const dateLabel = fmtDate(p.date_iso);
      const post = {
        i, raw: p, type, topics, reasons, images, videos, face,
        id: p.id || String(i),
        url: p.url || '',
        title: p.title || '',
        text: p.text || '',
        shared: p.shared_post_text || '',
        ocrAll, asrAll,
        ocrSummary: p.ocr_summary || '',
        audioSummary: p.audio_summary || '',
        date: p.date_iso || '',
        dateLabel,
        timestamp: p.timestamp_text || '',
        queries: Array.isArray(p.matched_queries) ? p.matched_queries : [],
      };
      post.f = {
        title: norm(post.title),
        text: norm(post.text),
        shared: norm(post.shared),
        ocr: norm(ocrAll + '\n' + (ocrParts.length ? post.ocrSummary : '')),
        asr: norm(asrAll + '\n' + (asrParts.length ? post.audioSummary : '')),
        date: norm([post.date, dateLabel, post.timestamp].join(' ')),
        meta: norm([topics.map((t) => TOPIC_LABEL[t] || '').join(' '), post.queries.join(' '), p.search_blob || ''].join(' ')),
      };
      post.all = Object.values(post.f).join('\n');
      post.rel = reasons.length + (face || 0) * 2 + (topics.length ? 0.3 : 0);
      return post;
    });
  }

  const WEIGHTS = { title: 6, text: 3, shared: 2, ocr: 1.5, asr: 1.5, date: 2, meta: 1 };
  function score(p, tokens, phrase) {
    let s = 0;
    for (const t of tokens) {
      if (!p.all.includes(t)) return 0;
      for (const k in WEIGHTS) {
        const f = p.f[k];
        if (!f) continue;
        let i = f.indexOf(t), c = 0;
        while (i !== -1 && c < 5) { c++; i = f.indexOf(t, i + t.length); }
        s += c * WEIGHTS[k];
      }
    }
    if (phrase && (p.f.title.includes(phrase) || p.f.text.includes(phrase))) s += 10;
    return s + p.rel * 0.1;
  }

  // ------------------------------------------------------------ chips/facets
  function chip(facet, value, label, extraCls = '', title = '') {
    return `<button type="button" class="chip ${extraCls}" data-facet="${facet}" data-value="${esc(value)}" aria-pressed="false"${title ? ` title="${esc(title)}"` : ''}>${label}<span class="count">0</span></button>`;
  }
  function buildChips() {
    els.fType.innerHTML = chip('type', 'all', 'الكل', 'chip-type') +
      TYPE_ORDER.map((t) => chip('type', t, `${TYPE_META[t].label} ${TYPE_META[t].icon}`, 'chip-type')).join('');
    els.fMatch.innerHTML = Object.entries(MATCH_META).map(([k, m]) => chip('match', k, esc(m.label))).join('');
    els.fTopic.innerHTML = TOPICS.map((t) => chip('topic', t.id, esc(TOPIC_SHORT[t.id] || t.label), '', t.label)).join('');
  }

  function passes(p, skip) {
    if (skip !== 'type' && state.type !== 'all' && p.type !== state.type) return false;
    if (skip !== 'match' && state.match.size && !p.reasons.some((r) => state.match.has(r))) return false;
    if (skip !== 'topic' && state.topic.size && !p.topics.some((t) => state.topic.has(t))) return false;
    return true;
  }

  function updateChips(base) {
    const cType = { all: 0, video: 0, photo: 0, text: 0 };
    const cMatch = {};
    const cTopic = {};
    for (const p of base) {
      if (passes(p, 'type')) { cType.all++; cType[p.type]++; }
      if (passes(p, 'match')) for (const r of p.reasons) cMatch[r] = (cMatch[r] || 0) + 1;
      if (passes(p, 'topic')) for (const t of p.topics) cTopic[t] = (cTopic[t] || 0) + 1;
    }
    const apply = (row, counts, isOn) => {
      for (const b of row.children) {
        const v = b.dataset.value;
        const n = counts[v] || 0;
        b.lastElementChild.textContent = fmtInt(n);
        b.toggleAttribute('data-zero', n === 0);
        b.setAttribute('aria-pressed', String(isOn(v)));
      }
    };
    apply(els.fType, cType, (v) => state.type === v);
    apply(els.fMatch, cMatch, (v) => state.match.has(v));
    apply(els.fTopic, cTopic, (v) => state.topic.has(v));
  }

  // ------------------------------------------------------------------ cards
  function reasonBadges(p) {
    return p.reasons.map((r) => {
      const m = MATCH_META[r];
      if (!m) return '';
      let label = m.badge;
      if (r === 'face_match' && p.face != null) label = `${m.badge}: ${Math.round(p.face * 100)}%`;
      return `<span class="reason ${m.cls}" title="${esc(m.label)}">${esc(label)}</span>`;
    }).join('');
  }

  function cardHTML(p, idx, tokens) {
    const tm = TYPE_META[p.type];
    const hTitle = highlight(p.title || (p.text ? p.text.slice(0, 90) : 'منشور بلا عنوان'), tokens);
    const hText = highlight(p.text, tokens);
    const hShared = highlight(p.shared, tokens);
    const longText = isLong(p.text, 480, 8);
    const longShared = isLong(p.shared, 320, 5);
    // A match hidden deep in a long text → render that card already expanded.
    const deepHit = (longText && hText.first > 360) || (longShared && hShared.first > 220);
    const clamp = deepHit ? '' : ' clamped';
    let anyLong = longText || longShared;

    let h = `<article class="card${idx >= FIRST_SCREEN ? ' deferred' : ''}" data-i="${p.i}" data-type="${p.type}" aria-labelledby="pt-${p.i}">`;
    h += `<div class="card-meta"><span class="type-badge">${tm.icon} ${tm.label}</span>`;
    if (p.date || p.timestamp) {
      h += `<time class="date" ${p.date ? `datetime="${esc(p.date)}"` : ''} title="${esc(p.timestamp)}">${p.dateLabel ? highlight(p.dateLabel, tokens).html : highlight(p.timestamp, tokens).html}</time>`;
    }
    h += reasonBadges(p) + '</div>';
    h += `<h2 class="card-title" id="pt-${p.i}" dir="auto">${hTitle.html}</h2>`;

    if (p.topics.length) {
      h += '<ul class="topics">' + p.topics.map((t) =>
        `<li><button type="button" class="topic" data-action="topic" data-topic="${esc(t)}" title="تصفية: ${esc(TOPIC_LABEL[t] || t)}">#${esc(TOPIC_SHORT[t] || TOPIC_LABEL[t] || t)}</button></li>`).join('') + '</ul>';
    }

    if (p.text) h += `<p class="post-text clampable${longText ? clamp : ''}" dir="auto">${hText.html}</p>`;
    if (p.shared) {
      h += `<blockquote class="shared clampable${longShared ? clamp : ''}" dir="auto"><span class="shared-label">المنشور المقتبس</span>${hShared.html}</blockquote>`;
    }

    // Videos: poster card + first-minute transcript.
    for (const v of p.videos) {
      const poster = v.poster_local ? mediaURL(v.poster_local) : '';
      const tr = v.audio_snippet_transcript || (p.videos.length === 1 ? p.audioSummary : '');
      const hTr = highlight(tr, tokens);
      const longTr = isLong(tr, 420, 8);
      if (longTr) anyLong = true;
      h += `<div class="video"><a class="video-poster" href="${esc(safeUrl(v.url || p.url))}" target="_blank" rel="noopener" aria-label="مشاهدة الفيديو على فيسبوك">`;
      if (poster) h += `<img src="${esc(poster)}" alt="" loading="lazy" decoding="async">`;
      h += `<span class="play" aria-hidden="true">▶</span>`;
      if (v.duration_text) h += `<span class="dur">${esc(v.duration_text)}</span>`;
      if (typeof v.face_similarity === 'number' && v.face_similarity > 0) h += `<span class="face-tag">وجه ${Math.round(v.face_similarity * 100)}%</span>`;
      h += '</a>';
      if (tr) {
        h += `<div class="transcript-box"><h3>🎙️ التفريغ الصوتي الأولي</h3><p class="clampable${longTr && !(hTr.first > 300) ? ' clamped' : ''}" dir="auto">${hTr.html}</p></div>`;
      } else {
        h += `<div class="transcript-box"><h3>🎙️ التفريغ الصوتي</h3><p class="muted">لا يتوفر تفريغ لهذا الفيديو.</p></div>`;
      }
      h += '</div>';
    }
    if (!p.videos.length && p.audioSummary) {
      const ha = highlight(p.audioSummary, tokens);
      h += `<details class="extra"${ha.first >= 0 ? ' open' : ''}><summary>🎙️ ملخص التفريغ الصوتي</summary><div class="extra-body" dir="auto">${ha.html}</div></details>`;
    }

    // Image thumbnails → native <dialog> lightbox.
    if (p.images.length) {
      const shown = p.images.slice(0, MAX_THUMBS);
      h += '<div class="thumbs">';
      shown.forEach((im, k) => {
        const s = imgSources(im);
        const rest = p.images.length - MAX_THUMBS;
        h += `<button type="button" class="thumb" data-action="lightbox" data-k="${k}" aria-label="عرض الصورة ${k + 1} من ${p.images.length}">`;
        h += `<img src="${esc(s.src)}"${s.fallback ? ` data-fallback="${esc(s.fallback)}"` : ''} alt="" loading="lazy" decoding="async">`;
        if (typeof im.face_similarity === 'number' && im.face_similarity >= 0.3) h += `<span class="face-tag">وجه ${Math.round(im.face_similarity * 100)}%</span>`;
        if (im.ocr_text) h += `<span class="ocr-tag">نص</span>`;
        if (k === MAX_THUMBS - 1 && rest > 0) h += `<span class="more-overlay">+${rest}</span>`;
        h += '</button>';
      });
      h += '</div>';
    }

    // OCR text (searchable; Chrome's find-in-page auto-opens <details>).
    const ocrImgs = p.images.map((im, k) => [k, im.ocr_text]).filter((x) => x[1]);
    if (ocrImgs.length || p.ocrSummary) {
      let body = '';
      let hit = false;
      if (ocrImgs.length) {
        for (const [k, t] of ocrImgs) {
          const ho = highlight(t, tokens);
          if (ho.first >= 0) hit = true;
          body += `<div class="extra-body" dir="auto"><span class="img-n">صورة ${k + 1}</span>${ho.html}</div>`;
        }
      } else {
        const ho = highlight(p.ocrSummary, tokens);
        hit = ho.first >= 0;
        body = `<div class="extra-body" dir="auto">${ho.html}</div>`;
      }
      h += `<details class="extra"${hit ? ' open' : ''}><summary>📄 النص المقروء من الصور (OCR)${hit ? ' — يحوي مطابقة' : ''}</summary>${body}</details>`;
    }

    if (p.queries.length) h += `<p class="queries">عبارات الاكتشاف: ${p.queries.map(esc).join('، ')}</p>`;

    h += '<div class="card-actions">';
    if (anyLong) h += `<button type="button" class="act more-btn" data-action="more" aria-expanded="${deepHit ? 'true' : 'false'}">${deepHit ? 'طيّ ▴' : 'عرض المزيد ▾'}</button>`;
    h += `<button type="button" class="act" data-action="copy">📋 نسخ النص</button>`;
    if (p.url) h += `<button type="button" class="act" data-action="link">🔗 نسخ الرابط</button>`;
    if (p.url) h += `<a class="act fb" href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener">فتح في فيسبوك ↗</a>`;
    h += '</div></article>';
    return h;
  }

  // ----------------------------------------------------------------- update
  function sortPosts(list, scores) {
    const byDate = (a, b, dir) => {
      if (a.date === b.date) return a.i - b.i;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return dir * (a.date < b.date ? -1 : 1);
    };
    const mode = state.sort;
    if (mode === 'oldest') return list.sort((a, b) => byDate(a, b, 1));
    if (mode === 'relevance') {
      return list.sort((a, b) => {
        const d = (scores ? (scores.get(b) || 0) - (scores.get(a) || 0) : b.rel - a.rel);
        return d || byDate(a, b, -1);
      });
    }
    if (mode === 'media') return list.sort((a, b) => (TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)) || byDate(a, b, -1));
    return list.sort((a, b) => byDate(a, b, -1));
  }

  function update({ scrollTop = false } = {}) {
    const tokens = tokenize(state.q);
    let base = POSTS;
    let scores = null;
    if (tokens.length) {
      scores = new Map();
      base = [];
      const phrase = tokens.length > 1 ? norm(state.q).replace(EDGE_PUNCT, '').trim() : '';
      for (const p of POSTS) {
        const s = score(p, tokens, phrase);
        if (s > 0) { base.push(p); scores.set(p, s); }
      }
    }
    updateChips(base);
    const results = sortPosts(base.filter((p) => passes(p)), scores);
    render(results, tokens);

    const filtered = tokens.length || state.type !== 'all' || state.match.size || state.topic.size;
    els.count.innerHTML = filtered
      ? `النتائج: <b>${fmtInt(results.length)}</b> من ${fmtInt(POSTS.length)}`
      : `جميع المنشورات: <b>${fmtInt(POSTS.length)}</b>`;
    els.reset.hidden = !filtered;
    els.empty.hidden = results.length > 0 || !POSTS.length;
    writeURL();
    if (scrollTop) {
      const top = els.feed.getBoundingClientRect().top + scrollY - $('#toolbar').offsetHeight - 8;
      if (scrollY > top) scrollTo({ top, behavior: 'instant' });
    }
  }

  function render(list, tokens) {
    const gen = ++renderGen;
    const html = (from, to) => {
      let s = '';
      for (let k = from; k < to && k < list.length; k++) s += cardHTML(list[k], k, tokens);
      return s;
    };
    els.feed.innerHTML = html(0, FIRST_CHUNK);
    let pos = FIRST_CHUNK;
    const step = () => {
      if (gen !== renderGen || pos >= list.length) return;
      els.feed.insertAdjacentHTML('beforeend', html(pos, pos + CHUNK));
      pos += CHUNK;
      requestAnimationFrame(step);
    };
    if (pos < list.length) requestAnimationFrame(step);
  }

  // ------------------------------------------------------------- URL state
  let urlTimer = 0;
  function writeURL() {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => {
      const sp = new URLSearchParams();
      if (state.q.trim()) sp.set('q', state.q.trim());
      if (state.type !== 'all') sp.set('type', state.type);
      if (state.match.size) sp.set('m', [...state.match].join(','));
      if (state.topic.size) sp.set('t', [...state.topic].join(','));
      if (sortTouched && state.sort !== 'newest') sp.set('sort', state.sort);
      const qs = sp.toString();
      history.replaceState(null, '', qs ? `?${qs}${location.hash}` : location.pathname + location.hash);
    }, 250);
  }
  function readURL() {
    const sp = new URLSearchParams(location.search);
    state.q = sp.get('q') || '';
    const type = sp.get('type');
    if (type && TYPE_META[type]) state.type = type;
    for (const m of (sp.get('m') || '').split(',')) if (MATCH_META[m]) state.match.add(m);
    for (const t of (sp.get('t') || '').split(',')) if (TOPIC_LABEL[t]) state.topic.add(t);
    const sort = sp.get('sort');
    if (sort && ['newest', 'oldest', 'relevance', 'media'].includes(sort)) { state.sort = sort; sortTouched = true; }
    else if (state.q) state.sort = 'relevance';
    els.q.value = state.q;
    els.sort.value = state.sort;
  }

  // ------------------------------------------------------------- utilities
  function safeUrl(u) {
    const s = String(u || '').trim();
    return /^https?:\/\//i.test(s) ? s : '#';
  }
  let toastTimer = 0;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 1600);
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0;inset-block-start:0';
      document.body.append(ta);
      ta.select();
      try { document.execCommand('copy'); } finally { ta.remove(); }
    }
  }
  function postCopyText(p) {
    let t = p.text || p.title || '';
    if (p.shared) t += (t ? '\n\n' : '') + '«' + p.shared + '»';
    if (!t) t = p.ocrAll || p.asrAll || p.url;
    return t;
  }

  // ------------------------------------------------------------- lightbox
  const lb = {
    dlg: $('#lightbox'), img: $('#lb-img'), stage: $('#lb-stage'), title: $('#lb-title'),
    counter: $('#lb-counter'), prev: $('#lb-prev'), next: $('#lb-next'), open: $('#lb-open'),
    zoomBtn: $('#lb-zoom'), ocr: $('#lb-ocr'), ocrText: $('#lb-ocr-text'),
    post: null, k: 0, zi: 0,
  };
  const ZOOMS = [1, 1.5, 2, 3, 4]; // multiples of the "fit" width; index 0 = fit
  let fitW = 0;

  function lbOpen(p, k) {
    lb.post = p;
    lb.title.textContent = p.title || 'صور المنشور';
    lbShow(k);
    if (!lb.dlg.open) lb.dlg.showModal();
  }
  function lbShow(k) {
    const imgs = lb.post.images;
    lb.k = Math.max(0, Math.min(k, imgs.length - 1));
    const im = imgs[lb.k];
    const s = imgSources(im);
    setZoom(0);
    lb.img.removeAttribute('data-fallback');
    if (s.fallback) lb.img.dataset.fallback = s.fallback;
    lb.img.src = s.src;
    lb.img.alt = `صورة ${lb.k + 1} من ${imgs.length}` + (im.ocr_text ? ': ' + im.ocr_text.slice(0, 140) : '');
    lb.counter.textContent = `${lb.k + 1} / ${imgs.length}`;
    lb.prev.disabled = lb.k === 0;
    lb.next.disabled = lb.k === imgs.length - 1;
    lb.prev.hidden = lb.next.hidden = imgs.length < 2;
    lb.open.href = safeUrl(im.photo_page_url || im.remote_url || lb.post.url);
    lb.ocr.hidden = !im.ocr_text;
    lb.ocrText.textContent = im.ocr_text || '';
    // Preload neighbours for instant paging.
    for (const j of [lb.k + 1, lb.k - 1]) if (imgs[j]) { const pre = new Image(); pre.src = imgSources(imgs[j]).src; }
  }
  function lbStep(d) {
    if (!lb.post) return;
    const n = lb.k + d;
    if (n >= 0 && n < lb.post.images.length) lbShow(n);
  }
  /** zoom to ZOOMS[zi], keeping (anchorX, anchorY) in client coords fixed when given. */
  function setZoom(zi, anchorX, anchorY) {
    const st = lb.stage;
    const img = lb.img;
    zi = Math.max(0, Math.min(zi, ZOOMS.length - 1));
    if (zi === 0) {
      lb.zi = 0;
      st.classList.remove('zoomed');
      img.style.inlineSize = '';
      lb.zoomBtn.textContent = 'ملاءمة';
      return;
    }
    const r = img.getBoundingClientRect();
    if (lb.zi === 0) fitW = r.width || img.naturalWidth || 800;
    const sr = st.getBoundingClientRect();
    const ax = anchorX ?? sr.left + sr.width / 2;
    const ay = anchorY ?? sr.top + sr.height / 2;
    const rx = r.width ? (ax - r.left) / r.width : 0.5;
    const ry = r.height ? (ay - r.top) / r.height : 0.5;
    lb.zi = zi;
    st.classList.add('zoomed');
    img.style.inlineSize = Math.round(fitW * ZOOMS[zi]) + 'px';
    const nr = img.getBoundingClientRect();
    st.scrollLeft += (nr.left + rx * nr.width) - ax;
    st.scrollTop += (nr.top + ry * nr.height) - ay;
    lb.zoomBtn.textContent = Math.round(ZOOMS[zi] * 100) + '%';
  }

  function initLightbox() {
    const { dlg, stage, img } = lb;
    lb.prev.addEventListener('click', () => lbStep(-1));
    lb.next.addEventListener('click', () => lbStep(1));
    $('#lb-zoom-in').addEventListener('click', () => setZoom(lb.zi + 1));
    $('#lb-zoom-out').addEventListener('click', () => setZoom(lb.zi - 1));
    lb.zoomBtn.addEventListener('click', () => setZoom(lb.zi === 0 ? 2 : 0));

    // Arrow keys follow RTL reading order: ← = next, → = previous. Esc is native.
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); lbStep(1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); lbStep(-1); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(lb.zi + 1); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); setZoom(lb.zi - 1); }
      else if (e.key === '0') { e.preventDefault(); setZoom(0); }
    });

    // Mouse: click toggles zoom at the pointer; drag pans when zoomed. Touch: swipe pages when not zoomed.
    let down = null;
    let lastMoved = false;
    stage.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop, moved: false, type: e.pointerType };
      if (e.pointerType === 'mouse' && lb.zi > 0) e.preventDefault();
    });
    stage.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) down.moved = true;
      if (down.type === 'mouse' && lb.zi > 0 && e.buttons === 1) {
        stage.scrollLeft = down.sl - dx;
        stage.scrollTop = down.st - dy;
      }
    });
    stage.addEventListener('pointerup', (e) => {
      if (!down) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      const d = down;
      down = null;
      lastMoved = d.moved;
      if (d.type !== 'mouse' && lb.zi === 0 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        lbStep(dx > 0 ? 1 : -1); // RTL: swiping right brings the next image in from the left
        return;
      }
      if (!d.moved && e.target === img) setZoom(lb.zi === 0 ? 2 : 0, e.clientX, e.clientY);
    });
    stage.addEventListener('pointercancel', () => { down = null; });
    img.addEventListener('dragstart', (e) => e.preventDefault());

    dlg.addEventListener('close', () => {
      dlg.returnValue = '';
      setZoom(0);
      lb.img.removeAttribute('src');
      lb.post = null;
    });

    // closedby="any" fallback (mwg dialog guide) — light dismiss where unsupported.
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, d) => {
        const r = d.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const d of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        d.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, d); });
        d.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, d)) d.close(); });
      }
    }
    // Full-screen lightbox: clicking the empty stage area (not the image/controls) also dismisses.
    stage.addEventListener('click', (e) => {
      if (e.target === stage && lb.zi === 0 && !lastMoved) dlg.close();
    });
  }

  // ---------------------------------------------------------------- events
  function toggleFacet(facet, value) {
    if (facet === 'type') state.type = value;
    else {
      const set = facet === 'match' ? state.match : state.topic;
      set.has(value) ? set.delete(value) : set.add(value);
    }
    update({ scrollTop: true });
  }
  function resetAll() {
    state.q = ''; els.q.value = '';
    state.type = 'all'; state.match.clear(); state.topic.clear();
    if (!sortTouched) { state.sort = 'newest'; els.sort.value = 'newest'; }
    update({ scrollTop: true });
  }

  function initEvents() {
    let qFrame = 0;
    els.q.addEventListener('input', () => {
      cancelAnimationFrame(qFrame);
      qFrame = requestAnimationFrame(() => {
        const had = !!state.q.trim();
        state.q = els.q.value;
        const has = !!state.q.trim();
        if (!sortTouched && had !== has) { state.sort = has ? 'relevance' : 'newest'; els.sort.value = state.sort; }
        update();
      });
    });
    els.q.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && els.q.value) { e.preventDefault(); els.q.value = ''; els.q.dispatchEvent(new Event('input')); }
      if (e.key === 'Enter') { e.preventDefault(); if (matchMedia('(pointer: coarse)').matches) els.q.blur(); }
    });
    els.sort.addEventListener('change', () => { sortTouched = true; state.sort = els.sort.value; update({ scrollTop: true }); });

    for (const row of [els.fType, els.fMatch, els.fTopic]) {
      row.addEventListener('click', (e) => {
        const b = e.target.closest('.chip');
        if (b) toggleFacet(b.dataset.facet, b.dataset.value);
      });
    }
    els.reset.addEventListener('click', resetAll);

    document.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-action]');
      if (!a) return;
      const action = a.dataset.action;
      if (action === 'retry') { start(); return; }
      if (action === 'reset') { resetAll(); return; }
      const card = a.closest('.card');
      const p = card && POSTS[+card.dataset.i];
      if (!p) return;
      if (action === 'more') {
        const open = a.getAttribute('aria-expanded') !== 'true';
        a.setAttribute('aria-expanded', String(open));
        a.textContent = open ? 'طيّ ▴' : 'عرض المزيد ▾';
        for (const el of card.querySelectorAll('.clampable')) {
          if (open) { if (el.classList.contains('clamped')) { el.classList.remove('clamped'); el.dataset.wasClamped = '1'; } }
          else if (el.dataset.wasClamped || isLong(el.textContent, 320, 5)) el.classList.add('clamped');
        }
        if (!open && card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' });
      } else if (action === 'copy') {
        await copy(postCopyText(p));
        toast('تم نسخ النص ✓');
      } else if (action === 'link') {
        await copy(p.url);
        toast('تم نسخ رابط المنشور ✓');
      } else if (action === 'lightbox') {
        lbOpen(p, +a.dataset.k || 0);
      } else if (action === 'topic') {
        toggleFacet('topic', a.dataset.topic);
      }
    });

    // Local media missing → fall back to remote_url (error does not bubble; capture it).
    document.addEventListener('error', (e) => {
      const el = e.target;
      if (!(el instanceof HTMLImageElement)) return;
      const fb = el.dataset.fallback;
      if (fb && el.src !== fb) { el.removeAttribute('data-fallback'); el.src = fb; }
      else if (el.closest('.video-poster')) el.remove();
    }, true);

    // "/" focuses search from anywhere.
    document.addEventListener('keydown', (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || $('#lightbox').open) return;
      e.preventDefault();
      els.q.focus();
      els.q.select();
    });

    // Theme toggle (auto → opposite of current → persisted).
    $('#theme-toggle').addEventListener('click', () => {
      const root = document.documentElement;
      const cur = root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const next = cur === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('kp-theme', next); } catch (_) {}
    });

    let ticking = false;
    addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { els.toTop.hidden = scrollY < 900; ticking = false; });
    }, { passive: true });
    els.toTop.addEventListener('click', (e) => {
      e.preventDefault();
      scrollTo({ top: 0 });
      els.q.focus({ preventScroll: true });
    });
  }

  // ------------------------------------------------------------------ boot
  function header() {
    const pr = DATA.profile || {};
    if (pr.name) { $('#profile-name').textContent = pr.name; $('#footer-profile').textContent = pr.name; }
    if (pr.subject) $('#profile-subject').textContent = pr.subject;
    if (pr.profile_url) { $('#profile-link').href = pr.profile_url; $('#footer-profile').href = pr.profile_url; }
    const c = { video: 0, photo: 0, text: 0 };
    let faces = 0, ocr = 0, asr = 0;
    for (const p of POSTS) {
      c[p.type]++;
      if (p.reasons.includes('face_match')) faces++;
      if (p.reasons.includes('ocr_match')) ocr++;
      if (p.reasons.includes('audio_match')) asr++;
    }
    els.stats.innerHTML = `عدد المنشورات: <b>${fmtInt(POSTS.length)}</b> · ${TYPE_META.video.icon} <b>${fmtInt(c.video)}</b> فيديو · ${TYPE_META.photo.icon} <b>${fmtInt(c.photo)}</b> صورة/وثيقة · ${TYPE_META.text.icon} <b>${fmtInt(c.text)}</b> كتابة` +
      (faces || ocr || asr ? ` — اكتُشف منها بالوجه <b>${fmtInt(faces)}</b>، وبقراءة الصور <b>${fmtInt(ocr)}</b>، وبصوت الفيديو <b>${fmtInt(asr)}</b>` : '');
    if (DATA.generated_at) {
      const d = new Date(DATA.generated_at);
      if (!isNaN(d)) $('#generated-at').textContent = 'آخر تحديث للفهرس: ' + fmtDate(d.toISOString().slice(0, 10));
    }
  }

  async function start() {
    els.status.hidden = false;
    els.status.classList.remove('error');
    els.status.setAttribute('role', 'status');
    els.status.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><p class="status-text">جارٍ تحميل الفهرس…</p>';
    try {
      const json = await load();
      prepare(json);
      buildChips();
      readURL();
      header();
      els.status.hidden = true;
      update();
      if (!POSTS.length) {
        els.status.hidden = false;
        els.status.innerHTML = '<p class="status-text">الفهرس فارغ حالياً — لم تُضَف منشورات بعد.</p>';
      }
    } catch (err) {
      console.error(err);
      showError(err);
    }
  }

  initEvents();
  initLightbox();
  start();

  // Exposed for tests / console debugging.
  window.__kp = { norm, tokenize, highlight, state, get posts() { return POSTS; } };
})();
