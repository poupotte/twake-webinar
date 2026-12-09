# Container app `webinar`

The tile of Twake Webinar on a workplace (cozy-stack instance). The manifest
declares `standalone` and `client_url_flag: webinar.embedded-app-url`: the home
and the bar open the app at that URL, and cozy-stack lets that origin exchange
its SSO id_token for a token of this app (`app_token_exchange` for the
`twake-webinar` client), which the Twake bar of the app uses. Without the
standalone flag, `index.html` sends the user to the same URL.

Install it on each instance from the registry (`registry://webinar/stable`):
cozy-stack exchanges an id_token only for an app installed from there. Then
set the flags `apps.enable-standalone-apps` to `true` and
`webinar.embedded-app-url` to the URL of the app.
