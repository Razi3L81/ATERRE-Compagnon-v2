<?php
/**
 * Plugin Name: ATERRE – Packs de Voix
 * Description: Distribution des packs de voix du Compagnon ATERRE : les officiers publient un pack (JSON généré par ATERRE ADMIN), les membres l'importent en un clic. API /wp-json/aterre-voices/v1/packs.
 * Version: 1.1.2
 * Requires PHP: 7.4
 * Author: ATERRE
 * License: GPL-2.0-or-later
 */
if (!defined('ABSPATH')) exit;

const ATERRE_VOIX_DIR = 'aterre-voices';
const ATERRE_VOIX_OPT = 'aterre_voix_index';
const ATERRE_VOIX_MAX = 10;   // nombre max de packs conservés
const ATERRE_VOIX_SIZE = 8388608; // 8 Mo par pack

/* ----------------------------- Page d'administration : ATERRE Studio ----------------------------- */

add_action('admin_menu', function () {
    add_menu_page('ATERRE Studio', 'ATERRE Studio', 'manage_options', 'aterre-studio', 'aterre_voix_page', 'dashicons-microphone', 58);
});

add_action('admin_post_aterre_voix_upload', function () {
    if (!current_user_can('manage_options')) wp_die('Accès refusé');
    check_admin_referer('aterre_voix_upload');
    $f = $_FILES['pack'] ?? null;
    if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        wp_die('Fichier manquant ou invalide.');
    }
    if (($f['size'] ?? 0) > ATERRE_VOIX_SIZE) {
        wp_die('Pack trop volumineux (max 8 Mo).');
    }
    $pack = json_decode((string) file_get_contents($f['tmp_name']), true);
    try {
        $entry = aterre_voix_store(is_array($pack) ? $pack : []);
        wp_safe_redirect(admin_url('admin.php?page=aterre-studio&published=' . urlencode($entry['name'])));
    } catch (Exception $e) {
        wp_die('Pack refusé : ' . esc_html($e->getMessage()));
    }
    exit;
});

add_action('admin_post_aterre_voix_delete', function () {
    if (!current_user_can('manage_options')) wp_die('Accès refusé');
    $id = sanitize_title($_GET['id'] ?? '');
    check_admin_referer('aterre_voix_delete_' . $id);
    $idx = aterre_voix_index();
    foreach ($idx as $i => $e) {
        if (($e['id'] ?? '') === $id) {
            @unlink(aterre_voix_dir() . '/' . ($e['file'] ?? ''));
            unset($idx[$i]);
            aterre_voix_save_index($idx);
            break;
        }
    }
    wp_safe_redirect(admin_url('admin.php?page=aterre-studio&deleted=1'));
    exit;
});

function aterre_voix_page(): void {
    $idx = aterre_voix_index();
    if (isset($_GET['published'])) {
        echo '<div class="notice notice-success"><p>Pack publié : <b>' . esc_html($_GET['published']) . '</b> — les membres peuvent l’importer dans le Compagnon (⇩ Depuis le site).</p></div>';
    }
    if (isset($_GET['deleted'])) {
        echo '<div class="notice notice-info"><p>Pack retiré.</p></div>';
    }
    echo '<div class="wrap"><h1>🎙 ATERRE Studio</h1>';
    echo '<p>Bibliothèque des packs de voix du Compagnon ATERRE. La <b>génération</b> se fait localement (GPU) avec ATERRE Studio ; cette page <b>distribue</b> les packs aux membres.</p>';

    // Publication par fichier
    echo '<h2>Publier un pack</h2>';
    echo '<p>Exporte le pack depuis ATERRE Studio local (bouton « ⇩ Télécharger le pack ») puis dépose le fichier .json ici :</p>';
    echo '<form method="post" action="', esc_url(admin_url('admin-post.php')), '" enctype="multipart/form-data" style="margin-top:8px">';
    echo '<input type="hidden" name="action" value="aterre_voix_upload">';
    wp_nonce_field('aterre_voix_upload');
    echo '<input type="file" name="pack" accept=".json,application/json" required> ';
    submit_button('Publier ce pack', 'primary', 'submit', false);
    echo '</form>';

    // Packs publiés
    echo '<h2>Packs disponibles (' . count($idx) . ')</h2>';
    if (!$idx) {
        echo '<p><em>Aucun pack pour le moment.</em></p>';
    } else {
        echo '<table class="widefat striped" style="max-width:900px"><thead><tr>';
        echo '<th>Nom</th><th>Voix</th><th>Répliques</th><th>Date</th><th>Taille</th><th>Actions</th></tr></thead><tbody>';
        foreach ($idx as $e) {
            $url = esc_url(rest_url('aterre-voices/v1/packs/' . rawurlencode($e['id'] ?? '')));
            $del = wp_nonce_url(admin_url('admin-post.php?action=aterre_voix_delete&id=' . rawurlencode($e['id'] ?? '')), 'aterre_voix_delete_' . ($e['id'] ?? ''));
            echo '<tr><td><b>' . esc_html($e['name'] ?? '?') . '</b><br><code>' . esc_html($e['id'] ?? '') . '</code></td>';
            echo '<td>' . esc_html($e['voice'] ?? '?') . '</td><td>' . intval($e['count'] ?? 0) . '</td>';
            echo '<td>' . esc_html(substr((string) ($e['at'] ?? ''), 0, 10)) . '</td><td>' . esc_html(round(($e['size'] ?? 0) / 1e6, 1) . ' Mo') . '</td>';
            echo '<td><a class="button button-small" href="' . $url . '">⇩ Télécharger</a> ';
            echo '<a class="button button-small" style="color:#b32d2e;border-color:#b32d2e" href="' . esc_url($del) . '" onclick="return confirm(\'Retirer ce pack ? Les membres ne pourront plus le télécharger.\');">Retirer</a></td></tr>';
        }
        echo '</tbody></table>';
    }

    // Aide
    echo '<h2>Comment ça marche</h2>';
    echo '<ol style="max-width:760px">';
    echo '<li><b>Génération (local, GPU)</b> : lance <code>aterre-studio\lance-studio.ps1</code> — tire une voix, teste les 25 phrases, génère le pack.</li>';
    echo '<li><b>Distribution (ce site)</b> : publie le pack ici (ci-dessus, ou directement depuis ATERRE Studio avec « ⇪ Envoyer sur le site »).</li>';
    echo '<li><b>Membres</b> : dans le Compagnon → Réglages → Alertes & voix → <b>« ⇩ Depuis le site »</b> — un clic, la voix officielle est installée.</li>';
    echo '</ol>';
    echo '</div>';
}

/** Dossier de stockage (uploads/aterre-voices/), créé au besoin. */
function aterre_voix_dir(): string {
    $up = wp_upload_dir();
    $dir = trailingslashit($up['basedir']) . ATERRE_VOIX_DIR;
    if (!is_dir($dir)) wp_mkdir_p($dir);
    return $dir;
}

function aterre_voix_index(): array {
    $idx = get_option(ATERRE_VOIX_OPT, []);
    return is_array($idx) ? $idx : [];
}

function aterre_voix_save_index(array $idx): void {
    update_option(ATERRE_VOIX_OPT, array_values($idx), false);
}

/** Publie un pack (remplace celui du même id). Retourne l'entrée d'index. */
function aterre_voix_store(array $pack): array {
    $name = sanitize_text_field((string) ($pack['name'] ?? 'Pack'));
    $voice = sanitize_text_field((string) ($pack['voice'] ?? '?'));
    $lines = $pack['lines'] ?? null;
    if (!is_array($lines) || !count($lines)) {
        throw new Exception('aucune réplique dans ce pack');
    }
    // Id stable : slug du nom + empreinte de la date de génération (republish = remplacement).
    $id = sanitize_title($name . '-' . substr(md5((string) ($pack['at'] ?? '')), 0, 6));
    $json = wp_json_encode($pack, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!is_string($json) || strlen($json) > ATERRE_VOIX_SIZE) {
        throw new Exception('pack trop volumineux (max 8 Mo)');
    }
    $file = aterre_voix_dir() . '/' . $id . '.json';
    if (false === file_put_contents($file, $json)) {
        throw new Exception('écriture impossible dans uploads/' . ATERRE_VOIX_DIR);
    }
    $idx = aterre_voix_index();
    $entry = [
        'id' => $id, 'name' => $name, 'voice' => $voice,
        'count' => count($lines), 'at' => (string) ($pack['at'] ?? ''),
        'size' => strlen($json), 'file' => basename($file),
    ];
    // Le même pack regénéré (même nom) remplace l'ancienne entrée.
    $idx = array_values(array_filter($idx, fn($e) => ($e['name'] ?? '') !== $name));
    array_unshift($idx, $entry);
    // Garde-fou : on ne conserve que les ATERRE_VOIX_MAX plus récents.
    while (count($idx) > ATERRE_VOIX_MAX) {
        $old = array_pop($idx);
        @unlink(aterre_voix_dir() . '/' . ($old['file'] ?? ''));
    }
    aterre_voix_save_index($idx);
    return $entry;
}

add_action('rest_api_init', function () {
    // Liste publique des packs disponibles.
    register_rest_route('aterre-voices/v1', '/packs', [
        'methods' => 'GET', 'permission_callback' => '__return_true',
        'callback' => fn() => aterre_voix_index(),
    ]);

    // Contenu complet d'un pack (public).
    register_rest_route('aterre-voices/v1', '/packs/(?P<id>[a-z0-9_\-]+)', [
        'methods' => 'GET', 'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $r) {
            $id = sanitize_title($r['id']);
            foreach (aterre_voix_index() as $e) {
                if (($e['id'] ?? '') === $id) {
                    $file = aterre_voix_dir() . '/' . $e['file'];
                    if (is_readable($file)) {
                        $data = json_decode((string) file_get_contents($file), true);
                        if (is_array($data)) {
                            // Téléchargement direct : nom de fichier propre au lieu du JSON brut affiché.
                            $response = rest_ensure_response($data);
                            $response->header('Content-Disposition', 'attachment; filename="aterre-voices-pack.json"');
                            return $response;
                        }
                    }
                    return new WP_Error('aterre_voix_missing', 'pack introuvable sur le disque', ['status' => 404]);
                }
            }
            return new WP_Error('aterre_voix_not_found', 'pack inconnu', ['status' => 404]);
        },
    ]);

    // Publication (officiers) : body = le pack JSON tel qu'exporté par ATERRE ADMIN / l'app.
    register_rest_route('aterre-voices/v1', '/packs', [
        'methods' => 'POST',
        'permission_callback' => function () { return is_user_logged_in() && current_user_can('manage_options'); },
        'callback' => function (WP_REST_Request $r) {
            $pack = $r->get_json_params();
            if (!is_array($pack) || (($pack['app'] ?? '') !== 'aterre-voice-pack')) {
                return new WP_Error('aterre_voix_bad', 'JSON invalide (app != aterre-voice-pack)', ['status' => 400]);
            }
            try {
                $entry = aterre_voix_store($pack);
            } catch (Exception $e) {
                return new WP_Error('aterre_voix_error', $e->getMessage(), ['status' => 400]);
            }
            return rest_ensure_response(['published' => true, 'pack' => $entry]);
        },
    ]);

    // Retrait d'un pack (officiers).
    register_rest_route('aterre-voices/v1', '/packs/(?P<id>[a-z0-9_\-]+)', [
        'methods' => 'DELETE',
        'permission_callback' => function () { return is_user_logged_in() && current_user_can('manage_options'); },
        'callback' => function (WP_REST_Request $r) {
            $id = sanitize_title($r['id']);
            $idx = aterre_voix_index();
            foreach ($idx as $i => $e) {
                if (($e['id'] ?? '') === $id) {
                    @unlink(aterre_voix_dir() . '/' . ($e['file'] ?? ''));
                    unset($idx[$i]);
                    aterre_voix_save_index($idx);
                    return rest_ensure_response(['deleted' => true]);
                }
            }
            return new WP_Error('aterre_voix_not_found', 'pack inconnu', ['status' => 404]);
        },
    ]);
});
