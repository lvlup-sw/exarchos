/**
 * The link builder of the activity panel. Each link of the panel is built here from the query of the page.
 */

/**
 * Returns the address of a query. `drop` lists the parameters to leave out.
 * `add` lists the parameters, as name and value pairs, that follow the others.
 */
export function panelHref(query, drop = [], add = []) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (!drop.includes(name)) params.append(name, value);
  }
  for (const [name, value] of add) params.append(name, value);
  return `?${params.toString()}`;
}
