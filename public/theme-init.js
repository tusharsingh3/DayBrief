(function () {
  try {
    var raw = localStorage.getItem('daybrief:theme');
    var theme = raw ? JSON.parse(raw) : null;
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (theme === 'dark' || (theme === null && prefersDark)) {
      document.documentElement.classList.add('dark');
    }
  } catch {
    // ignore storage/matchMedia errors
  }
})();
