// Service worker registration.
// Moved out of the inline <script> in index.html so the app can enforce a strict
// Content-Security-Policy without 'unsafe-inline' in script-src.
//
// Legacy-worker reset: an older deploy used a cache-first worker that served a
// stale app shell to every visitor forever. After each rebuild the shell pointed
// at hashed bundles that no longer existed, so the app never booted — blank
// page. This script unregisters any worker and clears its caches on load, then
// re-registers the (network-first) worker on non-localhost origins.

(function () {
  if (!('serviceWorker' in navigator)) return

  var host = window.location.hostname
  var isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === ''

  // iOS Safari private mode (and hardened browsers) can throw on storage
  // access. Never let that abort the reset/reload path.
  function safeSessionGet(key) {
    try {
      return window.sessionStorage.getItem(key)
    } catch (error) {
      return null
    }
  }

  function safeSessionSet(key, value) {
    try {
      window.sessionStorage.setItem(key, value)
    } catch (error) {
      /* storage unavailable — reload guard is best-effort only */
    }
  }

  function resetLegacyWorkers() {
    var unregister = navigator.serviceWorker
      .getRegistrations()
      .then(function (registrations) {
        return Promise.all(registrations.map(function (registration) {
          return registration.unregister()
        }))
      })

    var clearCaches = typeof caches !== 'undefined'
      ? caches.keys().then(function (keys) {
          return Promise.all(
            keys
              .filter(function (key) { return key.indexOf('paypage-cache') === 0 || key.indexOf('workbox') === 0 })
              .map(function (key) { return caches.delete(key) }),
          )
        })
      : Promise.resolve()

    return Promise.all([unregister, clearCaches])
  }

  window.addEventListener('load', function () {
    // A non-null controller (or any existing registration) means a worker may
    // have been serving THIS document, so it was likely a stale shell. Reload
    // once (guarded by sessionStorage) to boot the fresh app; the next load is
    // clean.
    Promise.all([resetLegacyWorkers(), navigator.serviceWorker.getRegistration()]).then(function (results) {
      var hadController = Boolean(navigator.serviceWorker.controller) || Boolean(results[1])

      if (hadController && !safeSessionGet('paypage-sw-reset')) {
        safeSessionSet('paypage-sw-reset', '1')
        window.location.reload()
        return
      }

      if (!isLocalhost) {
        // `updateViaCache: 'none'` keeps the worker script itself from being
        // served out of the HTTP cache, so a new deploy is detected promptly.
        navigator.serviceWorker
          .register('/sw.js', { updateViaCache: 'none' })
          .then(function (registration) {
            console.log('SW registered: ', registration)
          })
          .catch(function (registrationError) {
            console.log('SW registration failed: ', registrationError)
          })
      }
    })
  })
})()