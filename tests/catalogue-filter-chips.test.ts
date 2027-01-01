import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

it("uses the displayed price range and removes sort independently", () => {
  const source = readFileSync("public/app.js", "utf8");
  const functions = ["renderActiveFilterChips", "escapeHtml", "removeFilter"].map(name => {
    const start = source.indexOf("function " + name + "(");
    expect(start).toBeGreaterThanOrEqual(0);
    return source.slice(start, source.indexOf("\n}", start) + 2);
  });
  const chips = { innerHTML: "" };
  const elements: Record<string, unknown> = {
    "active-filters-container": { style: {} },
    "active-filter-chips": chips,
    "filter-price": { selectedOptions: [{ textContent: "₹30,000+" }] },
    "filter-sort": { options: [{ value: "newest", textContent: "Newest Creations" }] },
  };
  const state = { activePrice: "above_30000", activeSort: "newest" };
  const syncCatalogueURL = vi.fn();
  const context = { state, syncCatalogueURL, document: { getElementById: (id: string) => elements[id] } };
  runInNewContext(functions.join("\n") + "\nrenderActiveFilterChips()", context);
  expect(chips.innerHTML).toContain('aria-label="Remove Price: ₹30,000+"');
  expect(chips.innerHTML).toContain('aria-label="Remove Sort: Newest Creations"');
  runInNewContext("removeFilter('sort'); renderActiveFilterChips()", context);
  expect(syncCatalogueURL).toHaveBeenCalledOnce();
  expect(chips.innerHTML).not.toContain("Remove Sort");
  expect(chips.innerHTML).toContain("Remove Price");
  expect(state.activePrice).toBe("above_30000");
});
