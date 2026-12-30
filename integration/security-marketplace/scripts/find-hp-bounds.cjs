const fs = require('fs');
const html = fs.readFileSync('public/index.html', 'utf8');
const lines = html.split('\n');
console.log('Homepage starts at line:', lines.findIndex(l => l.includes('id="view-home"')) + 1);
console.log('Homepage ends before line:', lines.findIndex(l => l.includes('id="view-shop"')) + 1);
