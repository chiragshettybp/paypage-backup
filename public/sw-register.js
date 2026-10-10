// Service worker registration.
// Moved out of the inline <script> in index.html so the app can enforce a strict
// Content-Security-Policy without 'unsafe-inline' in script-src.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker
      .register('/sw.js')
      .then(function (registration) {
        console.log('SW registered: ', registration)
      })
      .catch(function (registrationError) {
        console.log('SW registration failed: ', registrationError)
      })
  })
}
