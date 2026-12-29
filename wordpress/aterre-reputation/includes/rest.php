<?php
/** Endpoint REST : /wp-json/aterre-rep/v1/orgs — catalogue complet (échelles + organisations). */
if (!defined('ABSPATH')) exit;

/** Réponse JSON avec ETag : l'application reçoit un 304 quand rien n'a changé. */
function aterre_rep_json(WP_REST_Request $req, array $payload, int $max_age = 3600) {
    $etag = '"' . md5((string) wp_json_encode($payload)) . '"';
    $headers = ['ETag' => $etag, 'Cache-Control' => 'public, max-age=' . $max_age, 'Access-Control-Allow-Origin' => '*'];
    if (trim((string) $req->get_header('if-none-match')) === $etag) {
        return new WP_REST_Response(null, 304, $headers);
    }
    $res = rest_ensure_response($payload);
    foreach ($headers as $k => $v) $res->header($k, $v);
    return $res;
}

function aterre_rep_get_orgs(WP_REST_Request $req) {
    $data = aterre_rep_data();
    return aterre_rep_json($req, [
        'version' => (string) ($data['version'] ?? ATERRE_REP_VERSION),
        'updated' => (string) ($data['updated'] ?? gmdate('Y-m-d')),
        'scales'  => array_values((array) $data['scales']),
        'orgs'    => array_values((array) $data['orgs']),
    ]);
}
