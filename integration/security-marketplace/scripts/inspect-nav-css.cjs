const fs = require('fs');
const css = fs.readFileSync('public/app.css', 'utf8');
const lines = css.split('\n');
lines.forEach((l, i) => {
  if (l.includes('.site-header') || l.includes('.primary-nav') || l.includes('.nav-menu-list') || l.includes('.nav-link') || l.includes('.nav-item')) {
    console.log(`${i+1}: ${l.trim().slice(0, 100)}`);
  }
});
