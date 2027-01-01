const fs = require('fs');
const html = fs.readFileSync('public/index.html', 'utf8');
const lines = html.split('\n');
lines.forEach((l, idx) => {
  if (l.includes('<section') || l.includes('id="hero-trust-bar"') || l.includes('id="view-home"') || l.includes('id="view-shop"')) {
    console.log(`${idx + 1}: ${l.trim()}`);
  }
});
