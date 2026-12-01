<?php
/**
 * Skilido Spotlight registration handler — POST /api/lead.php  (adapted from skilido.com)
 *
 * Accepts JSON (fetch from the site) or a classic form POST (no-JS fallback → /#register-sent or /#register-error).
 * Steps: method/origin/size checks → honeypot + timing trap → per-IP rate limit (5 / 10 min)
 *        → server-side validation & sanitisation (segment SPOTLIGHT only) → one action:
 *          Google Apps Script web app (shared secret): appends the row to the SPOTLIGHT tab and sends the
 *             team notification email via Google (MailApp, Reply-To = enquirer) — see docs/google-sheets-setup.md
 *        Success when the Apps Script accepted the lead.
 * School / staff details only — never children's personal data. No fees, no payments.
 * Failures are logged to a private log outside the web root (see config.php → storage_dir).
 * Secrets live in api/config.php (git-ignored, blocked by .htaccess). See docs/DEPLOY.md.
 */
declare(strict_types=1);

const MAX_BODY_BYTES = 20000;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW = 600; // seconds
const MIN_FILL_MS = 2500;      // faster than this = bot

/* ---------------------------------------------------------------- field specs
   Mirror of src/content/form.json — keep in sync (and with FIELDS.SPOTLIGHT in docs/apps-script/Code.gs). */
const FIELDS = [
    'SPOTLIGHT' => [
        'school_name'    => ['label' => 'School name', 'required' => true, 'max' => 150],
        'city'           => ['label' => 'City', 'required' => true, 'max' => 80],
        'state'          => ['label' => 'State', 'required' => true, 'max' => 80],
        'board'          => ['label' => 'Board', 'required' => false, 'max' => 60],
        'contact_person' => ['label' => 'Contact person', 'required' => true, 'max' => 100],
        'designation'    => ['label' => 'Designation', 'required' => true, 'max' => 100],
        'phone'          => ['label' => 'Phone', 'required' => true, 'type' => 'tel'],
        'email'          => ['label' => 'Email', 'required' => true, 'type' => 'email', 'max' => 150],
        'championship'   => ['label' => 'Championship', 'required' => true, 'options' => ['3L', 'LEAP', 'Both']],
        'students'       => ['label' => 'Approx. number of participating students', 'required' => false, 'type' => 'int', 'min' => 1, 'maxValue' => 100000],
        'request_type'   => ['label' => 'Request type', 'required' => true, 'options' => ['Register my school', 'Request a 15-minute Discovery Meeting']],
        'message'        => ['label' => 'Message', 'required' => false, 'max' => 2000, 'multiline' => true],
    ],
];

/* ---------------------------------------------------------------- helpers */
$wantsJson = false;

function respond(int $status, array $body): void
{
    global $wantsJson;
    if (!$wantsJson) {
        // classic form POST (no JS): send the visitor to a friendly page
        header('Location: ' . (!empty($body['ok']) ? '/#register-sent' : '/#register-error'), true, 303);
        exit;
    }
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function cfg(string $key, $default = null)
{
    global $CONFIG;
    $v = $CONFIG;
    foreach (explode('.', $key) as $k) {
        if (!is_array($v) || !array_key_exists($k, $v)) return $default;
        $v = $v[$k];
    }
    return $v;
}

function storage_dir(): string
{
    $dir = (string) cfg('storage_dir', '');
    if ($dir === '') $dir = dirname(__DIR__, 2) . '/spotlight-private';        // outside public_html
    if (!is_dir($dir)) @mkdir($dir, 0750, true);
    if (!is_dir($dir) || !is_writable($dir)) {
        $dir = __DIR__ . '/storage';                                           // fallback, denied by .htaccess
        if (!is_dir($dir)) @mkdir($dir, 0750, true);
    }
    return $dir;
}

function log_line(string $level, string $msg, array $ctx = []): void
{
    $dir = storage_dir() . '/logs';
    if (!is_dir($dir)) @mkdir($dir, 0750, true);
    $line = sprintf("[%s] %s %s %s\n", gmdate('c'), strtoupper($level), $msg, $ctx ? json_encode($ctx, JSON_UNESCAPED_SLASHES) : '');
    @file_put_contents($dir . '/lead-' . gmdate('Y-m') . '.log', $line, FILE_APPEND | LOCK_EX);
}

function client_ip(): string
{
    // Hostinger sits behind its own proxy layer; REMOTE_ADDR is the reliable value for rate limiting.
    return (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
}

function rate_limited(string $ip): bool
{
    $dir = storage_dir() . '/ratelimit';
    if (!is_dir($dir)) @mkdir($dir, 0750, true);
    $file = $dir . '/' . hash('sha256', $ip . '|' . cfg('rate_limit_salt', 'spotlight')) . '.json';
    $fp = @fopen($file, 'c+');
    if (!$fp) return false; // fail open rather than block real enquiries
    flock($fp, LOCK_EX);
    $raw = stream_get_contents($fp);
    $hits = json_decode($raw ?: '[]', true);
    if (!is_array($hits)) $hits = [];
    $now = time();
    $hits = array_values(array_filter($hits, fn($t) => is_int($t) && $t > $now - RATE_LIMIT_WINDOW));
    $limited = count($hits) >= RATE_LIMIT_MAX;
    if (!$limited) $hits[] = $now;
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($hits));
    flock($fp, LOCK_UN);
    fclose($fp);
    // occasional cleanup of stale files
    if (random_int(1, 50) === 1) {
        foreach ((array) glob($dir . '/*.json') as $f) if (is_string($f) && @filemtime($f) < $now - RATE_LIMIT_WINDOW * 2) @unlink($f);
    }
    return $limited;
}

function clean(string $v, bool $multiline = false): string
{
    $v = strip_tags($v);
    $v = $multiline
        ? preg_replace('/[^\P{C}\n\t]/u', '', str_replace(["\r\n", "\r"], "\n", $v))
        : preg_replace('/\p{C}+/u', ' ', $v);
    $v = preg_replace('/[ \t]{2,}/', ' ', (string) $v);
    return trim((string) $v);
}

function http_post_json(string $url, array $payload, array $headers = [], int $timeout = 10): array
{
    $body = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $headers = array_merge(['Content-Type: application/json', 'Accept: application/json'], $headers);
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,   // Apps Script answers via a 302 to googleusercontent.com
            CURLOPT_MAXREDIRS => 3,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => $timeout,
        ]);
        $resp = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        return ['code' => $code, 'body' => is_string($resp) ? $resp : '', 'error' => $err];
    }
    $ctx = stream_context_create(['http' => ['method' => 'POST', 'header' => implode("\r\n", $headers), 'content' => $body, 'timeout' => $timeout, 'ignore_errors' => true]]);
    $resp = @file_get_contents($url, false, $ctx);
    $code = 0;
    foreach ($http_response_header ?? [] as $h) if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) $code = (int) $m[1];
    return ['code' => $code, 'body' => (string) $resp, 'error' => $resp === false ? 'request failed' : ''];
}

/* ---------------------------------------------------------------- request checks */
$ctype = (string) ($_SERVER['CONTENT_TYPE'] ?? '');
$accept = (string) ($_SERVER['HTTP_ACCEPT'] ?? '');
$isJsonBody = stripos($ctype, 'application/json') !== false;
$wantsJson = $isJsonBody || stripos($accept, 'application/json') !== false;

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    $wantsJson = true;
    respond(405, ['ok' => false, 'error' => 'method_not_allowed']);
}

$configFile = __DIR__ . '/config.php';
if (!is_file($configFile)) {
    $CONFIG = [];
    log_line('error', 'config.php missing — copy config.sample.php to config.php');
    respond(500, ['ok' => false, 'error' => 'not_configured']);
}
$CONFIG = require $configFile;
date_default_timezone_set((string) cfg('timezone', 'Asia/Kolkata'));

$origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
$allowed = (array) cfg('allowed_origins', []);
if ($origin !== '' && $allowed && !in_array(rtrim($origin, '/'), $allowed, true)) {
    log_line('warn', 'blocked origin', ['origin' => $origin]);
    respond(403, ['ok' => false, 'error' => 'forbidden']);
}

$len = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($len > MAX_BODY_BYTES) respond(413, ['ok' => false, 'error' => 'too_large']);

if ($isJsonBody) {
    $input = json_decode((string) file_get_contents('php://input', false, null, 0, MAX_BODY_BYTES), true);
    if (!is_array($input)) respond(400, ['ok' => false, 'error' => 'bad_request']);
} else {
    $input = $_POST;
}
$str = fn(string $k): string => is_scalar($input[$k] ?? null) ? (string) $input[$k] : '';

$segment = strtoupper($str('segment'));
if (!isset(FIELDS[$segment])) respond(400, ['ok' => false, 'error' => 'bad_segment']);

// Honeypot + timing trap: look successful to bots, but do nothing.
$ts = (int) $str('ts');
if ($str('website') !== '' || ($ts > 0 && (int) floor(microtime(true) * 1000) - $ts < MIN_FILL_MS)) {
    log_line('info', 'spam trap', ['segment' => $segment, 'honeypot' => $str('website') !== '']);
    respond(200, ['ok' => true]);
}

if (rate_limited(client_ip())) {
    log_line('warn', 'rate limited', ['segment' => $segment]);
    respond(429, ['ok' => false, 'error' => 'rate_limited']);
}

/* ---------------------------------------------------------------- validation */
$errors = [];
$fields = [];
foreach (FIELDS[$segment] as $name => $spec) {
    $multi = !empty($spec['multiline']);
    $v = clean($str($name), $multi);
    $label = strtolower($spec['label']);
    if ($v === '') {
        if (!empty($spec['required'])) $errors[$name] = isset($spec['options']) ? "Choose {$label}." : "Enter {$label}.";
        $fields[$name] = '';
        continue;
    }
    if (isset($spec['max']) && (function_exists('mb_strlen') ? mb_strlen($v) : strlen($v)) > $spec['max']) $errors[$name] = "Keep {$label} under {$spec['max']} characters.";
    $type = $spec['type'] ?? 'text';
    if ($type === 'email') {
        if (!filter_var($v, FILTER_VALIDATE_EMAIL)) $errors[$name] = 'Enter a valid email address, like name@example.com.';
        $v = strtolower($v);
    } elseif ($type === 'tel') {
        $digits = preg_replace('/\D/', '', $v);
        if (strlen($digits) < 10 || strlen($digits) > 15 || preg_match('/[^\d\s+()\-]/', $v)) $errors[$name] = 'Enter a valid phone number with 10–15 digits.';
        $v = (str_starts_with(trim($v), '+') ? '+' : '') . $digits;
    } elseif ($type === 'int') {
        if (!preg_match('/^\d+$/', $v) || (int) $v < ($spec['min'] ?? 0) || (int) $v > ($spec['maxValue'] ?? PHP_INT_MAX)) {
            $errors[$name] = "Enter a whole number between {$spec['min']} and {$spec['maxValue']}.";
        }
    }
    if (isset($spec['options']) && !in_array($v, $spec['options'], true)) $errors[$name] = "Choose {$label}.";
    $fields[$name] = $v;
}
if (!in_array(strtolower($str('consent')), ['yes', 'true', '1', 'on'], true)) $errors['consent'] = 'Tick the box to agree before sending.';
if ($errors) respond(422, ['ok' => false, 'error' => 'invalid', 'errors' => $errors]);

$page = $str('page');
if (!preg_match('#^/[A-Za-z0-9/_\-]{0,120}$#', $page)) $page = '/';
$siteUrl = rtrim((string) cfg('site_url', 'https://spotlight.skilido.com'), '/');
$reference = 'SPL-' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));

$lead = [
    'reference'    => $reference,
    'segment'      => $segment,
    'source'       => 'spotlight.skilido.com',
    'page'         => $page,
    'page_url'     => $siteUrl . $page,
    'submitted_at' => date('c'),
    'consent'      => true,
    'fields'       => $fields,
];

/* ---------------------------------------------------------------- actions */
function action_sheets(array $lead): array
{
    $url = (string) cfg('sheets.url', '');
    if ($url === '') throw new LogicException('skipped');
    $res = http_post_json($url, ['secret' => (string) cfg('sheets.secret', ''), 'lead' => $lead], [], 20);
    $body = json_decode($res['body'], true);
    if ($res['code'] !== 200 || !is_array($body) || empty($body['ok'])) {
        throw new RuntimeException("sheets failed: HTTP {$res['code']} {$res['error']} " . substr($res['body'], 0, 200));
    }
    return $body;
}

$results = [];
foreach (['sheets' => fn() => action_sheets($lead)] as $name => $run) {
    try {
        $out = $run();
        $results[$name] = 'ok';
        // the Apps Script reports separately whether its notification email went out
        if ($name === 'sheets' && is_array($out) && array_key_exists('emailed', $out) && !$out['emailed']) {
            log_line('warn', 'sheets row saved but notification email failed', ['ref' => $reference, 'segment' => $segment, 'error' => substr((string) ($out['email_error'] ?? ''), 0, 300)]);
        }
    } catch (LogicException $e) {
        $results[$name] = 'skipped';
    } catch (Throwable $e) {
        $results[$name] = 'failed';
        log_line('error', "action {$name} failed", ['ref' => $reference, 'segment' => $segment, 'error' => substr($e->getMessage(), 0, 400)]);
    }
}

$okCount = count(array_filter($results, fn($r) => $r === 'ok'));
if ($okCount === 0) {
    log_line('error', 'lead not delivered by any action', ['ref' => $reference, 'segment' => $segment, 'results' => $results]);
    respond(502, ['ok' => false, 'error' => 'delivery_failed']);
}
if (in_array('failed', $results, true)) log_line('warn', 'partial delivery', ['ref' => $reference, 'results' => $results]);
respond(200, ['ok' => true, 'reference' => $reference]);
