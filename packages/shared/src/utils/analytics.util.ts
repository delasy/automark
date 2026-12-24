import { routes } from "../constants/route.constant.js";

const funnelRoots: readonly string[] = [
  routes.changelog,
  routes.connect,
  routes.onboarding,
  routes.pricing,
  routes.signup,
];

export function isAnalyticsFunnelPath(pathname: string): boolean {
  return (
    pathname === routes.home ||
    funnelRoots.some((root) => pathname === root || pathname.startsWith(`${root}/`))
  );
}
