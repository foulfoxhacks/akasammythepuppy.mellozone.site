/* Fills the "steal my button" box using whatever address the site is live at. */
(function () {
  var box = document.getElementById('code');
  if (!box) return;
  var base = location.origin + '/';
  box.value = '<a href="' + base + '"><img src="' + base + 'img/btn-foxxoden.gif" alt="The Foxxo Den" width="88" height="31"></a>';
  box.addEventListener('focus', function () { box.select(); });
})();
