const fs   = require('fs');
const path = require('path');
const { METRICS, writeAll } = require('./dashboard-template');

// ── Load & window ─────────────────────────────────────────────────────────────
const rawAll = JSON.parse(fs.readFileSync(path.join(__dirname, 'raw-posts.json'), 'utf8'));

// Accounts to exclude from the dashboard. Data stays in raw-posts.json;
// remove a handle here to include it again.
//  - mitsubishimotorsid: official/national account, its scale dwarfs dealers and skews averages.
//  - diahayukusumawardanii: NOT a Mitsubishi dealer — a Probolinggo local food/business promo
//    influencer that got swept in by hashtag discovery via one paid Mitsubishi promo (0/30
//    posts are Mitsubishi-related).
const EXCLUDE = new Set(['mitsubishimotorsid', 'diahayukusumawardanii']);
const raw = rawAll.filter(p => !EXCLUDE.has(p._account));
if (rawAll.length !== raw.length) console.log(`Excluded ${rawAll.length - raw.length} posts from: ${[...EXCLUDE].join(', ')}`);

// Determine the actual data window from the posts (scraper pulls last ~14 days).
const stamps = raw.map(p => new Date(p.timestamp)).filter(d => !isNaN(d)).sort((a,b)=>a-b);
const DATA_MIN = stamps[0];
const DATA_MAX = stamps[stamps.length - 1];
// Anchor the day axis to full days spanning the data.
const START = new Date(Date.UTC(DATA_MIN.getUTCFullYear(), DATA_MIN.getUTCMonth(), DATA_MIN.getUTCDate()));
const END   = new Date(Date.UTC(DATA_MAX.getUTCFullYear(), DATA_MAX.getUTCMonth(), DATA_MAX.getUTCDate()));
const posts = raw.slice();
console.log(`Loaded ${posts.length} posts · ${dayKey(START)} → ${dayKey(END)}`);

const NOW = DATA_MAX; // anchor "now" to the newest post so day math aligns with data

// ── Time axis helpers (DAILY) ─────────────────────────────────────────────────
function dayKey(d) {
  const dt = new Date(d);
  return dt.getUTCFullYear() + '-' + String(dt.getUTCMonth()+1).padStart(2,'0') + '-' + String(dt.getUTCDate()).padStart(2,'0');
}
// Day/week axes are plain keys — human labels are formatted per locale at build time.
function buildDays() {
  const days = [];
  let d = new Date(START);
  while (d <= END) {
    days.push(dayKey(d));
    d = new Date(d.getTime() + 86400000);
  }
  return days;
}
// Weekly rollup (Mon-anchored) for the optional Weekly toggle
function weekKeyOf(ts) {
  const d = new Date(ts);
  const dow = d.getUTCDay();
  const diff = (dow === 0 ? -6 : 1 - dow);
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + diff * 86400000);
  return dayKey(mon);
}
function buildWeeks() {
  const set = new Set();
  const weeks = [];
  let d = new Date(START);
  // walk to the Monday on/before START
  const dow0 = d.getUTCDay();
  const back = dow0 === 0 ? 6 : dow0 - 1;
  d = new Date(d.getTime() - back * 86400000);
  while (d <= END) {
    const k = dayKey(d);
    if (!set.has(k)) { set.add(k); weeks.push(k); }
    d = new Date(d.getTime() + 7 * 86400000);
  }
  return weeks;
}

const ALL_DAYS  = buildDays();
const ALL_WEEKS = buildWeeks();

function emptyBucket() { return { posts:0, views:0, likes:0, comments:0, saves:0, shares:0 }; }
function addPost(b, p) {
  b.posts++;
  b.views    += p.playCount    || 0;
  b.likes    += p.diggCount    || 0;
  b.comments += p.commentCount || 0;
  b.saves    += p.collectCount || 0;
  b.shares   += p.shareCount   || 0;
}

// ── Per-account processing ────────────────────────────────────────────────────
const accounts = [...new Set(posts.map(p => p._account))].sort();

function processAccount(name) {
  const acctPosts = posts.filter(p => p._account === name);

  const dBuckets = {}; ALL_DAYS.forEach(k => dBuckets[k] = emptyBucket());
  const wBuckets = {}; ALL_WEEKS.forEach(k => wBuckets[k] = emptyBucket());

  let lastPosted = null, firstPost = null, avatar = null;
  acctPosts.forEach(p => {
    const dk = dayKey(p.timestamp);
    const wk = weekKeyOf(p.timestamp);
    if (dBuckets[dk]) addPost(dBuckets[dk], p);
    if (wBuckets[wk]) addPost(wBuckets[wk], p);
    const t = new Date(p.timestamp);
    if (!lastPosted || t > lastPosted) lastPosted = t;
    if (!firstPost  || t < firstPost)  firstPost  = t;
    if (!avatar && p.avatarData) avatar = p.avatarData;
  });

  // consistency = posts per week over the data window
  const weeksSpan = Math.max(1, Math.round((END - START) / (7*86400000)) + 1);
  const consistency = acctPosts.length / weeksSpan;

  const engag = p => (p.playCount||0)+(p.diggCount||0)+(p.commentCount||0)+(p.collectCount||0)+(p.shareCount||0);
  const topPosts = [...acctPosts]
    .sort((a,b) => engag(b) - engag(a))
    .slice(0, 10)
    .map(p => ({
      url: p.url, cover: p.coverData || null, caption: (p.caption||'').slice(0,120),
      type: p.type, date: (p.timestamp||'').slice(0,10),
      views:p.playCount||0, likes:p.diggCount||0, comments:p.commentCount||0, saves:p.collectCount||0, shares:p.shareCount||0,
    }));

  const daysSince = lastPosted ? Math.floor((NOW - lastPosted) / 86400000) : 999;
  const displayName = (() => {
    const p = acctPosts.find(p => p.ownerFullName);
    return p ? p.ownerFullName : name;
  })();
  const initials = (() => {
    const words = displayName.split(/[\s_.-]+/).filter(Boolean);
    return ((words[0]?.[0]||'') + (words[1]?.[0]||words[0]?.[1]||'')).toUpperCase().slice(0,2) || '??';
  })();

  return {
    name, displayName, initials,
    ttUrl: `https://www.tiktok.com/@${name}`,
    profilePic: avatar,
    posts: acctPosts.length,
    lastPosted: lastPosted ? lastPosted.toISOString().slice(0,10) : null,
    daysSince,
    consistency: +consistency.toFixed(2),
    topPosts,
    daily:  ALL_DAYS.map(k => dBuckets[k]),
    weekly: ALL_WEEKS.map(k => wBuckets[k]),
  };
}

const accountData = accounts.map(processAccount);

// ── Content type stats ────────────────────────────────────────────────────────
function contentTypeStats() {
  const types = ['Video', 'Image'];
  return types.map(t => {
    const tp = posts.filter(p => p.type === t);
    const count = tp.length;
    const sum = k => tp.reduce((s,p)=>s+(p[k]||0),0);
    const eng = tp.reduce((s,p)=>s+(p.playCount||0)+(p.diggCount||0)+(p.commentCount||0)+(p.collectCount||0)+(p.shareCount||0),0);
    return {
      type: t, count,
      avgViews: count? +(sum('playCount')/count).toFixed(1):0,
      avgLikes: count? +(sum('diggCount')/count).toFixed(1):0,
      avgEng:   count? +(eng/count).toFixed(1):0,
    };
  });
}

// ── Global viral top 20 ───────────────────────────────────────────────────────
const engagTot = p => (p.playCount||0)+(p.diggCount||0)+(p.commentCount||0)+(p.collectCount||0)+(p.shareCount||0);
const viral = [...posts]
  .sort((a,b) => engagTot(b) - engagTot(a))
  .slice(0, 20)
  .map(p => ({
    account:p._account, url:p.url, cover:p.coverData||null, caption:(p.caption||'').slice(0,120),
    type:p.type, date:(p.timestamp||'').slice(0,10), timestamp:p.timestamp,
    views:p.playCount||0, likes:p.diggCount||0, comments:p.commentCount||0, saves:p.collectCount||0, shares:p.shareCount||0,
  }));

// ── Assemble the locale-neutral base (labels + insights are added per locale) ──
const BASE = {
  accounts:     accountData,
  dayKeys:      ALL_DAYS,
  weekKeys:     ALL_WEEKS,
  viral,
  contentTypes: contentTypeStats(),
  generatedAt:  new Date().toISOString(),
  dataStart:    dayKey(START),
  dataEnd:      dayKey(END),
  totalPosts:   posts.length,
  metrics:      METRICS,
};

writeAll(BASE);

