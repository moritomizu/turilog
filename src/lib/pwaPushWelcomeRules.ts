// Share one PWA detection rule between automatic onboarding, diagnostics and manual testing.
export function isInstalledDisplayMode(standalone: boolean, fullscreen: boolean, iosStandalone: boolean) {
  return standalone || fullscreen || iosStandalone;
}
export function isInstalledPwa() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return isInstalledDisplayMode(window.matchMedia("(display-mode: standalone)").matches, window.matchMedia("(display-mode: fullscreen)").matches, (navigator as Navigator & { standalone?: boolean }).standalone === true);
}
export function canPreviewPushWelcome(preview: boolean) { return preview; }
// Deliberately restricted to signed-in app entry screens. No modal during sign-in,
// the profile questionnaire, public articles, notifications settings or admin work.
export function isPushWelcomeRoute(path: string) {
  return path === "/" || ["/post", "/catches", "/ranking", "/map", "/analysis", "/profile", "/groups", "/tournaments", "/ai-report"].includes(path);
}
export function shouldOfferPushWelcome(input: {
  installed: boolean; profileReady: boolean; dismissed: boolean;
  permission: string; push: boolean; inbox: boolean; subscriptionMatches: boolean;
  legacyEnabled: boolean; preview: boolean;
}) {
  if (!input.installed || !input.profileReady || input.dismissed || !["default", "granted"].includes(input.permission)) return false;
  return !(input.push && input.inbox && input.subscriptionMatches && input.permission === "granted" && (input.preview || input.legacyEnabled));
}
