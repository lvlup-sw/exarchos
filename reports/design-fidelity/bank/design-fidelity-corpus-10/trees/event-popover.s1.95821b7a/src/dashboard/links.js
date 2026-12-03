/**
 * The links of the dashboard panels. Each link of a panel is built here from the query of the page.
 */

/**
 * Returns the link for a query. It keeps each parameter of the query in its order,
 * except the names in `without` and the names in `then`. The entries of `then` follow, in order.
 * A value of `null` in `then` leaves the parameter out.
 */
export function panelHref(query, { without = [], then = {} } = {}) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (!without.includes(name) && !(name in then)) params.append(name, value);
  }
  for (const [name, value] of Object.entries(then)) {
    if (value !== null) params.append(name, value);
  }
  return `?${params.toString()}`;
}
