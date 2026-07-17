const fs   = require('fs');
const path = require('path');

// ── Logo (embedded as base64 for self-contained HTML) ─────────────────────────
const LOGO_B64 = fs.readFileSync(path.join(__dirname, 'mitsubishi-motors-logo-png-2.png')).toString('base64');
const LOGO_SRC = 'data:image/png;base64,' + LOGO_B64;

// ── Metrics model (the 5 TikTok metrics + posts) ──────────────────────────────
const METRICS = ['views', 'likes', 'comments', 'saves', 'shares'];
const METRIC_LABEL = { views:'Views', likes:'Likes', comments:'Comments', saves:'Saves', shares:'Shares' };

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
function buildDays() {
  const days = [];
  let d = new Date(START);
  while (d <= END) {
    days.push({ key: dayKey(d), label: new Date(d).toLocaleDateString('en-US', { month:'short', day:'numeric', timeZone:'UTC' }) });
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
    if (!set.has(k)) { set.add(k); weeks.push({ key:k, label:new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}) }); }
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

  const dBuckets = {}; ALL_DAYS.forEach(d => dBuckets[d.key] = emptyBucket());
  const wBuckets = {}; ALL_WEEKS.forEach(w => wBuckets[w.key] = emptyBucket());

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
    daily:  ALL_DAYS.map(d => dBuckets[d.key]),
    weekly: ALL_WEEKS.map(w => wBuckets[w.key]),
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

// ── Auto-insights ─────────────────────────────────────────────────────────────
function computeInsights() {
  const insights = [];
  const eng = a => a.posts>0 ? a.topPosts.reduce((s,p)=>s+p.views+p.likes+p.comments+p.saves+p.shares,0) : 0;

  // Dormant (no post in the whole window despite being tracked → 0 posts)
  const dormant = accountData.filter(a => a.posts === 0);
  if (dormant.length) insights.push({ color:'red', icon:'🔴',
    text:`<strong>${dormant.length} account${dormant.length>1?'s':''}</strong> posted nothing in this window` });

  // Top performer by avg engagement/post
  const top = accountData.filter(a=>a.posts>0)
    .map(a => ({ name:a.name, avg:eng(a)/Math.min(a.posts,10) }))
    .sort((a,b)=>b.avg-a.avg)[0];
  if (top) insights.push({ color:'yellow', icon:'⭐',
    text:`<strong>Top performer:</strong> @${top.name} — avg <strong>${Math.round(top.avg).toLocaleString()} engagement/post</strong>` });

  // Most active
  const active = [...accountData].sort((a,b)=>b.posts-a.posts)[0];
  if (active && active.posts>0) insights.push({ color:'gold', icon:'📈',
    text:`<strong>Most active:</strong> @${active.name} with <strong>${active.posts} posts</strong> in ${ALL_DAYS.length} days` });

  // Content insight: Video vs Image
  const ct = contentTypeStats();
  const vid = ct.find(c=>c.type==='Video'), img = ct.find(c=>c.type==='Image');
  if (vid && img && img.avgEng > 0 && vid.count && img.count) {
    const ratio = (vid.avgEng/img.avgEng).toFixed(1);
    insights.push({ color:'dark', icon:'🎬', text:`<strong>Content insight:</strong> Videos get <strong>${ratio}×</strong> the engagement of photo posts on average` });
  }

  // Total reach
  const totalViews = posts.reduce((s,p)=>s+(p.playCount||0),0);
  insights.push({ color:'dark', icon:'👁️', text:`<strong>Total reach:</strong> ${totalViews.toLocaleString()} views across ${posts.length} posts` });

  return insights;
}

// ── Assemble DATA ─────────────────────────────────────────────────────────────
const DATA = {
  accounts:     accountData,
  days:         ALL_DAYS.map(d => d.label),
  dayKeys:      ALL_DAYS.map(d => d.key),
  weeks:        ALL_WEEKS.map(w => w.label),
  weekKeys:     ALL_WEEKS.map(w => w.key),
  viral,
  contentTypes: contentTypeStats(),
  insights:     computeInsights(),
  generatedAt:  new Date().toISOString(),
  dataStart:    dayKey(START),
  dataEnd:      dayKey(END),
  totalPosts:   posts.length,
  metrics:      METRICS,
};

const html = buildHtml(DATA);
fs.writeFileSync(path.join(__dirname, 'dashboard.html'), html, 'utf8');
console.log(`✅ dashboard.html written (${posts.length} posts · ${DATA.accounts.length} accounts · ${DATA.days.length} days)`);

// ══════════════════════════════════════════════════════════════════════════════
// HTML TEMPLATE
// ══════════════════════════════════════════════════════════════════════════════
function buildHtml(DATA) {
return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Mitsubishi Motors Dealer TikTok Dashboard</title>
<link rel="icon" type="image/png" href="${LOGO_SRC}">
<script src="https://cdn.jsdelivr.net/npm/chart.js"><\/script>
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: Arial, Helvetica, sans-serif; background: #f7f7f7; color: #1e2939; font-size: 14px; }

/* Header — dark with diagonal red accent */
.header { background:#111010; color:#fff; position:relative; overflow:hidden; min-height:72px; display:flex; align-items:center; justify-content:space-between; padding:0 24px; z-index:1; }
.header::before { content:''; position:absolute; right:0; top:0; width:320px; height:100%; background:#ED0000; clip-path:polygon(28% 0,100% 0,100% 100%,0% 100%); z-index:0; }
.header-left { display:flex; align-items:center; gap:16px; position:relative; z-index:1; }
.header-right { text-align:right; position:relative; z-index:1; }
.mmk-logo-wrap { background:#fff; padding:7px 10px; flex-shrink:0; display:flex; align-items:center; justify-content:center; }
.mmk-logo-img { height:44px; width:auto; display:block; }
.header-brand h1 { font-size:15px; font-weight:700; letter-spacing:1.5px; text-transform:uppercase; line-height:1.2; }
.header-brand .subtitle { font-size:11px; opacity:.7; margin-top:3px; letter-spacing:.3px; }
.header-tagline { font-size:12px; font-style:italic; font-weight:600; letter-spacing:.5px; opacity:.9; }
.header-gen { font-size:10px; opacity:.55; margin-top:4px; }

/* Filter bar */
.filter-bar { background:#fff; border-bottom:2px solid #111010; padding:10px 24px; display:flex; align-items:center; gap:12px; flex-wrap:wrap; position:sticky; top:0; z-index:100; }
.filter-label { font-size:10px; color:#6a7282; font-weight:700; text-transform:uppercase; letter-spacing:.8px; }
.btn-group { display:flex; gap:4px; }
.btn { padding:5px 12px; border-radius:2px; border:1px solid #bfc2c4; background:#fff; cursor:pointer; font-size:10px; color:#364153; text-transform:uppercase; font-weight:700; letter-spacing:.5px; transition:all .12s; font-family:Arial,sans-serif; }
.btn:hover { background:#bd0000; color:#fff; border-color:#bd0000; }
.btn.active { background:#ED0000; color:#fff; border-color:#ED0000; }
.divider { width:1px; height:24px; background:#bfc2c4; }
.date-input { padding:5px 8px; border:1px solid #bfc2c4; border-radius:2px; font-size:11px; color:#1e2939; font-family:Arial,sans-serif; }
.range-badge { font-size:10px; background:#111010; color:#fff; border-radius:2px; padding:3px 10px; font-weight:700; letter-spacing:.5px; text-transform:uppercase; white-space:nowrap; }

.main { padding:20px 24px; display:flex; flex-direction:column; gap:20px; }

/* KPI cards */
.kpi-grid { display:grid; grid-template-columns:repeat(5,1fr); gap:16px; }
.kpi-card { background:#fff; border-radius:2px; padding:18px 20px; border:1px solid #e3e5e6; border-top:3px solid #ED0000; position:relative; }
.kpi-card.danger { border-top-color:#111010; }
.kpi-label { font-size:10px; font-weight:700; color:#6a7282; text-transform:uppercase; letter-spacing:.8px; }
.kpi-value { font-size:26px; font-weight:700; color:#1e2939; margin:6px 0 2px; }
.kpi-sub { font-size:11px; color:#6a7282; }
.delta-up { font-size:11px; font-weight:700; margin-top:5px; color:#4a5565; }
.delta-up::before { content:'▲ '; color:#ED0000; }
.delta-down { font-size:11px; font-weight:700; margin-top:5px; color:#6a7282; }
.delta-down::before { content:'▼ '; color:#686d71; }

.card { background:#fff; border-radius:2px; border:1px solid #e3e5e6; overflow:hidden; }
.card-header { padding:12px 20px; border-bottom:1px solid #e3e5e6; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; border-left:3px solid #ED0000; }
.section-title { font-size:12px; font-weight:700; color:#1e2939; text-transform:uppercase; letter-spacing:.8px; display:flex; align-items:center; gap:8px; }
.section-title .st-accent { color:#ED0000; font-size:10px; }
.sort-hint { font-size:10px; color:#6a7282; letter-spacing:.3px; }

table { width:100%; border-collapse:collapse; }
th { padding:8px 14px; text-align:left; font-size:10px; font-weight:700; color:#686d71; text-transform:uppercase; letter-spacing:.6px; background:#f7f7f7; border-bottom:1px solid #e3e5e6; cursor:pointer; user-select:none; white-space:nowrap; }
th:hover, th.sorted { color:#ED0000; }
td { padding:10px 14px; border-bottom:1px solid #f3f4f6; font-size:13px; }
tr:last-child td { border-bottom:none; }
tr.top-row td { background:#fffde7; }
tr.bottom-row td { background:#f9fafb; }
tr.dormant-row td { background:#fff0f0; }
tr.account-row { cursor:pointer; transition:background .1s; }
tr.account-row:hover td { background:#f3f4f6 !important; }

.badge { display:inline-block; padding:2px 8px; border-radius:2px; font-size:10px; font-weight:700; letter-spacing:.3px; text-transform:uppercase; }
.badge.gold { background:#fac800; color:#111010; }
.badge.red { background:#ED0000; color:#fff; }
.badge.orange { background:#fef3c7; color:#7b341e; border:1px solid #fac800; }
.badge.gray { background:#e3e5e6; color:#364153; }

.consistency-bar { display:flex; align-items:center; gap:6px; }
.bar-track { width:48px; height:5px; background:#e3e5e6; overflow:hidden; }
.bar-fill { height:100%; background:#ED0000; }

.insights { background:#fff; border-radius:2px; border:1px solid #e3e5e6; border-left:3px solid #ED0000; padding:14px 20px; }
.insights-header { display:flex; align-items:center; justify-content:space-between; cursor:pointer; user-select:none; }
.insight-count-badge { display:inline-block; background:#ED0000; color:#fff; border-radius:2px; padding:1px 7px; font-size:10px; font-weight:700; letter-spacing:.5px; margin-left:8px; }
.insights-toggle { font-size:11px; color:#6a7282; transition:transform .2s; display:inline-block; }
.insights-toggle.open { transform:rotate(180deg); }
.insight-list { display:flex; flex-direction:column; gap:6px; margin-top:12px; }
.insight-item { display:flex; align-items:flex-start; gap:10px; padding:9px 12px; font-size:13px; line-height:1.5; }
.insight-item.red { background:#fff0f0; border-left:3px solid #ED0000; }
.insight-item.gold { background:#fffde7; border-left:3px solid #fac800; }
.insight-item.yellow { background:#fffde7; border-left:3px solid #fac800; }
.insight-item.dark { background:#f7f7f7; border-left:3px solid #111010; }
.insight-icon { font-size:14px; flex-shrink:0; margin-top:2px; }

.matrix-wrap { overflow-x:auto; }
.matrix-table { min-width:600px; border-collapse:separate; border-spacing:0; }
.matrix-table th, .matrix-table td { padding:7px 9px; white-space:nowrap; font-size:11px; }
.matrix-table .sticky-col { position:sticky; left:0; z-index:2; background:#fff; min-width:160px; max-width:160px; width:160px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; box-shadow:2px 0 4px rgba(0,0,0,.06); border-right:1px solid #e3e5e6; }
.matrix-table thead .sticky-col { background:#f7f7f7; z-index:3; }
.matrix-table tr.pinned .sticky-col { background:#fff0f0; }
.cell { text-align:center; font-weight:600; font-size:11px; }
.matrix-table tr.pinned td { background:#fff0f0 !important; }
.pin-indicator { display:inline-block; width:8px; height:8px; border-radius:50%; margin-right:5px; vertical-align:middle; }

.chart-wrap { padding:16px 20px; }
.pinned-strip { padding:10px 20px 0; display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-height:38px; }
.pinned-pill { display:flex; align-items:center; gap:5px; padding:3px 10px; border-radius:2px; font-size:10px; font-weight:700; border:1.5px solid; cursor:pointer; text-transform:uppercase; letter-spacing:.4px; }
.pinned-pill:hover { opacity:.75; }
.pinned-empty { font-size:11px; color:#686d71; font-style:italic; }

.viral-thumb { width:48px; height:64px; object-fit:cover; display:block; background:#e3e5e6; border-radius:3px; }
.viral-thumb-placeholder { width:48px; height:64px; background:linear-gradient(135deg,#e3e5e6,#bfc2c4); display:flex; align-items:center; justify-content:center; font-size:18px; border-radius:3px; }
.post-link { color:#ED0000; text-decoration:none; font-weight:700; font-size:12px; text-transform:uppercase; letter-spacing:.3px; }
.post-link:hover { color:#bd0000; text-decoration:underline; }
.caption-text { max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:#686d71; font-size:12px; }

/* TikTok viral post strip (horizontal scroll of portrait post cards) */
.tt-strip { display:flex; gap:14px; padding:16px 20px; overflow-x:auto; overflow-y:hidden; scroll-snap-type:x proximity; }
.tt-strip::-webkit-scrollbar { height:8px; }
.tt-strip::-webkit-scrollbar-thumb { background:#d1d5dc; border-radius:4px; }
.tt-strip::-webkit-scrollbar-thumb:hover { background:#bfc2c4; }
.tt-card { flex:0 0 176px; width:176px; scroll-snap-align:start; background:#fff; border:1px solid #e3e5e6; border-radius:8px; overflow:hidden; display:flex; flex-direction:column; box-shadow:0 1px 4px rgba(0,0,0,.06); transition:box-shadow .15s, transform .15s; }
.tt-card:hover { box-shadow:0 6px 18px rgba(0,0,0,.14); transform:translateY(-2px); }
.tt-head { display:flex; align-items:center; gap:7px; padding:8px 10px 6px; border-bottom:1px solid #f3f4f6; }
.tt-avatar { width:26px; height:26px; border-radius:50%; border:1.5px solid #ED0000; object-fit:cover; flex-shrink:0; background:#e3e5e6; }
.tt-username { font-size:10px; font-weight:700; color:#1e2939; text-decoration:none; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.tt-username:hover { color:#ED0000; }
.tt-thumb-wrap { position:relative; width:100%; aspect-ratio:9/16; background:linear-gradient(135deg,#e3e5e6,#bfc2c4); overflow:hidden; }
.tt-thumb { width:100%; height:100%; object-fit:cover; display:block; }
.tt-thumb-ph { width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:30px; }
.tt-rank { position:absolute; top:6px; left:6px; width:22px; height:22px; background:#ED0000; color:#fff; font-size:11px; font-weight:700; border-radius:50%; display:flex; align-items:center; justify-content:center; box-shadow:0 1px 3px rgba(0,0,0,.3); }
.tt-type-badge { position:absolute; bottom:6px; right:6px; background:rgba(17,16,16,.82); color:#fff; font-size:9px; font-weight:700; padding:2px 7px; border-radius:3px; text-transform:uppercase; letter-spacing:.4px; }
.tt-play { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; pointer-events:none; }
.tt-play svg { width:34px; height:34px; opacity:.85; filter:drop-shadow(0 1px 3px rgba(0,0,0,.5)); }
.tt-stats { display:grid; grid-template-columns:repeat(5,1fr); gap:2px; padding:8px 6px 6px; }
.tt-stat { display:flex; flex-direction:column; align-items:center; gap:1px; }
.tt-stat .tt-ico { font-size:12px; line-height:1; }
.tt-stat .tt-num { font-size:9px; font-weight:700; color:#1e2939; }
.tt-caption { padding:2px 10px 6px; font-size:10px; color:#686d71; line-height:1.4; overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; min-height:30px; }
.tt-foot { padding:6px 10px 9px; margin-top:auto; display:flex; align-items:center; justify-content:space-between; border-top:1px solid #f3f4f6; }
.tt-date { font-size:9px; color:#99a1af; }
.tt-view { font-size:10px; font-weight:700; color:#ED0000; text-decoration:none; text-transform:uppercase; letter-spacing:.3px; }
.tt-view:hover { text-decoration:underline; }

.scroll-wrap { overflow-y:auto; }
.scroll-wrap thead th { position:sticky; top:0; z-index:2; }
.matrix-wrap.scroll-wrap thead th { z-index:4; }
.matrix-wrap.scroll-wrap thead .sticky-col { z-index:5; }
.expand-bar { padding:8px 20px; border-top:1px solid #e3e5e6; background:#f9fafb; }
.expand-btn { width:100%; background:none; border:none; cursor:pointer; font-size:10px; font-weight:700; color:#686d71; padding:4px 0; text-align:center; font-family:Arial,sans-serif; text-transform:uppercase; letter-spacing:.5px; }
.expand-btn:hover { color:#ED0000; }

.modal-backdrop { display:none; position:fixed; inset:0; background:rgba(17,16,16,.65); z-index:1000; align-items:center; justify-content:center; padding:20px; }
.modal-backdrop.open { display:flex; }
.modal-card { background:#fff; border-radius:2px; width:820px; max-width:94vw; max-height:88vh; display:flex; flex-direction:column; box-shadow:0 20px 60px rgba(0,0,0,.35); }
.modal-header { padding:0; border-bottom:1px solid #e3e5e6; display:flex; align-items:stretch; justify-content:space-between; flex-shrink:0; }
.modal-header-inner { padding:16px 20px 14px; border-left:4px solid #ED0000; flex:1; }
.modal-title { font-size:15px; font-weight:700; color:#1e2939; text-transform:uppercase; letter-spacing:.5px; }
.modal-subtitle { font-size:11px; color:#6a7282; margin-top:3px; }
.modal-close { background:#111010; border:none; font-size:20px; cursor:pointer; color:#fff; line-height:1; padding:8px 14px; flex-shrink:0; align-self:stretch; }
.modal-close:hover { background:#ED0000; }
.modal-body { padding:16px 20px; overflow-y:auto; flex:1; }
.modal-stats { display:flex; gap:10px; flex-wrap:wrap; margin-bottom:16px; }
.modal-stat { background:#f7f7f7; border-radius:2px; padding:10px 14px; flex:1; min-width:80px; border:1px solid #e3e5e6; border-top:2px solid #ED0000; }
.modal-stat-label { font-size:10px; color:#6a7282; text-transform:uppercase; font-weight:700; letter-spacing:.5px; }
.modal-stat-value { font-size:18px; font-weight:700; color:#1e2939; margin-top:2px; }
.modal-posts-table { width:100%; border-collapse:collapse; }
.modal-posts-table th { padding:8px 10px; text-align:left; font-size:10px; font-weight:700; color:#686d71; text-transform:uppercase; letter-spacing:.5px; background:#f7f7f7; border-bottom:1px solid #e3e5e6; }
.modal-posts-table td { padding:8px 10px; border-bottom:1px solid #f3f4f6; font-size:12px; vertical-align:middle; }
.modal-thumb { width:40px; height:54px; object-fit:cover; display:block; background:#e3e5e6; border-radius:3px; }
.modal-thumb-placeholder { width:40px; height:54px; background:linear-gradient(135deg,#e3e5e6,#bfc2c4); display:flex; align-items:center; justify-content:center; font-size:16px; border-radius:3px; }

.acct-cell { display:flex; align-items:center; gap:9px; }
.av { border-radius:50%; object-fit:cover; flex-shrink:0; display:block; background:#e3e5e6; }
.av-32 { width:32px; height:32px; } .av-24 { width:24px; height:24px; } .av-56 { width:56px; height:56px; }
.av-wrap { position:relative; flex-shrink:0; }
.av-wrap .av-tt { position:absolute; bottom:-2px; right:-2px; width:16px; height:16px; background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Crect width='24' height='24' rx='6' fill='%23111010'/%3E%3Cpath d='M16.5 6.2c.5.9 1.3 1.6 2.3 1.8v2.1c-.9 0-1.8-.3-2.5-.8v3.9c0 2.2-1.8 3.9-3.9 3.9s-3.9-1.7-3.9-3.9 1.8-3.9 3.9-3.9c.2 0 .4 0 .6.1v2.2c-.2-.1-.4-.1-.6-.1-1 0-1.7.8-1.7 1.7s.8 1.7 1.7 1.7 1.7-.7 1.7-1.7V4.5h2.1c0 .6.1 1.2.3 1.7z' fill='%23ED0000'/%3E%3C/svg%3E") center/cover no-repeat; border-radius:4px; }
.acct-name-link { color:#1e2939; text-decoration:none; font-weight:700; }
.acct-name-link:hover { color:#ED0000; text-decoration:underline; }
.acct-display { font-size:10px; color:#686d71; margin-top:1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:150px; }

@media (max-width:1100px){ .kpi-grid{ grid-template-columns:repeat(3,1fr);} }
@media (max-width:700px){ .kpi-grid{ grid-template-columns:repeat(2,1fr);} .header::before{ width:160px;} }
</style>
</head>
<body>

<div class="header">
  <div class="header-left">
    <div class="mmk-logo-wrap"><img class="mmk-logo-img" src="${LOGO_SRC}" alt="Mitsubishi Motors"></div>
    <div class="header-brand">
      <h1>Mitsubishi Motors Dealer TikTok Dashboard</h1>
      <div class="subtitle">TikTok Performance · ${DATA.accounts.length} Accounts · ${DATA.dataStart} – ${DATA.dataEnd} · ${DATA.totalPosts.toLocaleString()} posts</div>
    </div>
  </div>
  <div class="header-right">
    <div class="header-tagline">"Drive Your Ambition"</div>
    <div class="header-gen">Generated: ${new Date(DATA.generatedAt).toLocaleString('en-US',{dateStyle:'medium',timeStyle:'short'})}</div>
  </div>
</div>

<div class="filter-bar">
  <span class="filter-label">Range</span>
  <div class="btn-group" id="rangeGroup">
    <button class="btn" onclick="setRange(this,'7d')">Last 7D</button>
    <button class="btn active" onclick="setRange(this,'all')">Full Window</button>
  </div>
  <div class="divider"></div>
  <span class="filter-label">Custom</span>
  <input type="date" class="date-input" id="dateFrom" value="${DATA.dataStart}" onchange="if(!_sync)setRange(null,'custom')">
  <span style="color:#6a7282;font-size:12px;">→</span>
  <input type="date" class="date-input" id="dateTo" value="${DATA.dataEnd}" onchange="if(!_sync)setRange(null,'custom')">
  <div class="divider"></div>
  <span class="filter-label">View</span>
  <div class="btn-group" id="granGroup">
    <button class="btn active" onclick="setGran(this,'daily')">Daily</button>
    <button class="btn" onclick="setGran(this,'weekly')">Weekly</button>
  </div>
  <span class="range-badge" id="rangeBadge"></span>
</div>

<div class="main">
  <div class="kpi-grid" id="kpiGrid"></div>

  <div class="card">
    <div class="card-header">
      <div class="section-title"><span class="st-accent">◆</span> Top Viral Posts</div>
      <div class="sort-hint" id="viralHint">Top 20 by total engagement · scroll →</div>
    </div>
    <div class="tt-strip" id="viralStrip"></div>
  </div>

  <div class="insights">
    <div class="insights-header" onclick="toggleInsights()">
      <div class="section-title" style="margin:0;"><span class="st-accent">◆</span> Auto Insights
        <span class="insight-count-badge" id="insightCount">0</span></div>
      <span class="insights-toggle" id="insightToggle">▼</span>
    </div>
    <div class="insight-list" id="insightList" style="display:none;"></div>
  </div>

  <div class="card">
    <div class="card-header">
      <div class="section-title"><span class="st-accent">◆</span> Account Rankings</div>
      <div style="display:flex;align-items:center;gap:12px;">
        <div class="sort-hint">Click column to sort · Click row for drill-down</div>
        <button class="btn" onclick="exportRankingsCSV()" style="white-space:nowrap;">&#8595; Export CSV</button>
      </div>
    </div>
    <div id="rankScroll" class="scroll-wrap" style="max-height:340px;">
      <table id="rankTable"><thead><tr>
        <th onclick="sortRank('#')">#</th><th>Account</th>
        <th onclick="sortRank('fPosts')">Posts ↕</th>
        <th onclick="sortRank('avgViews')">Avg Views ↕</th>
        <th onclick="sortRank('avgLikes')">Avg Likes ↕</th>
        <th onclick="sortRank('avgComments')">Avg Comments ↕</th>
        <th onclick="sortRank('avgSaves')">Avg Saves ↕</th>
        <th onclick="sortRank('avgShares')">Avg Shares ↕</th>
        <th onclick="sortRank('consistency')">Consistency</th>
        <th onclick="sortRank('daysSince')">Last Posted</th>
      </tr></thead><tbody id="rankBody"></tbody></table>
    </div>
    <div class="expand-bar"><button class="expand-btn" id="rankToggleBtn" onclick="toggleRankings()">▼ Show all accounts</button></div>
  </div>

  <div class="card" id="trendSection">
    <div class="card-header">
      <div class="section-title"><span class="st-accent">◆</span> Trend Chart
        <span style="font-size:10px;font-weight:400;color:#686d71;" id="trendModeLabel">· All accounts total</span></div>
      <div class="btn-group" id="trendMetricGroup">
        <button class="btn active" onclick="setTrendMetric(this,'views')">Views</button>
        <button class="btn" onclick="setTrendMetric(this,'likes')">Likes</button>
        <button class="btn" onclick="setTrendMetric(this,'comments')">Comments</button>
        <button class="btn" onclick="setTrendMetric(this,'saves')">Saves</button>
        <button class="btn" onclick="setTrendMetric(this,'shares')">Shares</button>
      </div>
    </div>
    <div id="pinnedStrip" class="pinned-strip"></div>
    <div class="chart-wrap"><canvas id="trendChart" height="90"></canvas></div>
  </div>

  <div class="card">
    <div class="card-header">
      <div class="section-title"><span class="st-accent">◆</span> Performance Matrix
        <span style="font-size:10px;font-weight:400;color:#686d71;">· Click row to pin in trend chart</span></div>
      <div style="display:flex;align-items:center;gap:8px;">
        <div class="btn-group" id="matrixMetricGroup">
          <button class="btn active" onclick="setMatrixMetric(this,'views')">Views</button>
          <button class="btn" onclick="setMatrixMetric(this,'likes')">Likes</button>
          <button class="btn" onclick="setMatrixMetric(this,'comments')">Comments</button>
          <button class="btn" onclick="setMatrixMetric(this,'saves')">Saves</button>
          <button class="btn" onclick="setMatrixMetric(this,'shares')">Shares</button>
        </div>
        <button class="btn" onclick="exportMatrixCSV()" style="white-space:nowrap;">&#8595; Export CSV</button>
      </div>
    </div>
    <div class="matrix-wrap scroll-wrap" id="matrixScroll" style="max-height:380px;">
      <table class="matrix-table"><thead id="matrixHead"></thead><tbody id="matrixBody"></tbody></table>
    </div>
    <div class="expand-bar"><button class="expand-btn" id="matrixToggleBtn" onclick="toggleMatrix()">▼ Show all accounts</button></div>
  </div>

</div>

<div class="modal-backdrop" id="drillModal" onclick="handleModalClick(event)">
  <div class="modal-card" id="drillCard">
    <div class="modal-header">
      <div class="modal-header-inner"><div class="modal-title" id="modalTitle">@account</div><div class="modal-subtitle" id="modalSubtitle"></div></div>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <div class="modal-body" id="modalBody"></div>
  </div>
</div>

<script>
window.__DATA__ = ${JSON.stringify(DATA)};
const D = window.__DATA__;
const COLORS = ['#ED0000','#111010','#fac800','#686d71','#bd0000','#4a5565','#bf000f','#99a1af','#7b341e','#1e2939'];
const typeIcon = { Video:'🎬', Image:'📷' };
const METRICS = D.metrics;
const METRIC_LABEL = { views:'Views', likes:'Likes', comments:'Comments', saves:'Saves', shares:'Shares' };

function avatarSvg(init,size){ const s=size||32; const fs=Math.round(s*.36);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+s+'" height="'+s+'"><rect width="'+s+'" height="'+s+'" rx="'+s+'" fill="#ED0000"/><text x="'+Math.round(s/2)+'" y="'+Math.round(s*.64)+'" text-anchor="middle" font-family="Arial" font-size="'+fs+'" font-weight="700" fill="white">'+init+'</text></svg>';
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg); }
function avatarImg(pic,init,cls,size){ const sz=size||32; const src=pic||avatarSvg(init,sz);
  const err=pic?' onerror="this.onerror=null;this.src=avatarSvg(this.dataset.init,'+sz+')"':'';
  return '<img class="av '+cls+'" src="'+src+'" loading="lazy"'+err+' data-init="'+init+'" alt="">'; }
function acctLink(name,url,inner){ return '<a class="acct-name-link" href="'+url+'" target="_blank" rel="noopener">'+inner+'</a>'; }
function fmt(n){ n=Math.round(n); if(n>=1e6) return (n/1e6).toFixed(1)+'M'; if(n>=1e3) return (n/1e3).toFixed(1)+'K'; return n.toLocaleString(); }

let currentRange='all', currentGran='daily', currentMatrix='views', currentTrend='views';
let sortKey='avgViews', sortDir=-1, pinnedAccounts=[], trendChart=null;
let insightsOpen=false, rankExpanded=false, matrixExpanded=false, _sync=false;

function keysFor(){ return currentGran==='daily'?D.dayKeys:D.weekKeys; }
function labelsFor(){ return currentGran==='daily'?D.days:D.weeks; }
function seriesFor(a){ return currentGran==='daily'?a.daily:a.weekly; }

function getFrom(){ const [y,m,d]=document.getElementById('dateFrom').value.split('-').map(Number); return new Date(Date.UTC(y,m-1,d)); }
function getTo(){ const [y,m,d]=document.getElementById('dateTo').value.split('-').map(Number); return new Date(Date.UTC(y,m-1,d)); }

function getRangeWindow(){
  const end=new Date(D.dataEnd+'T00:00:00Z'), start=new Date(D.dataStart+'T00:00:00Z');
  if(currentRange==='7d') return { from:new Date(end-6*86400000), to:end };
  if(currentRange==='custom') return { from:getFrom(), to:getTo() };
  return { from:start, to:end };
}
function getColIndices(){
  const {from,to}=getRangeWindow(); const keys=keysFor();
  return keys.map((k,i)=>{ const d=new Date(k+'T00:00:00Z'); return (d>=from&&d<=to)?i:-1; }).filter(i=>i>=0);
}
function getPrevColIndices(idx){ if(!idx.length||currentRange==='all') return []; const s=idx.length; return idx.map(i=>i-s).filter(i=>i>=0); }
function visLabels(idx){ const L=labelsFor(); return idx.map(i=>L[i]); }

function acctTotals(a,idx){ const src=seriesFor(a); const t={posts:0,views:0,likes:0,comments:0,saves:0,shares:0};
  idx.forEach(i=>{ const b=src[i]; if(b){ t.posts+=b.posts; t.views+=b.views; t.likes+=b.likes; t.comments+=b.comments; t.saves+=b.saves; t.shares+=b.shares; } }); return t; }
function globalTotals(idx){ const t={posts:0,views:0,likes:0,comments:0,saves:0,shares:0};
  D.accounts.forEach(a=>{ const x=acctTotals(a,idx); METRICS.forEach(m=>t[m]+=x[m]); t.posts+=x.posts; }); return t; }

function computedRankings(idx){
  return D.accounts.map(a=>{ const t=acctTotals(a,idx); const p=t.posts;
    return { ...a, fPosts:p, fViews:t.views, fLikes:t.likes, fComments:t.comments, fSaves:t.saves, fShares:t.shares,
      avgViews:p?t.views/p:0, avgLikes:p?t.likes/p:0, avgComments:p?t.comments/p:0, avgSaves:p?t.saves/p:0, avgShares:p?t.shares/p:0 }; });
}

function localDateStr(d){ return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0'); }
function setRange(btn,val){ currentRange=val;
  document.querySelectorAll('#rangeGroup .btn').forEach(b=>b.classList.remove('active')); if(btn)btn.classList.add('active');
  if(val!=='custom'){ _sync=true; const {from,to}=getRangeWindow(); document.getElementById('dateFrom').value=localDateStr(from); document.getElementById('dateTo').value=localDateStr(to); _sync=false; }
  if(rankExpanded)toggleRankings(); if(matrixExpanded)toggleMatrix(); updateBadge(); renderAll(); }
function setGran(btn,val){ currentGran=val; document.querySelectorAll('#granGroup .btn').forEach(b=>b.classList.remove('active')); btn.classList.add('active'); updateBadge(); renderAll(); }
function updateBadge(){ const idx=getColIndices(); const L=visLabels(idx); const unit=currentGran==='daily'?'days':'weeks';
  document.getElementById('rangeBadge').textContent=L.length?(L[0]+' – '+L[L.length-1]+' · '+L.length+' '+unit):'No data'; }
function toggleRankings(){ rankExpanded=!rankExpanded; document.getElementById('rankScroll').style.maxHeight=rankExpanded?'none':'340px'; document.getElementById('rankToggleBtn').textContent=rankExpanded?'▲ Collapse':'▼ Show all accounts'; }
function toggleMatrix(){ matrixExpanded=!matrixExpanded; document.getElementById('matrixScroll').style.maxHeight=matrixExpanded?'none':'380px'; document.getElementById('matrixToggleBtn').textContent=matrixExpanded?'▲ Collapse':'▼ Show all accounts'; }
function toggleInsights(){ insightsOpen=!insightsOpen; document.getElementById('insightList').style.display=insightsOpen?'flex':'none'; document.getElementById('insightToggle').className='insights-toggle'+(insightsOpen?' open':''); }

function renderKPIs(){
  const idx=getColIndices(), cmp=getPrevColIndices(idx);
  const c=globalTotals(idx), prev=cmp.length?globalTotals(cmp):null;
  const p=c.posts||1;
  const cards=[
    { label:'Avg Views / Post',    val:c.views/p,    prev:prev&&prev.posts?prev.views/prev.posts:null },
    { label:'Avg Likes / Post',    val:c.likes/p,    prev:prev&&prev.posts?prev.likes/prev.posts:null },
    { label:'Avg Comments / Post', val:c.comments/p, prev:prev&&prev.posts?prev.comments/prev.posts:null },
    { label:'Avg Saves / Post',    val:c.saves/p,    prev:prev&&prev.posts?prev.saves/prev.posts:null },
    { label:'Avg Shares / Post',   val:c.shares/p,   prev:prev&&prev.posts?prev.shares/prev.posts:null },
  ];
  function delta(cur,pr){ if(pr===null||pr===0) return ''; const pct=(cur-pr)/pr*100; const cls=pct>=0?'delta-up':'delta-down'; return '<div class="'+cls+'">'+Math.abs(pct).toFixed(1)+'% vs prev</div>'; }
  document.getElementById('kpiGrid').innerHTML = cards.map(k=>
    '<div class="kpi-card"><div class="kpi-label">'+k.label+'</div><div class="kpi-value">'+fmt(k.val)+'</div>'+delta(k.val,k.prev)+'</div>'
  ).join('');
}

function renderInsights(){ document.getElementById('insightCount').textContent=D.insights.length;
  document.getElementById('insightList').innerHTML=D.insights.map(i=>'<div class="insight-item '+i.color+'"><span class="insight-icon">'+i.icon+'</span><span>'+i.text+'</span></div>').join(''); }

function sortRank(key){ if(sortKey===key)sortDir*=-1; else {sortKey=key;sortDir=-1;} renderRankings(); }
function renderRankings(){
  const idx=getColIndices(); let rows=computedRankings(idx);
  rows.sort((a,b)=>{ const av=a[sortKey]??a.daysSince, bv=b[sortKey]??b.daysSince; return (av-bv)*sortDir; });
  const maxCons=Math.max(...D.accounts.map(a=>a.consistency),.01);
  document.getElementById('rankBody').innerHTML=rows.map((a,i)=>{
    const isDorm=a.fPosts===0; const isTop=i<5&&!isDorm; const isBtm=i>=rows.length-5&&!isDorm&&a.fPosts>0;
    const rowCls=isDorm?'dormant-row':isTop?'top-row':isBtm?'bottom-row':'';
    const lastTxt=a.daysSince===0?'Today':a.daysSince===1?'Yesterday':a.daysSince>365?'—':a.daysSince+'d ago';
    const barPct=Math.round(Math.min(a.consistency/maxCons*100,100));
    const av=avatarImg(a.profilePic,a.initials,'av-32',32);
    return '<tr class="account-row '+rowCls+'" data-acct="'+a.name+'" onclick="openModal(this.dataset.acct)">'+
      '<td style="color:#6a7282;font-weight:700;">'+(i+1)+'</td>'+
      '<td><div class="acct-cell">'+av+'<div>'+acctLink(a.name,a.ttUrl,'@'+a.name)+'<div class="acct-display">'+a.displayName+'</div></div></div></td>'+
      '<td>'+a.fPosts.toLocaleString()+'</td>'+
      '<td><strong>'+fmt(a.avgViews)+'</strong></td>'+
      '<td>'+fmt(a.avgLikes)+'</td>'+
      '<td>'+fmt(a.avgComments)+'</td>'+
      '<td>'+fmt(a.avgSaves)+'</td>'+
      '<td>'+fmt(a.avgShares)+'</td>'+
      '<td><div class="consistency-bar"><div class="bar-track"><div class="bar-fill" style="width:'+barPct+'%"></div></div><span style="font-size:11px;color:#6a7282;">'+a.consistency+'/wk</span></div></td>'+
      '<td style="color:'+(isDorm?'#ED0000':'#1e2939')+'">'+lastTxt+'</td></tr>';
  }).join('');
}

function openModal(name){
  const a=D.accounts.find(x=>x.name===name); const idx=getColIndices(); const t=acctTotals(a,idx); const p=t.posts||1;
  document.getElementById('modalTitle').innerHTML='<div style="display:flex;align-items:center;gap:12px;"><div class="av-wrap">'+avatarImg(a.profilePic,a.initials,'av-56',56)+'<span class="av-tt"></span></div><div><div style="font-size:15px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;">'+acctLink(a.name,a.ttUrl,'@'+a.name)+'</div><div style="font-size:11px;color:#6a7282;margin-top:3px;">'+a.displayName+'</div></div></div>';
  document.getElementById('modalSubtitle').textContent=a.posts===0?'No posts in window':'Active · last posted '+(a.daysSince===0?'today':a.daysSince+'d ago');
  const rows=a.topPosts.map(pp=>{
    const thumb=pp.cover?'<img class="modal-thumb" src="'+pp.cover+'" loading="lazy">':'<div class="modal-thumb-placeholder">'+(typeIcon[pp.type]||'🎬')+'</div>';
    return '<tr><td>'+thumb+'</td><td style="color:#6a7282;font-size:11px;">'+pp.date+'</td><td><span class="badge gray">'+pp.type+'</span></td>'+
      '<td><strong>'+fmt(pp.views)+'</strong></td><td>'+fmt(pp.likes)+'</td><td>'+fmt(pp.comments)+'</td><td>'+fmt(pp.saves)+'</td><td>'+fmt(pp.shares)+'</td>'+
      '<td style="max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#6a7282;font-size:11px;" title="'+pp.caption.replace(/"/g,"&quot;")+'">'+pp.caption+'</td>'+
      '<td><a href="'+pp.url+'" target="_blank" class="post-link">View →</a></td></tr>';
  }).join('');
  document.getElementById('modalBody').innerHTML=
    '<div class="modal-stats">'+
    '<div class="modal-stat"><div class="modal-stat-label">Posts</div><div class="modal-stat-value">'+t.posts.toLocaleString()+'</div></div>'+
    '<div class="modal-stat"><div class="modal-stat-label">Avg Views</div><div class="modal-stat-value">'+fmt(t.views/p)+'</div></div>'+
    '<div class="modal-stat"><div class="modal-stat-label">Avg Likes</div><div class="modal-stat-value">'+fmt(t.likes/p)+'</div></div>'+
    '<div class="modal-stat"><div class="modal-stat-label">Avg Comments</div><div class="modal-stat-value">'+fmt(t.comments/p)+'</div></div>'+
    '<div class="modal-stat"><div class="modal-stat-label">Avg Saves</div><div class="modal-stat-value">'+fmt(t.saves/p)+'</div></div>'+
    '<div class="modal-stat"><div class="modal-stat-label">Avg Shares</div><div class="modal-stat-value">'+fmt(t.shares/p)+'</div></div>'+
    '</div>'+
    '<div style="font-size:11px;color:#6a7282;font-weight:700;text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px;">Top Posts</div>'+
    '<table class="modal-posts-table"><thead><tr><th></th><th>Date</th><th>Type</th><th>Views</th><th>Likes</th><th>Comments</th><th>Saves</th><th>Shares</th><th>Caption</th><th></th></tr></thead><tbody>'+(rows||'<tr><td colspan="10" style="text-align:center;color:#6a7282;padding:20px;">No posts</td></tr>')+'</tbody></table>';
  document.getElementById('drillModal').classList.add('open');
}
function closeModal(){ document.getElementById('drillModal').classList.remove('open'); }
function handleModalClick(e){ if(e.target.id==='drillModal')closeModal(); }

function setMatrixMetric(btn,val){ currentMatrix=val; document.querySelectorAll('#matrixMetricGroup .btn').forEach(b=>b.classList.remove('active')); btn.classList.add('active'); renderMatrix(); }
function cellStyle(v,rowMax){ if(v===0) return 'background:#f5f5f5;color:#d1d5dc;'; const p=v/rowMax;
  const r=Math.round(255+(237-255)*p), g=Math.round(255+(0-255)*p), b=Math.round(255+(0-255)*p);
  return 'background:rgb('+r+','+g+','+b+');color:'+(p>.55?'white':'#7b0000')+';'; }
function renderMatrix(){
  const idx=getColIndices(), cols=visLabels(idx);
  document.getElementById('matrixHead').innerHTML='<tr><th class="sticky-col">Account</th>'+cols.map(c=>'<th style="text-align:center">'+c+'</th>').join('')+'</tr>';
  document.getElementById('matrixBody').innerHTML=D.accounts.map(a=>{
    const src=seriesFor(a); const rowVals=idx.map(i=>src[i]?src[i][currentMatrix]:0); const rowMax=Math.max(...rowVals,1);
    const pin=pinnedAccounts.indexOf(a.name); const isPin=pin!==-1; const color=isPin?COLORS[pin%COLORS.length]:null;
    const dot=isPin?'<span class="pin-indicator" style="background:'+color+'"></span>':'<span class="pin-indicator" style="background:transparent;border:1.5px solid #d1d5dc"></span>';
    const av=avatarImg(a.profilePic,a.initials,'av-24',24);
    return '<tr class="'+(isPin?'pinned':'')+'" data-acct="'+a.name+'" onclick="togglePin(this.dataset.acct)" style="cursor:pointer;">'+
      '<td class="sticky-col" style="'+(isPin?'border-left:3px solid '+color+';font-weight:700;':'')+'"><div class="acct-cell">'+dot+av+'<span style="overflow:hidden;text-overflow:ellipsis;">'+acctLink(a.name,a.ttUrl,'@'+a.name)+'</span></div></td>'+
      rowVals.map(v=>'<td class="cell" style="'+cellStyle(v,rowMax)+'">'+(v>0?fmt(v):'–')+'</td>').join('')+'</tr>';
  }).join('');
}
function togglePin(name){ const i=pinnedAccounts.indexOf(name); if(i!==-1)pinnedAccounts.splice(i,1); else pinnedAccounts.push(name); renderMatrix(); renderPinnedStrip(); renderTrend(); }
function renderPinnedStrip(){
  const strip=document.getElementById('pinnedStrip'), label=document.getElementById('trendModeLabel');
  if(!pinnedAccounts.length){ strip.innerHTML='<span class="pinned-empty">Showing total across all accounts · Click a matrix row to compare individual accounts</span>'; label.textContent='· All accounts total'; return; }
  label.textContent='· '+pinnedAccounts.length+' account'+(pinnedAccounts.length>1?'s':'')+' pinned';
  strip.innerHTML='<span style="font-size:11px;color:#6a7282;font-weight:700;">PINNED:</span> '+pinnedAccounts.map((n,i)=>{ const c=COLORS[i%COLORS.length];
    return '<span class="pinned-pill" style="color:'+c+';border-color:'+c+'30;background:'+c+'12" data-acct="'+n+'" onclick="togglePin(this.dataset.acct)"><span style="width:8px;height:8px;border-radius:50%;background:'+c+';display:inline-block;margin-right:4px;"></span>@'+n+' <span style="opacity:.5;margin-left:4px;">✕</span></span>'; }).join('')+
    ' <span style="font-size:11px;color:#6a7282;cursor:pointer;text-decoration:underline;" onclick="pinnedAccounts=[];renderMatrix();renderPinnedStrip();renderTrend();">clear all</span>';
}
function setTrendMetric(btn,val){ currentTrend=val; document.querySelectorAll('#trendMetricGroup .btn').forEach(b=>b.classList.remove('active')); btn.classList.add('active'); renderTrend(); }
function renderTrend(){
  const idx=getColIndices(), cols=visLabels(idx); let datasets;
  if(!pinnedAccounts.length){
    const data=idx.map(j=>D.accounts.reduce((s,a)=>{ const b=seriesFor(a)[j]||{}; return s+(b[currentTrend]||0); },0));
    datasets=[{ label:'All Accounts · '+METRIC_LABEL[currentTrend], data, borderColor:'#ED0000', backgroundColor:'#ED000015', borderWidth:2.5, pointRadius:3, pointHoverRadius:6, tension:.35, fill:false }];
  } else {
    datasets=pinnedAccounts.map((n,i)=>{ const a=D.accounts.find(x=>x.name===n); const data=idx.map(j=>{ const b=seriesFor(a)[j]||{}; return b[currentTrend]||0; }); const c=COLORS[i%COLORS.length];
      return { label:'@'+n, data, borderColor:c, backgroundColor:c+'15', borderWidth:2.5, pointRadius:4, pointHoverRadius:6, tension:.35, fill:false }; });
  }
  if(trendChart)trendChart.destroy();
  trendChart=new Chart(document.getElementById('trendChart'),{ type:'line', data:{ labels:cols, datasets },
    options:{ responsive:true, plugins:{ legend:{ position:'bottom', labels:{ font:{size:11}, boxWidth:12, padding:14 } }, tooltip:{ mode:'index', intersect:false } },
      scales:{ x:{ grid:{display:false}, ticks:{ font:{size:11}, maxTicksLimit:14 } }, y:{ beginAtZero:true, ticks:{ font:{size:11}, callback:v=>fmt(v) } } },
      interaction:{ mode:'nearest', axis:'x', intersect:false }, animation:{ duration:200 } } });
}

function renderViral(){
  const {from,to}=getRangeWindow();
  const filtered=D.viral.filter(p=>{ const d=new Date(p.timestamp); return d>=from&&d<=to; }).sort((a,b)=>(b.views+b.likes+b.comments+b.saves+b.shares)-(a.views+a.likes+a.comments+a.saves+a.shares));
  document.getElementById('viralHint').textContent=filtered.length+' posts · sorted by total engagement · scroll →';
  const playIco='<div class="tt-play"><svg viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z"/></svg></div>';
  document.getElementById('viralStrip').innerHTML=filtered.length?filtered.map((p,i)=>{
    const a=D.accounts.find(x=>x.name===p.account);
    const url=a?a.ttUrl:'https://www.tiktok.com/@'+p.account;
    const av=a&&a.profilePic?'<img class="tt-avatar" src="'+a.profilePic+'" loading="lazy" onerror="this.onerror=null;this.src=avatarSvg(\\''+((a?a.initials:'?'))+'\\',26)">':'<img class="tt-avatar" src="'+avatarSvg(a?a.initials:'?',26)+'">';
    const thumb=p.cover
      ? '<img class="tt-thumb" src="'+p.cover+'" loading="lazy">'+(p.type==='Video'?playIco:'')
      : '<div class="tt-thumb-ph">'+(typeIcon[p.type]||'🎬')+'</div>';
    const stat=(ico,n)=>'<div class="tt-stat"><span class="tt-ico">'+ico+'</span><span class="tt-num">'+fmt(n)+'</span></div>';
    return '<div class="tt-card">'+
      '<div class="tt-head">'+av+'<a class="tt-username" href="'+url+'" target="_blank" rel="noopener">@'+p.account+'</a></div>'+
      '<div class="tt-thumb-wrap">'+thumb+'<div class="tt-rank">'+(i+1)+'</div><div class="tt-type-badge">'+p.type+'</div></div>'+
      '<div class="tt-stats">'+stat('👁',p.views)+stat('❤️',p.likes)+stat('💬',p.comments)+stat('🔖',p.saves)+stat('↗️',p.shares)+'</div>'+
      '<div class="tt-caption" title="'+p.caption.replace(/"/g,'&quot;')+'">'+(p.caption||'—')+'</div>'+
      '<div class="tt-foot"><span class="tt-date">'+p.date+'</span><a class="tt-view" href="'+p.url+'" target="_blank" rel="noopener">View →</a></div>'+
    '</div>';
  }).join(''):'<div style="padding:28px;color:#6a7282;text-align:center;width:100%;">No posts in selected range</div>';
}

function exportMatrixCSV(){
  const idx=getColIndices(), cols=visLabels(idx), period=cols.length?cols[0]+'–'+cols[cols.length-1]:'all';
  const csv=[['Account',...cols].join(',')];
  D.accounts.forEach(a=>{ const src=seriesFor(a); csv.push(['"'+a.name+'"',...idx.map(i=>src[i]?src[i][currentMatrix]:0)].join(',')); });
  dl(csv.join('\\n'),'tiktok-matrix-'+currentMatrix+'-'+period.replace(/\\s/g,'')+'.csv');
}
function exportRankingsCSV(){
  const idx=getColIndices(); let rows=computedRankings(idx);
  rows.sort((a,b)=>{ const av=a[sortKey]??a.daysSince, bv=b[sortKey]??b.daysSince; return (av-bv)*sortDir; });
  const csv=[['Rank','Account','Display Name','Posts','Avg Views','Avg Likes','Avg Comments','Avg Saves','Avg Shares','Consistency','Last Posted (d)'].join(',')];
  rows.forEach((a,i)=>csv.push([i+1,'"'+a.name+'"','"'+a.displayName.replace(/"/g,'""')+'"',a.fPosts,Math.round(a.avgViews),Math.round(a.avgLikes),Math.round(a.avgComments),Math.round(a.avgSaves),Math.round(a.avgShares),a.consistency,a.daysSince].join(',')));
  dl(csv.join('\\n'),'tiktok-rankings.csv');
}
function dl(text,name){ const b=new Blob([text],{type:'text/csv'}); const u=URL.createObjectURL(b); const l=document.createElement('a'); l.href=u; l.download=name; l.click(); URL.revokeObjectURL(u); }

function renderAll(){ renderKPIs(); renderInsights(); renderRankings(); renderMatrix(); renderPinnedStrip(); renderTrend(); renderViral(); }
updateBadge(); renderAll();
<\/script>
</body>
</html>`;
}
