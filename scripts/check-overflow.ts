import puppeteer from "puppeteer";

async function main() {
  console.log("Launching browser...");
  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();

  for (const w of [1440, 1024, 768, 390]) {
    await page.setViewport({ width: w, height: 900 });
    await page.goto("http://localhost:3000", { waitUntil: "domcontentloaded", timeout: 10000 });
    await new Promise((r) => setTimeout(r, 1000));

    const report = await page.evaluate((width) => {
      const scrollW = document.documentElement.scrollWidth;
      const innerW = window.innerWidth;
      const docW = document.body.offsetWidth;
      const badElements: { tag: string; id: string; className: string; right: number; width: number }[] = [];

      document.querySelectorAll("*").forEach((el: Element) => {
        const r = el.getBoundingClientRect();
        if (r.right > innerW + 1) {
          badElements.push({
            tag: el.tagName,
            id: el.id,
            className: typeof el.className === "string" ? el.className : "",
            right: Math.round(r.right),
            width: Math.round(r.width),
          });
        }
      });

      return {
        viewportWidth: width,
        scrollWidth: scrollW,
        innerWidth: innerW,
        hasOverflow: scrollW > innerW,
        badCount: badElements.length,
        topOverflow: badElements.slice(0, 8),
      };
    }, w);

    console.log(`\n--- Viewport ${w}px ---`);
    console.log(`ScrollWidth: ${report.scrollWidth}px vs InnerWidth: ${report.innerWidth}px -> Has Overflow: ${report.hasOverflow}`);
    if (report.hasOverflow) {
      console.log(`Elements protruding past ${w}px:`);
      report.topOverflow.forEach((e) => {
        console.log(`  <${e.tag} id="${e.id}" class="${e.className}"> right=${e.right}px, width=${e.width}px`);
      });
    }
  }

  await browser.close();
  console.log("\nFinished check.");
}

main().catch(console.error);
