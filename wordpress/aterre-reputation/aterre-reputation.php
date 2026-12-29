<?php
/**
 * Plugin Name: ATERRE Reputation
 * Description: Catalogue officiel des organisations de Star Citizen qui donnent des contrats (échelles de rangs et points, données 5.0), éditable et synchronisable depuis Réglages → ATERRE Reputation, et servi à l'application ATERRE Compagnon via l'API REST (/wp-json/aterre-rep/v1/orgs).
 * Version: 1.1.1
 * Requires PHP: 7.4
 * Author: ATERRE
 * License: GPL-2.0-or-later
 * Text Domain: aterre-reputation
 */
if (!defined('ABSPATH')) exit;

define('ATERRE_REP_VERSION', '1.1.0');

require_once __DIR__ . '/includes/data.php';
require_once __DIR__ . '/includes/rest.php';
require_once __DIR__ . '/includes/admin.php';

add_action('rest_api_init', function () {
    register_rest_route('aterre-rep/v1', '/orgs', [
        'methods'             => 'GET',
        'permission_callback' => '__return_true',
        'callback'            => 'aterre_rep_get_orgs',
    ]);
});
