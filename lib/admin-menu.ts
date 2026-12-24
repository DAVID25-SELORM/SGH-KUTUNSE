/** The one menu link for the current page: the longest one that is the page itself or a parent of it. */
export function activeMenuHref(path: string, hrefs: string[]) {
  return hrefs
    .filter((href) => path === href || (href !== "/admin" && path.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0];
}
