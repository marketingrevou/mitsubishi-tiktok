// Rebuild every locale from an already-generated dashboard.
//
// generate-dashboard.js needs raw-posts.json (produced by `npm run scrape`, and
// gitignored). When you only want to re-render the existing numbers — after a
// copy change, a new locale, or a template tweak — this script reads the DATA
// snapshot embedded in dashboard.html and re-emits every file in LOCALES.
//
//   node relocalize.js [source.html]

const fs   = require('fs');
const path = require('path');
const { LOCALES } = require('./i18n');
const { writeAll } = require('./dashboard-template');

const SRC = path.resolve(__dirname, process.argv[2] || LOCALES.en.out);

const html   = fs.readFileSync(SRC, 'utf8');
const marker = 'window.__DATA__ = ';
const start  = html.indexOf(marker);
if (start === -1) throw new Error(`No embedded __DATA__ snapshot found in ${SRC}`);
const end = html.indexOf(';\nwindow.__T__', start) !== -1
  ? html.indexOf(';\nwindow.__T__', start)
  : html.indexOf(';\nconst D = window.__DATA__;', start);
if (end === -1) throw new Error(`Could not find the end of the __DATA__ snapshot in ${SRC}`);

const snapshot = JSON.parse(html.slice(start + marker.length, end));

// Labels and insights are locale-specific and get rebuilt; everything else is
// carried over untouched.
const BASE = {
  accounts:     snapshot.accounts,
  dayKeys:      snapshot.dayKeys,
  weekKeys:     snapshot.weekKeys,
  viral:        snapshot.viral,
  contentTypes: snapshot.contentTypes,
  generatedAt:  snapshot.generatedAt,
  dataStart:    snapshot.dataStart,
  dataEnd:      snapshot.dataEnd,
  totalPosts:   snapshot.totalPosts,
  metrics:      snapshot.metrics,
};

console.log(`Relocalizing from ${path.basename(SRC)} (${BASE.totalPosts} posts · scraped ${BASE.dataStart} → ${BASE.dataEnd})`);
writeAll(BASE);
