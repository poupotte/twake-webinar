-- The maintenance banner is gone: drop it from the stored settings.
UPDATE org_settings SET settings = settings - 'maintenanceBanner' WHERE settings ? 'maintenanceBanner';
