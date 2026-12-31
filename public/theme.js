// Themes: wird früh im <head> geladen, damit nichts flackert
(function () {
  var T = { gold: '🌙 Dunkel Gold', ksc: '💙 KSC Blau', kneipe: '🍺 Kneipe', stadion: '🏟️ Stadion', hell: '☀️ Hell' };
  var t = localStorage.getItem('theme') || 'gold'; if (!T[t]) t = 'gold';
  document.documentElement.dataset.theme = t;
  window.THEMES = T;
  window.setTheme = function (n) { if (T[n]) { localStorage.setItem('theme', n); document.documentElement.dataset.theme = n; var m = document.querySelector('meta[name=theme-color]'); if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); } };
  window.themePicker = function () { return '<select class="theme" aria-label="Theme" onchange="setTheme(this.value)">' + Object.keys(T).map(function (k) { return '<option value="' + k + '"' + (k === document.documentElement.dataset.theme ? ' selected' : '') + '>' + T[k] + '</option>'; }).join('') + '</select>'; };
  document.addEventListener('DOMContentLoaded', function () { document.querySelectorAll('[data-themes]').forEach(function (e) { e.innerHTML = themePicker(); }); });
})();
