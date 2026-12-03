const indexes = new WeakMap();

// Discover entries through the same categories and spelling searches available to the teacher.
export async function visibleRoutes(page) {
  if (indexes.has(page)) return indexes.get(page);
  await page.click("#geo-explore");
  const routes = new Map();
  const collect = async main => {
    const buttons = await page.locator(".geo-results button:visible").evaluateAll(nodes =>
      nodes.map(b => [b.dataset.target,b.textContent.trim()]));
    for (const [key,title] of buttons)
      if (!routes.has(key)) routes.set(key,{key,title,main});
  };
  for (const button of await page.locator(".geo-categories button").all()) {
    await button.click();
    await collect(true);
  }
  for (const query of ["a","e","i","o","u","y"]) {
    await page.getByRole("searchbox").fill(query);
    await collect(false);
  }
  await page.click("#closeDialog");
  indexes.set(page,routes);
  return routes;
}
export async function selectControl(page, selector, value) {
  if (!["#geo-topic","#geo-place"].includes(selector) || !(await page.locator("#geo-explore").count()))
    return page.selectOption(selector,value);
  const routes = await visibleRoutes(page);
  const prefix=selector.slice(1)+"/";
  const entry = typeof value==="string" ? routes.get(prefix+value) :
    [...routes.values()].find(r=>r.key.startsWith(prefix) && r.title===value.label);
  if (!entry) throw Error("In der sichtbaren Themenwahl fehlt "+JSON.stringify(value));
  await page.click("#geo-explore");
  await page.getByRole("searchbox").fill(entry.title);
  await page.locator(".geo-results button[data-target="+JSON.stringify(entry.key)+"]").click();
}
