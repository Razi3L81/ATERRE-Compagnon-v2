<?php
/**
 * Plugin Name: ATERRE – Timers
 * Description: Timers partagés du Compagnon ATERRE : les membres publient leurs comptes à rebours (Vault, événements), tous les membres les voient. API /wp-json/aterre-timers/v1/timers.
 * Version: 1.0.0
 * Requires PHP: 7.4
 * Author: ATERRE
 * License: GPL-2.0-or-later
 */
if (!defined('ABSPATH')) exit;

const ATERRE_TIM_OPT = 'aterre_timers';
const ATERRE_TIM_MAX = 50;
const ATERRE_TIM_TTL = 7 * 86400; // un timer expire au bout de 7 jours quoi qu'il arrive

/** Liste des timers, purgée des expirés. */
function aterre_timers_all(): array {
    $list = get_option(ATERRE_TIM_OPT, []);
    if (!is_array($list)) $list = [];
    $now = time();
    $out = [];
    $changed = false;
    foreach ($list as $t) {
        $ends = (int) ($t['ends_at'] ?? 0);
        if ($ends < $now || ($now - (int) ($t['created'] ?? $now)) > ATERRE_TIM_TTL) { $changed = true; continue; }
        $out[] = $t;
    }
    if ($changed) update_option(ATERRE_TIM_OPT, array_values($out), false);
    return $out;
}

function aterre_timers_save(array $list): void {
    update_option(ATERRE_TIM_OPT, array_values($list), false);
}

/** Retire les timers précédents d'un membre pour un même type (un Vault actif par membre). */
function aterre_timers_drop_owned(array &$list, int $uid, string $type): void {
    $list = array_values(array_filter($list, fn($t) => !((int) ($t['user_id'] ?? 0) === $uid && ($t['type'] ?? '') === $type)));
}

add_action('rest_api_init', function () {
    // Liste publique (comptes à rebours + pseudos uniquement).
    register_rest_route('aterre-timers/v1', '/timers', [
        'methods' => 'GET', 'permission_callback' => '__return_true',
        'callback' => fn() => rest_ensure_response([
            'timers' => aterre_timers_all(),
            'server_time' => time(),
        ]),
    ]);

    // Publication : membre connecté (Application Passwords ou session).
    register_rest_route('aterre-timers/v1', '/timers', [
        'methods' => 'POST',
        'permission_callback' => function () { return is_user_logged_in() && current_user_can('edit_posts'); },
        'callback' => function (WP_REST_Request $r) {
            $b = $r->get_json_params();
            if (!is_array($b)) return new WP_Error('aterre_tim_bad', 'JSON invalide', ['status' => 400]);
            $type = sanitize_title((string) ($b['type'] ?? 'vault'));
            if (!in_array($type, ['vault', 'event'], true)) $type = 'event';
            $label = sanitize_text_field((string) ($b['label'] ?? ''));
            $ends_at = (int) ($b['ends_at'] ?? 0);
            if ($label === '' || $ends_at <= time()) {
                return new WP_Error('aterre_tim_bad', 'label ou date de fin invalide', ['status' => 400]);
            }
            if ($ends_at > time() + ATERRE_TIM_TTL) {
                $ends_at = time() + ATERRE_TIM_TTL;
            }
            $uid = get_current_user_id();
            $user = wp_get_current_user();
            $list = aterre_timers_all();
            aterre_timers_drop_owned($list, $uid, $type);
            $timer = [
                'id' => 't' . substr(md5($uid . microtime()), 0, 10),
                'type' => $type,
                'label' => $label,
                'ends_at' => $ends_at,
                'created' => time(),
                'user_id' => $uid,
                'author' => sanitize_text_field($user->display_name ?: $user->user_login),
            ];
            array_unshift($list, $timer);
            while (count($list) > ATERRE_TIM_MAX) array_pop($list);
            aterre_timers_save($list);
            return rest_ensure_response(['published' => true, 'timer' => $timer]);
        },
    ]);

    // Retrait : le propriétaire (ou un officier).
    register_rest_route('aterre-timers/v1', '/timers/(?P<id>t[a-f0-9]{10})', [
        'methods' => 'DELETE',
        'permission_callback' => function () { return is_user_logged_in(); },
        'callback' => function (WP_REST_Request $r) {
            $id = (string) $r['id'];
            $uid = get_current_user_id();
            $list = aterre_timers_all();
            foreach ($list as $i => $t) {
                if (($t['id'] ?? '') !== $id) continue;
                if ((int) ($t['user_id'] ?? 0) !== $uid && !current_user_can('manage_options')) {
                    return new WP_Error('aterre_tim_forbidden', 'ce timer n’est pas le tien', ['status' => 403]);
                }
                unset($list[$i]);
                aterre_timers_save($list);
                return rest_ensure_response(['deleted' => true]);
            }
            return new WP_Error('aterre_tim_not_found', 'timer inconnu', ['status' => 404]);
        },
    ]);
});
