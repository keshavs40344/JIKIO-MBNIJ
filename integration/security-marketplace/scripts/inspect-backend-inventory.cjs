const fs = require('fs');

const repoCode = fs.readFileSync('src/database/repository.ts', 'utf8');
const appCode = fs.readFileSync('src/server/app.ts', 'utf8');

console.log('=== FOUNDATION REPOSITORY ANALYSIS ===');
const classMatch = repoCode.match(/class\s+FoundationRepository[\s\S]*?\{([\s\S]*)/);
if (classMatch) {
  const body = classMatch[1];
  const methodRegex = /^\s*(?:public\s+|async\s+|public\s+async\s+)?([a-zA-Z0-9_]+)\s*\(([^)]*)\)/gm;
  let match;
  const methods = [];
  while ((match = methodRegex.exec(body)) !== null) {
    if (!['if', 'for', 'while', 'switch', 'catch', 'constructor'].includes(match[1])) {
      methods.push(match[1]);
    }
  }
  console.log('Methods in FoundationRepository (' + methods.length + '):');
  console.log(Array.from(new Set(methods)).join(', '));
}

console.log('\n=== APP.TS ROUTE INVENTORY ===');
const routeRegex = /app\.(get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]/g;
let rMatch;
const routes = [];
while ((rMatch = routeRegex.exec(appCode)) !== null) {
  routes.push(`${rMatch[1].toUpperCase()} ${rMatch[2]}`);
}
console.log('Total routes found: ' + routes.length);
routes.forEach(r => console.log('  ' + r));
