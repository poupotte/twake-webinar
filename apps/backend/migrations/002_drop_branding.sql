-- Inside Twake Workplace the theme, the logo and the help and legal links
-- come from the workplace: organizations keep only the maintenance banner.
select set_config('app.system', 'on', true);

update org_settings
  set settings = settings - 'primaryColor' - 'logoUrl' - 'helpUrl' - 'termsUrl' - 'privacyUrl';
