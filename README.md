# TinDog

A responsive landing page for a fictional app that helps dog owners find playmates for their dogs. Built with HTML, CSS and Bootstrap 5.3, it features an animated gradient, a customer testimonial and three pricing plans.

Open `index.html` in a browser with an internet connection to load Bootstrap from the CDN. The download, sign-up and contact buttons open a demo notice.

## Temporary announcement

Serve the site over HTTPS or a local web server. Open `/admin/` relative to the site root and sign in with the administrator's email code. Publish one plain-text notice for 1 minute to 7 days, replace it or remove it. Open tabs check for changes every 30 seconds. Expiration uses database time.

For another deployment, run the SQL files in `supabase/` (announcements first), add the lowercase administrator email to `tindog_private.admin` privately, and configure the project URL and publishable key in `js/notice-config.js`. Include `{{ .Token }}` in both the Confirm signup and Magic Link email templates. Use a verified team email with the default mail service. Never commit secret keys or administrator details.
