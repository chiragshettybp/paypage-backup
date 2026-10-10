// SPA redirect handler for static-host 404 fallback.
// Moved out of the inline <script> in index.html so the app can enforce a strict
// Content-Security-Policy without 'unsafe-inline' in script-src.
(function () {
  var redirectParam = 'spa_redirect='
  var search = window.location.search
  var idx = search.indexOf(redirectParam)
  if (idx === -1) return
  var encodedPath = search.substring(idx + redirectParam.length)
  var path = decodeURIComponent(encodedPath)
  window.history.replaceState(null, '', path)
})()
