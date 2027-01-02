// Inline bootstrap script rendered from the server layout so the persisted
// theme is applied before first paint without rendering a <script> tag from a
// client component.
export const THEME_INIT_SCRIPT = `(function () {
  var theme;
  try {
    theme = window.localStorage.getItem('theme');
  } catch (e) {
    theme = null;
  }
  if (theme !== 'light' && theme !== 'dark' && theme !== 'system') {
    theme = 'system';
  }
  var resolved = theme;
  if (theme === 'system') {
    resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  var root = document.documentElement;
  root.classList.remove('light', 'dark');
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
})();`;
