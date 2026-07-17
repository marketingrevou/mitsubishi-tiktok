require("dotenv").config();
const { ApifyClient } = require("apify-client");
const fs = require("fs");
const path = require("path");
const https = require("https");
const sharp = require("sharp");

// ── Config ────────────────────────────────────────────────────────────────────
const APIFY_TOKEN = process.env.APIFY_TOKEN;
const DRY_RUN = process.argv.includes("--dry-run");

// Cost guardrails: only pull the last N days, and cap results per profile.
const DAYS_BACK        = 14;
const RESULTS_PER_PAGE = 30; // hard per-profile cap so a huge history can't blow the budget

// ── Account list ──────────────────────────────────────────────────────────────
// Final pool: accounts confirmed to post recently (from the first scrape) +
// live handles harvested from TikTok hashtag search (guaranteed active). All
// Indonesian Mitsubishi dealer/sales accounts.
const RAW_ACCOUNTS = [
  // Confirmed recent posters (first scrape)
  "mitsubishimotorsid",
  "salesmitsubishifyp",
  "diahayukusumawardanii",
  "mitsubishi_bosowa",
  "mitsubishi_jateng",
  "salesmitsubishimotors",
  "mitsubishi_dealer_kediri",
  "dealermitsubishisolo",
  "mitsubishi_palembang_1",
  // Discovered via hashtag search (live, high-follower Indonesian dealer/sales)
  "lufiaprilmitsubishi",
  "dewi76bundaalif_2002",
  "didik_mitsubishimadiun",
  "salesmitsubishi69",
  "rsydsi",
  "salesmitsubishi.tangsel",
  "dodik.sunstarmotorblitar",
  "mitsubishimalang_id",
  "salesmitsubishi.sub",
  "hargamitsubishikediri",
  "rizki.mitsubishijakarta",
  "salescanter",
  "mitsubishikalselteng",
  "dealermitsubishikaltara",
  "salesmobilkediri",
  "mitsubishi_n.a.d.co.id",
  "ika_rizkiagustina.mamika",
  "dealer_mitsubishi_batam",
  "zidni.mitsubishi",
  "dvn.putri",
  "sunstarmotorkudus",
  "anggiakumoo",
  "mitsubishi.cibinongbogor",
  "ronalmitsubishi",
  "mitsubishilautanberlian",
];

const ACCOUNTS = RAW_ACCOUNTS.map((u) => ({
  username: u.toLowerCase(),
  url: `https://www.tiktok.com/@${u}`,
}));

// ── Image download → base64 (so images always render in the self-contained HTML) ─
const IMG_CACHE_FILE = path.join(__dirname, "image-cache.json");

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        timeout: 15000,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36",
          Referer: "https://www.tiktok.com/",
        },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return resolve(httpGet(res.headers.location));
        }
        const chunks = [];
        res.on("data", (d) => chunks.push(d));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            body: Buffer.concat(chunks),
            type: res.headers["content-type"] || "",
          })
        );
      }
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("timeout"));
    });
  });
}

// Download + downscale to a small JPEG data URL so the self-contained HTML stays lean.
// kind: "cover" (portrait thumb) or "avatar" (small square).
async function toDataUrl(url, cache, kind) {
  if (!url) return null;
  const ck = (kind || "") + "|" + url;
  if (cache[ck] !== undefined) return cache[ck]; // null (failed) or a data URL
  try {
    const img = await httpGet(url);
    if (img.status !== 200 || !img.body.length) throw new Error(`HTTP ${img.status}`);
    const resized =
      kind === "avatar"
        ? sharp(img.body).resize(72, 72, { fit: "cover" }).jpeg({ quality: 72 })
        : sharp(img.body).resize(180, 240, { fit: "cover" }).jpeg({ quality: 68 });
    const buf = await resized.toBuffer();
    const dataUrl = "data:image/jpeg;base64," + buf.toString("base64");
    cache[ck] = dataUrl;
    return dataUrl;
  } catch (e) {
    cache[ck] = null; // remember the failure so we don't retry every run
    return null;
  }
}

// ── Normalize one raw TikTok post into our compact record ──────────────────────
function normalize(post, account) {
  const author = post.authorMeta || {};
  const vmeta = post.videoMeta || {};
  return {
    id: post.id,
    _account: account,
    type: post.isSlideshow ? "Image" : "Video",
    url: post.webVideoUrl || post.postPage || "",
    caption: (post.text || "").slice(0, 200),
    timestamp: post.createTimeISO || (post.createTime ? new Date(post.createTime * 1000).toISOString() : null),
    playCount: post.playCount || 0,
    diggCount: post.diggCount || 0,
    commentCount: post.commentCount || 0,
    collectCount: post.collectCount || 0,
    shareCount: post.shareCount || 0,
    coverUrl: vmeta.coverUrl || vmeta.originalCoverUrl || "",
    ownerFullName: author.nickName || account,
    ownerUsername: author.name || account,
    ownerId: author.id || "",
    authorAvatar: author.avatar || "",
  };
}

// ── Scrape one profile ─────────────────────────────────────────────────────────
async function scrapeAccount(client, account) {
  console.log(`  Scraping @${account.username} …`);
  const run = await client.actor("clockworks/tiktok-scraper").call({
    profiles: [account.username],
    resultsPerPage: RESULTS_PER_PAGE,
    oldestPostDateUnified: `${DAYS_BACK} days`,
    shouldDownloadVideos: false,
    shouldDownloadCovers: false,
    shouldDownloadSubtitles: false,
    shouldDownloadSlideshowImages: false,
  });
  const { items } = await client.dataset(run.defaultDatasetId).listItems();
  // The actor may emit an "error" record for dead/private profiles — filter those out.
  return items.filter((p) => p && (p.id || p.webVideoUrl));
}

// ── Main ───────────────────────────────────────────────────────────────────────
async function main() {
  console.log(`\n🎵  Mitsubishi TikTok Scraper`);
  console.log(`   Window: last ${DAYS_BACK} days · cap ${RESULTS_PER_PAGE}/profile`);
  console.log(`   Accounts: ${ACCOUNTS.length}\n`);

  if (DRY_RUN) {
    console.log("⚠️  DRY RUN — listing accounts only, no API calls.\n");
    ACCOUNTS.forEach((a) => console.log(`   • ${a.url}`));
    return;
  }

  if (!APIFY_TOKEN) {
    console.error(
      "\n❌  APIFY_TOKEN not set.\n" +
        "   Create a .env file:  APIFY_TOKEN=apify_api_xxxx\n"
    );
    process.exit(1);
  }

  const client = new ApifyClient({ token: APIFY_TOKEN });
  const allPosts = [];
  const summary = [];

  for (const account of ACCOUNTS) {
    try {
      const posts = await scrapeAccount(client, account);
      const norm = posts.map((p) => normalize(p, account.username));
      allPosts.push(...norm);
      summary.push({ account: account.username, posts: norm.length });
      console.log(`     → ${norm.length} posts`);
    } catch (err) {
      console.warn(`  ⚠️  Failed @${account.username}: ${err.message}`);
      summary.push({ account: account.username, posts: 0, error: err.message });
    }
  }

  // ── Embed images (avatars + post covers) as base64 ──────────────────────────
  console.log(`\n🖼️   Embedding images (avatars + covers) as base64…`);
  let imgCache = {};
  if (fs.existsSync(IMG_CACHE_FILE)) {
    try { imgCache = JSON.parse(fs.readFileSync(IMG_CACHE_FILE, "utf8")); } catch {}
  }

  // One avatar per account (from that account's most-recent post)
  const avatarByAccount = {};
  for (const p of allPosts) {
    if (!avatarByAccount[p._account] && p.authorAvatar) avatarByAccount[p._account] = p.authorAvatar;
  }
  for (const acct of Object.keys(avatarByAccount)) {
    const dataUrl = await toDataUrl(avatarByAccount[acct], imgCache, "avatar");
    for (const p of allPosts) if (p._account === acct) p.avatarData = dataUrl;
  }

  // Cover thumbnails only for the top posts (by total engagement) to keep HTML size sane
  const engagement = (p) =>
    p.playCount + p.diggCount + p.commentCount + p.collectCount + p.shareCount;
  const topForThumbs = [...allPosts].sort((a, b) => engagement(b) - engagement(a)).slice(0, 120);
  let embedded = 0;
  for (const p of topForThumbs) {
    const dataUrl = await toDataUrl(p.coverUrl, imgCache, "cover");
    if (dataUrl) { p.coverData = dataUrl; embedded++; }
  }

  fs.writeFileSync(IMG_CACHE_FILE, JSON.stringify(imgCache));

  // ── Save ────────────────────────────────────────────────────────────────────
  fs.writeFileSync(path.join(__dirname, "raw-posts.json"), JSON.stringify(allPosts, null, 2));

  // ── Report ──────────────────────────────────────────────────────────────────
  console.log(`\n💾  raw-posts.json saved (${allPosts.length} posts)`);
  console.log(`    ${embedded} cover thumbnails + ${Object.keys(avatarByAccount).length} avatars embedded\n`);
  console.log("📊  Per-account:");
  summary
    .sort((a, b) => b.posts - a.posts)
    .forEach((s) =>
      console.log(`    ${s.posts.toString().padStart(3)}  @${s.account}${s.error ? "  ⚠️ " + s.error : s.posts === 0 ? "  (no posts in window / not found)" : ""}`)
    );
}

main().catch((err) => {
  console.error("Fatal:", err.message);
  process.exit(1);
});
