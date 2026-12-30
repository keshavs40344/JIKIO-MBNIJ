const fs = require('fs');
const html = fs.readFileSync('public/index.html', 'utf8');
const lines = html.split('\n');
lines.forEach((l, i) => {
  if (i < 250 && (l.includes('<header') || l.includes('nav') || l.includes('brand') || l.includes('utility'))) {
    console.log(`${i+1}: ${l.trim().slice(0, 100)}`);
  }
});
