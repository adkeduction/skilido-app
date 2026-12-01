<?php
/**
 * Skilido Spotlight registration handler configuration — SAMPLE.
 * Copy to config.php ON THE SERVER (public_html/api/config.php) and fill in real values.
 * config.php is git-ignored and blocked from the web by api/.htaccess. Never commit secrets.
 *
 * Email notifications are sent by Google (the Apps Script), not by this server — there is no SMTP here.
 * Notification recipients are configured inside the Apps Script (RECIPIENTS), see docs/google-sheets-setup.md.
 */
return [
    'site_url' => 'https://spotlight.skilido.com',
    'timezone' => 'Asia/Kolkata',

    // Requests with an Origin header must come from one of these (no trailing slash).
    'allowed_origins' => ['https://spotlight.skilido.com'],

    // Private folder OUTSIDE public_html for logs + rate-limit files.
    // Empty = auto: the folder above public_html, e.g. /home/uXXXX/domains/skilido.com/spotlight-private
    'storage_dir' => '',
    'rate_limit_salt' => 'change-me-to-a-random-string',

    // Google Apps Script web app: appends the row to Google Sheets + sends the team email.
    'sheets' => [
        'url'    => '',                   // https://script.google.com/macros/s/XXXX/exec
        'secret' => '',                   // same value as SHARED_SECRET in the Apps Script
    ],
];
