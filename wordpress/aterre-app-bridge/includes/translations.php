<?php
if (!defined('ABSPATH')) exit;

/* ----------------------------------------------------------------------
   Sources de traduction proposées par le Compagnon (module « Traduction & Cache »).
   Vide = l'application utilise sa liste intégrée (SCEFRA, français enrichi, Dymerz…).
   GET /wp-json/aterre/v1/app-translations
   ---------------------------------------------------------------------- */

const ATERRE_BRIDGE_TR_OPTION = 'aterre_app_translations';

function aterre_bridge_tr_languages(): array {
    return ['chinese_(simplified)', 'chinese_(traditional)', 'english', 'french_(france)', 'german_(germany)', 'italian_(italy)', 'japanese_(japan)', 'korean_(south_korea)', 'polish_(poland)', 'portuguese_(brazil)', 'spanish_(latin_america)', 'spanish_(spain)', 'turkish_(turkey)', 'russian_(russia)'];
}

/** Mêmes hôtes de confiance que l'application (elle refuse tout autre hébergeur). */
function aterre_bridge_tr_host_ok(string $host): bool {
    $host = strtolower($host);
    $site = strtolower((string) wp_parse_url(home_url(), PHP_URL_HOST));
    foreach (['raw.githubusercontent.com', 'githubusercontent.com', 'github.com', 'gitlab.com', 'codeberg.org', 'creazi3l.com', $site] as $ok) {
        if ($ok !== '' && ($host === $ok || substr($host, -strlen('.' . $ok)) === '.' . $ok)) return true;
    }
    return false;
}

/** Valide un JSON de sources. Retourne un tableau nettoyé ou une chaîne d'erreur. */
function aterre_bridge_tr_sanitize(string $json) {
    $data = json_decode($json, true);
    if (!is_array($data)) return 'JSON invalide : attendu un tableau de sources.';
    if (isset($data['sources']) && is_array($data['sources'])) $data = $data['sources'];
    if (count($data) > 50) return 'Trop de sources (50 maximum).';
    $out = [];
    foreach ($data as $i => $s) {
        $n = $i + 1;
        if (!is_array($s)) return "Source n°$n : format invalide.";
        $lang = (string) ($s['language'] ?? '');
        if (!in_array($lang, aterre_bridge_tr_languages(), true)) return "Source n°$n : langue « $lang » non reconnue.";
        $url = esc_url_raw((string) ($s['url'] ?? ''), ['https']);
        $host = (string) wp_parse_url($url, PHP_URL_HOST);
        if ($url === '' || !aterre_bridge_tr_host_ok($host)) return "Source n°$n : adresse https absente ou hébergeur non autorisé.";
        $label = sanitize_text_field((string) ($s['label'] ?? ''));
        if ($label === '') return "Source n°$n : nom manquant.";
        $out[] = [
            'id'         => sanitize_title((string) ($s['id'] ?? $label)),
            'label'      => $label,
            'language'   => $lang,
            'lang_label' => sanitize_text_field((string) ($s['lang_label'] ?? $lang)),
            'url'        => $url,
            'homepage'   => esc_url_raw((string) ($s['homepage'] ?? $url), ['https']),
            'license'    => sanitize_text_field((string) ($s['license'] ?? 'À vérifier')),
            'credit'     => sanitize_text_field((string) ($s['credit'] ?? '')),
            'note'       => sanitize_text_field((string) ($s['note'] ?? '')),
        ];
    }
    return $out;
}

add_action('rest_api_init', function () {
    register_rest_route('aterre/v1', '/app-translations', [
        'methods' => 'GET', 'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            $saved = get_option(ATERRE_BRIDGE_TR_OPTION, []);
            return aterre_bridge_json($req, ['sources' => is_array($saved) ? array_values($saved) : []], 300);
        },
    ]);
});
