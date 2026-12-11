if (window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/ikio-worker.js', { updateViaCache: 'none' })
    .catch(() => { /* The same storefront works as a regular browser page. */ });
}
