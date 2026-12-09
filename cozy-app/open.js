/* global document, fetch, URL, window */
;(async () => {
  const { domain, token } = JSON.parse(document.querySelector('[data-cozy]').dataset.cozy)
  const message = document.getElementById('message')
  try {
    const response = await fetch(`//${domain}/settings/flags`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.api+json' }
    })
    const flags = (await response.json()).data.attributes
    const url = new URL(flags['webinar.embedded-app-url'])
    if (url.protocol !== 'https:') throw new Error('not https')
    window.location.replace(url.href)
  } catch {
    message.textContent = 'Twake Webinar is not configured on this workplace (flag webinar.embedded-app-url).'
  }
})()
