<?php
if (!defined('ABSPATH')) exit;

/* ----------------------------------------------------------------------
   SC Miner (plugin « ATERRE SC MINER ») : données pour le module natif de l'application.
   GET /wp-json/aterre/v1/miner/data  → minerais, état de synchro, catalogues (rigs, méthodes, stations)
   N'ajoute rien si le plugin est absent ; ne modifie aucun de ses fichiers.
   ---------------------------------------------------------------------- */

add_action('rest_api_init', function () {
    if (!function_exists('atsm_mining_rigs_catalog') || !function_exists('atsm_refinery_methods_catalog')) return;
    register_rest_route('aterre/v1', '/miner/data', [
        'methods' => 'GET', 'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            $ores = get_option('atsm_ores', []);
            return aterre_bridge_json($req, [
                'ores'     => is_array($ores) ? array_values($ores) : [],
                'meta'     => (array) get_option('atsm_meta', []),
                'rigs'     => atsm_mining_rigs_catalog(),
                'methods'  => atsm_refinery_methods_catalog(),
                'stations' => function_exists('atsm_refinery_stations_catalog') ? atsm_refinery_stations_catalog() : [],
            ], 300);
        },
    ]);
});
