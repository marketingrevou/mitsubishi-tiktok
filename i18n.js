// ── Locale tables ─────────────────────────────────────────────────────────────
// One entry per generated dashboard. `out` is the file written to the repo root;
// vercel.json maps a URL path to it (/ → dashboard.html, /id → dashboard-id.html).
//
// Every user-visible string lives here. Placeholders are {braces} and are filled
// by fill() below — the same helper runs server-side (template) and client-side
// (the locale table is embedded as window.__T__).

const LOCALES = {
  en: {
    code: 'en',
    out: 'dashboard.html',
    path: '/',
    htmlLang: 'en',
    dateLocale: 'en-US',
    numLocale: 'en-US',
    decSep: '.',
    unitK: 'K',
    unitM: 'M',

    // header
    title:     'Mitsubishi Motors Dealer TikTok Dashboard',
    subtitle:  'TikTok Performance · {accounts} Accounts · {start} – {end} · {posts} posts',
    tagline:   'Drive Your Ambition',
    generated: 'Generated: {ts}',

    // filter bar
    range: 'Range', last7d: 'Last 7D', fullWindow: 'Full Window',
    custom: 'Custom', view: 'View', daily: 'Daily', weekly: 'Weekly',
    badgeNoData: 'No data', unitDays: 'days', unitWeeks: 'weeks',

    // metric names
    metric: { views:'Views', likes:'Likes', comments:'Comments', saves:'Saves', shares:'Shares' },
    type:   { Video:'Video', Image:'Image' },

    // KPI cards
    kpiAvg:  'Avg {metric} / Post',
    deltaVs: '{pct}% vs prev',

    // viral strip
    viralTitle:    'Top Viral Posts',
    viralHintInit: 'Top 20 by total engagement · scroll →',
    viralHint:     '{n} posts · sorted by total engagement · scroll →',
    noPostsRange:  'No posts in selected range',

    // insights
    insightsTitle: 'Auto Insights',
    insDormant: '<strong>{n} account{s}</strong> posted nothing in this window',
    insTop:     '<strong>Top performer:</strong> @{name} — avg <strong>{v} engagement/post</strong>',
    insActive:  '<strong>Most active:</strong> @{name} with <strong>{n} posts</strong> in {days} days',
    insContent: '<strong>Content insight:</strong> Videos get <strong>{r}×</strong> the engagement of photo posts on average',
    insReach:   '<strong>Total reach:</strong> {views} views across {posts} posts',

    // rankings
    rankTitle: 'Account Rankings',
    rankHint:  'Click column to sort · Click row for drill-down',
    exportCsv: 'Export CSV',
    thAccount: 'Account', thPosts: 'Posts', thConsistency: 'Consistency', thLastPosted: 'Last Posted',
    avgOf:     'Avg {metric}',
    showAll:   '▼ Show all accounts', collapse: '▲ Collapse',
    today: 'Today', yesterday: 'Yesterday', daysAgo: '{n}d ago', never: '—', perWeek: '/wk',

    // trend + matrix
    trendTitle:  'Trend Chart',
    trendAll:    '· All accounts total',
    trendPinned: '· {n} account{s} pinned',
    allAccounts: 'All Accounts',
    matrixTitle: 'Performance Matrix',
    matrixHint:  '· Click row to pin in trend chart',
    pinnedEmpty: 'Showing total across all accounts · Click a matrix row to compare individual accounts',
    pinnedLabel: 'PINNED:', clearAll: 'clear all',

    // drill-down modal
    modalNoPosts: 'No posts in window',
    modalActive:  'Active · last posted {when}',
    whenToday:    'today',
    postsLabel:   'Posts',
    topPosts:     'Top Posts',
    thDate: 'Date', thType: 'Type', thCaption: 'Caption',
    viewLink: 'View →', noPosts: 'No posts',

    // CSV export headers
    csvRank: 'Rank', csvDisplayName: 'Display Name', csvLastPosted: 'Last Posted (d)',
  },

  id: {
    code: 'id',
    out: 'dashboard-id.html',
    path: '/id',
    htmlLang: 'id',
    dateLocale: 'id-ID',
    numLocale: 'id-ID',
    decSep: ',',
    unitK: ' rb',
    unitM: ' jt',

    title:     'Dasbor TikTok Dealer Mitsubishi Motors',
    subtitle:  'Performa TikTok · {accounts} Akun · {start} – {end} · {posts} postingan',
    tagline:   'Drive Your Ambition',
    generated: 'Dibuat: {ts}',

    range: 'Rentang', last7d: '7 Hari Terakhir', fullWindow: 'Seluruh Periode',
    custom: 'Kustom', view: 'Tampilan', daily: 'Harian', weekly: 'Mingguan',
    badgeNoData: 'Tidak ada data', unitDays: 'hari', unitWeeks: 'minggu',

    // Metric names stay in English — that is how Indonesian social teams refer to them.
    metric: { views:'Views', likes:'Likes', comments:'Comments', saves:'Saves', shares:'Shares' },
    type:   { Video:'Video', Image:'Foto' },

    kpiAvg:  'Rata-rata {metric} / Post',
    deltaVs: '{pct}% vs periode sblmnya',

    viralTitle:    'Postingan Paling Viral',
    viralHintInit: '20 teratas berdasarkan total engagement · geser →',
    viralHint:     '{n} postingan · diurutkan berdasarkan total engagement · geser →',
    noPostsRange:  'Tidak ada postingan pada rentang yang dipilih',

    insightsTitle: 'Insight Otomatis',
    insDormant: '<strong>{n} akun</strong> tidak memposting apa pun pada periode ini',
    insTop:     '<strong>Performa terbaik:</strong> @{name} — rata-rata <strong>{v} engagement/postingan</strong>',
    insActive:  '<strong>Paling aktif:</strong> @{name} dengan <strong>{n} postingan</strong> dalam {days} hari',
    insContent: '<strong>Insight konten:</strong> Video meraih <strong>{r}×</strong> engagement dibanding postingan foto secara rata-rata',
    insReach:   '<strong>Total jangkauan:</strong> {views} views dari {posts} postingan',

    rankTitle: 'Peringkat Akun',
    rankHint:  'Klik kolom untuk mengurutkan · Klik baris untuk detail',
    exportCsv: 'Ekspor CSV',
    thAccount: 'Akun', thPosts: 'Postingan', thConsistency: 'Konsistensi', thLastPosted: 'Terakhir Posting',
    avgOf:     'Rata-rata {metric}',
    showAll:   '▼ Tampilkan semua akun', collapse: '▲ Ciutkan',
    today: 'Hari ini', yesterday: 'Kemarin', daysAgo: '{n} hr lalu', never: '—', perWeek: '/mgg',

    trendTitle:  'Grafik Tren',
    trendAll:    '· Total seluruh akun',
    trendPinned: '· {n} akun disematkan',
    allAccounts: 'Seluruh Akun',
    matrixTitle: 'Matriks Performa',
    matrixHint:  '· Klik baris untuk menyematkan di grafik tren',
    pinnedEmpty: 'Menampilkan total seluruh akun · Klik baris matriks untuk membandingkan akun',
    pinnedLabel: 'DISEMATKAN:', clearAll: 'hapus semua',

    modalNoPosts: 'Tidak ada postingan pada periode ini',
    modalActive:  'Aktif · terakhir posting {when}',
    whenToday:    'hari ini',
    postsLabel:   'Postingan',
    topPosts:     'Postingan Teratas',
    thDate: 'Tanggal', thType: 'Tipe', thCaption: 'Keterangan',
    viewLink: 'Lihat →', noPosts: 'Tidak ada postingan',

    csvRank: 'Peringkat', csvDisplayName: 'Nama Tampilan', csvLastPosted: 'Terakhir Posting (hr)',
  },
};

// fill('Avg {metric} / Post', {metric:'Views'}) → 'Avg Views / Post'
function fill(str, vars) {
  return String(str).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? vars[k] : m));
}

module.exports = { LOCALES, fill };
