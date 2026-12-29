<?php
/**
 * Plugin Name: ATERRE – Second Écran
 * Description: Second écran téléphone du Compagnon ATERRE : l'app pousse la route en cours et My Runs, le membre consulte depuis son téléphone sur le site (/?aterre_2nd=1&token=…).
 * Version: 1.0.1
 * Requires PHP: 7.4
 * Author: ATERRE
 * License: GPL-2.0-or-later
 */
if (!defined('ABSPATH')) exit;

const ATERRE_2ND_META_TOKEN = '_aterre_2nd_token';
const ATERRE_2ND_META_SNAP = '_aterre_2nd_snapshot';
const ATERRE_2ND_MAX = 65536; // 64 Ko par instantané

/** Jeton personnel du membre (généré à la demande). */
function aterre_2nd_token(int $uid): string {
    $t = get_user_meta($uid, ATERRE_2ND_META_TOKEN, true);
    if (!is_string($t) || strlen($t) < 10) {
        $t = wp_generate_password(24, false, false);
        update_user_meta($uid, ATERRE_2ND_META_TOKEN, $t);
    }
    return $t;
}

/** Utilisateur identifié par un jeton de consultation. */
function aterre_2nd_user_by_token(string $token): ?WP_User {
    if (!preg_match('/^[A-Za-z0-9]{16,64}$/', $token)) return null;
    $q = new WP_User_Query([
        'meta_key' => ATERRE_2ND_META_TOKEN, 'meta_value' => $token,
        'number' => 1, 'fields' => 'all',
    ]);
    $found = $q->get_results();
    return $found ? $found[0] : null;
}

add_action('rest_api_init', function () {
    // Lien personnel du membre (auth Application Password ou session).
    register_rest_route('aterre-2nd/v1', '/link', [
        'methods' => 'GET',
        'permission_callback' => function () { return is_user_logged_in(); },
        'callback' => function () {
            $uid = get_current_user_id();
            $token = aterre_2nd_token($uid);
            $url = home_url('/?aterre_2nd=1&token=' . rawurlencode($token));
            return rest_ensure_response(['token' => $token, 'url' => $url]);
        },
    ]);

    // Push depuis le Compagnon (membre connecté).
    register_rest_route('aterre-2nd/v1', '/push', [
        'methods' => 'POST',
        'permission_callback' => function () { return is_user_logged_in() && current_user_can('edit_posts'); },
        'callback' => function (WP_REST_Request $r) {
            $snap = $r->get_json_params();
            if (!is_array($snap)) return new WP_Error('aterre_2nd_bad', 'JSON invalide', ['status' => 400]);
            $snap['updated'] = time();
            $json = wp_json_encode($snap, JSON_UNESCAPED_UNICODE);
            if (!is_string($json) || strlen($json) > ATERRE_2ND_MAX) {
                return new WP_Error('aterre_2nd_big', 'instantané trop volumineux', ['status' => 400]);
            }
            update_user_meta(get_current_user_id(), ATERRE_2ND_META_SNAP, $json);
            return rest_ensure_response(['ok' => true, 'at' => $snap['updated']]);
        },
    ]);

    // Lecture par le téléphone (jeton de consultation).
    register_rest_route('aterre-2nd/v1', '/live', [
        'methods' => 'GET', 'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $r) {
            $u = aterre_2nd_user_by_token((string) $r['token']);
            if (!$u) return new WP_Error('aterre_2nd_token', 'jeton invalide', ['status' => 403]);
            $snap = get_user_meta($u->ID, ATERRE_2ND_META_SNAP, true);
            $data = is_string($snap) && $snap ? json_decode($snap, true) : null;
            return rest_ensure_response([
                'snapshot' => is_array($data) ? $data : null,
                'member' => $u->display_name,
                'server_time' => time(),
            ]);
        },
    ]);
});

/* ----------------------------- Page téléphone ----------------------------- */

add_filter('query_vars', function ($vars) {
    $vars[] = 'aterre_2nd';
    $vars[] = 'aterre_2nd_token';
    return $vars;
});

add_action('template_redirect', function () {
    if ((int) get_query_var('aterre_2nd') !== 1) return;
    $token = (string) get_query_var('aterre_2nd_token');
    if (!$token && isset($_GET['token'])) $token = sanitize_text_field(wp_unslash($_GET['token']));
    $u = aterre_2nd_user_by_token($token);
    if (!$u) {
        status_header(403);
        wp_die('Lien de second écran invalide — récupère ton lien dans le Compagnon (Réglages → Second écran).');
    }
    nocache_headers();
    header('Content-Type: text/html; charset=utf-8');
    $api = esc_url_raw(rest_url('aterre-2nd/v1/live'));
    $tok = esc_js($token);
    echo "<!doctype html><html lang='fr'><head><meta charset='utf-8'>";
    echo "<meta name='viewport' content='width=device-width,initial-scale=1,viewport-fit=cover'>";
    echo "<meta name='theme-color' content='#0e1216'>";
    echo "<title>ATERRE — Second écran</title>";
    echo "<style>
:root{--bg:#0e1216;--panel:#161c22;--edge:#26303a;--txt:#dbe4ec;--dim:#8fa1b3;--ok:#6fe28a;--warn:#e3a72f;--acc:#d1232a}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--txt);font:15px/1.45 -apple-system,'Segoe UI',Roboto,sans-serif;padding:14px;padding-bottom:env(safe-area-inset-bottom)}
h1{font-size:14px;letter-spacing:2px;text-transform:uppercase;color:var(--dim);display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
h1 .dot{width:9px;height:9px;border-radius:50%;background:var(--warn);display:inline-block;margin-right:6px}
h1 .dot.on{background:var(--ok)}
.card{background:var(--panel);border:1px solid var(--edge);border-radius:12px;padding:14px;margin-bottom:12px}
.card h2{font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:var(--dim);margin-bottom:8px}
.step{font-size:22px;font-weight:700}
.state{font-size:12px;color:var(--dim);margin-top:2px}
.actions{margin-top:10px;display:flex;flex-direction:column;gap:6px}
.act{background:#10161c;border:1px solid var(--edge);border-radius:8px;padding:8px 10px;font-size:14px}
.leg{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--edge);font-size:13px}
.leg:last-child{border:none}
.leg b{color:var(--dim);font-weight:600;font-size:11px}
.leg.now span:first-child{color:var(--ok)}
.runs{display:flex;gap:10px}
.stat{flex:1;background:#10161c;border:1px solid var(--edge);border-radius:8px;padding:10px;text-align:center}
.stat b{display:block;font-size:17px;color:var(--ok)}
.stat span{font-size:10px;color:var(--dim);text-transform:uppercase;letter-spacing:1px}
.timer{display:flex;justify-content:space-between;padding:6px 0;font-size:14px;border-bottom:1px solid var(--edge)}
.timer b{font-variant-numeric:tabular-nums}
.muted{color:var(--dim);font-size:13px}
.foot{color:var(--dim);font-size:11px;text-align:center;margin-top:14px}
</style></head><body>";
    echo "<h1><span><span class='dot' id='dot'></span>ATERRE · Second écran</span><span id='who'></span></h1>";
    echo "<div class='card'><h2>Route en cours</h2><div id='route'><p class='muted'>Aucune route suivie pour le moment.</p></div></div>";
    echo "<div class='card'><h2>Timers de l'org</h2><div id='timers'><p class='muted'>Chargement…</p></div></div>";
    echo "<div class='card'><h2>My Runs</h2><div id='runs'><p class='muted'>—</p></div></div>";
    echo "<div class='foot'>ATERRE Compagnon · données de ton app, rafraîchies toutes les 5 s</div>";
    echo "<script>
var API='$api', TOKEN='$tok';
var fmt=function(ms){ms=Math.max(0,ms);var s=Math.round(ms/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60);s=s%60;return h?h+'h '+String(m).padStart(2,'0'):m+'m '+String(s).padStart(2,'0');};
function esc(t){var d=document.createElement('div');d.textContent=t||'';return d.innerHTML;}
function draw(snap){
  var el=document.getElementById('route');
  if(!snap||!snap.route||!snap.route.stops||!snap.route.stops.length){el.innerHTML='<p class=muted>Aucune route suivie pour le moment.</p>';}
  else{
    var r=snap.route, stop=r.stops[Math.min(r.idx||0,r.stops.length-1)];
    var st=r.done?'<span class=state>✔ Route terminée</span>':r.arrived?'<span class=state style=color:var(--ok)>✔ Arrivé : '+esc(stop.name)+'</span>':'<span class=state>▶ Prochaine étape</span>';
    var acts='<div class=actions>'+(stop.actions||[]).map(function(a){return '<div class=act>'+esc(a)+'</div>';}).join('')+'</div>';
    var legs=r.stops.map(function(s,i){return '<div class=leg'+(i===(r.idx||0)?' now':'')+'><span>'+esc(s.name)+'</span><b>étape '+(i+1)+'/'+r.stops.length+'</b></div>';}).join('');
    el.innerHTML='<div class=step>'+esc(r.commodity||'')+' · +'+Math.round(r.profit||0)+' aUEC</div>'+st+acts+'<div style=margin-top:10px>'+legs+'</div>';
  }
  var ru=snap&&snap.runs;
  document.getElementById('runs').innerHTML=ru?('<div class=runs>'+
    '<div class=stat><b>'+Math.round(ru.today||0)+'</b><span>aujourd\\'hui</span></div>'+
    '<div class=stat><b>'+Math.round(ru.week||0)+'</b><span>semaine</span></div>'+
    '<div class=stat><b>'+Math.round(ru.count||0)+'</b><span>runs</span></div></div>')
    :'<p class=muted>Aucun run enregistré.</p>';
  var ok=snap&&snap.updated&&(Date.now()/1000-snap.updated)<120;
  document.getElementById('dot').className='dot'+(ok?' on':'');
  document.getElementById('who').textContent=snap&&snap.member?snap.member:'';
}
function timers(){
  fetch('/wp-json/aterre-timers/v1/timers').then(function(r){return r.json();}).then(function(d){
    var now=(d.server_time||Math.floor(Date.now()/1000))*1000;
    document.getElementById('timers').innerHTML=(d.timers&&d.timers.length)
      ? d.timers.map(function(t){return '<div class=timer><span>'+esc(t.label)+' <span class=muted>· '+esc(t.author)+'</span></span><b>'+fmt(t.ends_at*1000-now)+'</b></div>';}).join('')
      : '<p class=muted>Aucun timer partagé.</p>';
  }).catch(function(){});
}
function tick(){fetch(API+'?token='+encodeURIComponent(TOKEN)).then(function(r){return r.json();}).then(function(d){draw(d.snapshot);}).catch(function(){});}
tick(); timers(); setInterval(tick,5000); setInterval(timers,30000);
</script></body></html>";
    exit;
});
