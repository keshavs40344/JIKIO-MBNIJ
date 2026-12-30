const fs = require('fs');
let css = fs.readFileSync('public/app.css', 'utf8');

const mobileContainerFix = `
/* Mobile Vertical Centering & Indicators Clearance */
@media (max-width: 768px) {
  .campaign-slide__container {
    align-items: center !important;
    justify-content: flex-start !important;
    padding: 24px 24px 54px !important;
  }
}
@media (max-width: 480px) {
  .campaign-slide__container {
    align-items: center !important;
    justify-content: flex-start !important;
    padding: 18px 16px 52px !important;
  }
  .carousel-controls-cluster {
    bottom: 12px !important;
    z-index: 10 !important;
  }
}
`;

css += mobileContainerFix;
fs.writeFileSync('public/app.css', css, 'utf8');
console.log('Appended mobileContainerFix to public/app.css');
