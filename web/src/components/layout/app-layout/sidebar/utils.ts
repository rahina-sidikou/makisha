/** Une entrée reste active sur ses sous-pages (ex. /commerciaux/12). */
export const isActivePath = (path: string, pathname: string) =>
  path === "/"
    ? pathname === "/"
    : pathname === path || pathname.startsWith(`${path}/`);
