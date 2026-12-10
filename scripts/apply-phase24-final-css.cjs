const fs = require('fs');

let css = fs.readFileSync('public/app.css', 'utf8');

const toolbarAndSortStyles = `
/* Discovery Toolbar with Sort Dropdown */
.discovery-toolbar-container {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 0 auto clamp(20px, 2.5vw, 32px) auto;
  max-width: 1440px;
}

.discovery-sort-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.discovery-sort-label {
  font-family: var(--font-sans);
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--color-ink-muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.discovery-sort-select {
  font-family: var(--font-sans);
  font-size: 0.80rem;
  font-weight: 600;
  color: #171513;
  background: #FFFFFF;
  border: 1px solid var(--color-border);
  border-radius: 20px;
  padding: 6px 14px;
  cursor: pointer;
  outline: none;
  transition: border-color 0.2s ease;
}

.discovery-sort-select:hover,
.discovery-sort-select:focus {
  border-color: #852229;
}

/* Section 5: Made for Every Celebration (4-card balanced grid) */
.celebration-section {
  background: #FFFFFF;
  border-bottom: 1px solid rgba(197, 160, 89, 0.15);
}

.celebration-section .occasion-cards-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: clamp(14px, 1.8vw, 24px);
  margin-top: clamp(20px, 2.5vw, 32px);
}

@media (max-width: 900px) {
  .celebration-section .occasion-cards-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 600px) {
  .celebration-section .occasion-cards-grid {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    gap: 12px;
    padding-bottom: 8px;
    -webkit-overflow-scrolling: touch;
  }
  .celebration-section .occasion-card {
    flex: 0 0 75%;
    min-width: 240px;
    scroll-snap-align: start;
  }
}

/* Section 6: Discover Independent Stores */
.independent-stores-section {
  background: #FAF7F2;
  border-bottom: 1px solid rgba(197, 160, 89, 0.18);
}
`;

if (!css.includes('/* Discovery Toolbar with Sort Dropdown */')) {
  css += '\n' + toolbarAndSortStyles;
  console.log('Successfully appended Discovery Toolbar and Celebration styles to app.css!');
}

fs.writeFileSync('public/app.css', css, 'utf8');
console.log('public/app.css updated.');
