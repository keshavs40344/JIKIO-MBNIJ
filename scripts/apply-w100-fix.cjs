const fs = require('fs');

let css = fs.readFileSync('public/app.css', 'utf8');

const w100Fix = `
/* Global Utility & Button Full Width Sizing */
.w-100,
.btn.w-100,
a.btn.w-100 {
  display: flex !important;
  width: 100% !important;
  max-width: 100% !important;
  box-sizing: border-box !important;
  align-items: center;
  justify-content: center;
  text-align: center;
}
`;

if (!css.includes('Global Utility & Button Full Width Sizing')) {
  css += '\n' + w100Fix;
  fs.writeFileSync('public/app.css', css, 'utf8');
  console.log('Appended w-100 fix to public/app.css');
}
