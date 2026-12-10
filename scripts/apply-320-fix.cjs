const fs = require('fs');

let css = fs.readFileSync('public/app.css', 'utf8');

const mobileFitFix = `
/* 320px Clean Viewport Strict Safeguards */
.product-card-pricing {
  flex-wrap: wrap !important;
  gap: 4px 6px !important;
}

@media (max-width: 768px) {
  .campaign-carousel,
  .campaign-carousel__viewport,
  .campaign-carousel__track,
  .campaign-slide {
    overflow: hidden !important;
    max-width: 100vw !important;
  }
  .campaign-slide,
  .campaign-slide.active,
  .campaign-slide__img,
  .campaign-slide.active .campaign-slide__img {
    transform: none !important;
  }
}
`;

if (!css.includes('320px Clean Viewport Strict Safeguards')) {
  css += '\n' + mobileFitFix;
  fs.writeFileSync('public/app.css', css, 'utf8');
  console.log('Appended 320px Clean Viewport Strict Safeguards to public/app.css');
}
