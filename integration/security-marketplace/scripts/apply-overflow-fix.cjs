const fs = require('fs');

let css = fs.readFileSync('public/app.css', 'utf8');

const fix = `
/* Global Inactive Page View & Hero Overflow Prevention */
.page-view:not(.active),
.portal-view:not(.active) {
  display: none !important;
}

.campaign-hero-modern,
.campaign-hero-slider,
.campaign-slide {
  overflow: hidden !important;
  max-width: 100vw;
}
`;

if (!css.includes('Global Inactive Page View & Hero Overflow Prevention')) {
  css += '\n' + fix;
  fs.writeFileSync('public/app.css', css, 'utf8');
  console.log('Appended overflow fix to public/app.css');
}
