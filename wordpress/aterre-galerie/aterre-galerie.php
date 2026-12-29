<?php
/**
 * Plugin Name: ATERRE – Galerie
 * Description: Galerie de HUD du Compagnon ATERRE : les membres déposent leurs dispositions (JSON exporté par l'app), l'équipe modère, l'app les installe en un clic via l'API /wp-json/aterre-gallery/v1/items.
 * Version: 1.0.0
 * Requires PHP: 7.4
 * Author: ATERRE
 * License: GPL-2.0-or-later
 */
if (!defined('ABSPATH')) exit;

const ATERRE_GAL_CPT = 'aterre_gal';

add_action('init', function () {
    register_post_type(ATERRE_GAL_CPT, [
        'labels' => ['name' => 'Galerie HUD', 'singular_name' => 'HUD partagé'],
        'public' => false, 'show_ui' => false, 'supports' => ['title', 'editor'],
        'capability_type' => 'post', 'map_meta_cap' => true,
    ]);
    register_post_meta(ATERRE_GAL_CPT, '_aterre_gal_kind', ['show_in_rest' => false, 'single' => true]);
    register_post_meta(ATERRE_GAL_CPT, '_aterre_gal_json', ['show_in_rest' => false, 'single' => true]);
    register_post_meta(ATERRE_GAL_CPT, '_aterre_gal_author', ['show_in_rest' => false, 'single' => true]);
    register_post_meta(ATERRE_GAL_CPT, '_aterre_gal_shot', ['show_in_rest' => false, 'single' => true]);
});

/* ------------------------------- API REST ------------------------------- */

add_action('rest_api_init', function () {
    register_rest_route('aterre-gallery/v1', '/items', [
        'methods' => 'GET', 'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            $q = get_posts([
                'post_type' => ATERRE_GAL_CPT, 'post_status' => 'publish', 'numberposts' => 100, 'orderby' => 'modified', 'order' => 'DESC',
            ]);
            $items = [];
            foreach ($q as $p) {
                $json = get_post_meta($p->ID, '_aterre_gal_json', true);
                $hud = json_decode((string) $json, true);
                if (!is_array($hud) || empty($hud['widgets'])) continue;
                $items[] = [
                    'id' => (int) $p->ID,
                    'title' => get_the_title($p),
                    'kind' => get_post_meta($p->ID, '_aterre_gal_kind', true) ?: 'hud',
                    'author' => get_post_meta($p->ID, '_aterre_gal_author', true) ?: '',
                    'updated' => get_post_modified_time('c', true, $p),
                    'hud' => $hud,
                ];
            }
            return rest_ensure_response(['items' => $items, 'updated' => gmdate('c')]);
        },
    ]);
    // Dépôt depuis l'app : authentification WordPress (Application Password), rôle capable de publier
    register_rest_route('aterre-gallery/v1', '/items', [
        'methods' => 'POST', 'permission_callback' => function () { return is_user_logged_in() && current_user_can('edit_posts'); },
        'callback' => function (WP_REST_Request $req) {
            $b = $req->get_json_params();
            $title = sanitize_text_field((string) ($b['title'] ?? ''));
            $json = $b['hud'] ?? null;
            if ($title === '' || !is_array($json) || empty($json['widgets'])) {
                return new WP_Error('bad', 'Titre ou HUD manquant', ['status' => 400]);
            }
            $id = wp_insert_post([
                'post_type' => ATERRE_GAL_CPT, 'post_status' => 'pending', 'post_title' => $title,
                'post_author' => get_current_user_id(),
            ]);
            if (!$id || is_wp_error($id)) return new WP_Error('save', 'Enregistrement impossible', ['status' => 500]);
            update_post_meta($id, '_aterre_gal_json', wp_json_encode($json));
            update_post_meta($id, '_aterre_gal_kind', in_array($b['kind'] ?? '', ['hud', 'theme'], true) ? $b['kind'] : 'hud');
            update_post_meta($id, '_aterre_gal_author', sanitize_text_field((string) ($b['author'] ?? wp_get_current_user()->display_name)));
            update_post_meta($id, '_aterre_gal_shot', esc_url_raw((string) ($b['screenshot'] ?? '')));
            return rest_ensure_response(['ok' => true, 'id' => (int) $id, 'status' => 'pending']);
        },
    ]);
});

/* ------------------------------- Administration ------------------------------- */

add_action('admin_menu', function () {
    add_menu_page('ATERRE – Galerie', 'ATERRE Galerie', 'manage_options', 'aterre-galerie', 'aterre_gal_render_admin', 'dashicons-format-gallery', 59);
});

function aterre_gal_render_admin(): void {
    if (!current_user_can('manage_options')) return;

    // Approbation / suppression
    if (isset($_GET['approve'], $_GET['_wpnonce']) && wp_verify_nonce($_GET['_wpnonce'], 'aterre_gal_approve')) {
        $p = get_post((int) $_GET['approve']);
        if ($p && $p->post_type === ATERRE_GAL_CPT) wp_update_post(['ID' => $p->ID, 'post_status' => 'publish']);
        echo '<div class="notice notice-success is-dismissible"><p>HUD publié dans la galerie.</p></div>';
    }
    if (isset($_GET['trash'], $_GET['_wpnonce']) && wp_verify_nonce($_GET['_wpnonce'], 'aterre_gal_trash')) {
        wp_trash_post((int) $_GET['trash']);
        echo '<div class="notice notice-success is-dismissible"><p>HUD retiré.</p></div>';
    }

    // Import manuel (fichier JSON exporté par l'app)
    if ($_SERVER['REQUEST_METHOD'] === 'POST' && check_admin_referer('aterre_gal_import')) {
        $title = sanitize_text_field(wp_unslash($_POST['title'] ?? ''));
        $kind = in_array($_POST['kind'] ?? '', ['hud', 'theme'], true) ? $_POST['kind'] : 'hud';
        $raw = '';
        if (!empty($_FILES['json']['tmp_name']) && is_uploaded_file($_FILES['json']['tmp_name'])) {
            $raw = (string) file_get_contents($_FILES['json']['tmp_name']);
        } else {
            $raw = trim((string) wp_unslash($_POST['json'] ?? ''));
        }
        $hud = json_decode($raw, true);
        if (is_array($hud) && ($hud['app'] ?? '') === 'aterre-hud') $hud = $hud['hud'] ?? null; // export complet de l'app
        if ($title !== '' && is_array($hud) && !empty($hud['widgets'])) {
            $id = wp_insert_post(['post_type' => ATERRE_GAL_CPT, 'post_status' => 'publish', 'post_title' => $title]);
            if ($id) {
                update_post_meta($id, '_aterre_gal_json', wp_json_encode($hud));
                update_post_meta($id, '_aterre_gal_kind', $kind);
                update_post_meta($id, '_aterre_gal_author', sanitize_text_field(wp_unslash($_POST['author'] ?? '')));
                update_post_meta($id, '_aterre_gal_shot', esc_url_raw(wp_unslash($_POST['screenshot'] ?? '')));
                echo '<div class="notice notice-success is-dismissible"><p>HUD importé et publié.</p></div>';
            }
        } else {
            echo '<div class="notice notice-error is-dismissible"><p>Titre ou JSON invalide (il faut un HUD avec des widgets).</p></div>';
        }
    }

    $pending = get_posts(['post_type' => ATERRE_GAL_CPT, 'post_status' => 'pending', 'numberposts' => -1]);
    $pub = get_posts(['post_type' => ATERRE_GAL_CPT, 'post_status' => 'publish', 'numberposts' => -1, 'orderby' => 'modified', 'order' => 'DESC']);
    $n = fn (int $id, string $a): string => wp_nonce_url(admin_url("admin.php?page=aterre-galerie&$a=$id"), "aterre_gal_$a");
    ?>
    <div class="wrap">
      <h1>ATERRE – Galerie</h1>
      <p>Les membres déposent leurs HUD depuis l'application (bouton « Partager mon HUD ») ; ils arrivent ici en <b>attente</b>.
         Publie-les pour que tout le monde puisse les installer en un clic.</p>

      <h2>Déposer un HUD manuellement</h2>
      <form method="post" enctype="multipart/form-data" style="max-width:720px">
        <?php wp_nonce_field('aterre_gal_import'); ?>
        <table class="form-table">
          <tr><th>Nom affiché</th><td><input type="text" name="title" class="regular-text" required placeholder="ex. Combat — Intercepteur"></td></tr>
          <tr><th>Auteur</th><td><input type="text" name="author" class="regular-text" placeholder="pseudo"></td></tr>
          <tr><th>Type</th><td><select name="kind"><option value="hud">HUD complet</option><option value="theme">Thème (bientôt)</option></select></td></tr>
          <tr><th>Fichier JSON</th><td><input type="file" name="json" accept=".json,application/json"> <span class="description">ou colle le JSON :</span><br><textarea name="json" rows="5" class="large-text code" spellcheck="false"></textarea></td></tr>
          <tr><th>Capture d'écran (URL)</th><td><input type="url" name="screenshot" class="regular-text" placeholder="https://…/capture.png"></td></tr>
        </table>
        <?php submit_button('Importer et publier'); ?>
      </form>

      <?php if ($pending): ?>
      <h2>En attente de modération (<?php echo count($pending); ?>)</h2>
      <table class="widefat striped"><thead><tr><th>Nom</th><th>Auteur</th><th>Déposé le</th><th>Widgets</th><th></th></tr></thead><tbody>
      <?php foreach ($pending as $p): $j = json_decode((string) get_post_meta($p->ID, '_aterre_gal_json', true), true); ?>
        <tr>
          <td><b><?php echo esc_html(get_the_title($p)); ?></b></td>
          <td><?php echo esc_html(get_post_meta($p->ID, '_aterre_gal_author', true)); ?></td>
          <td><?php echo esc_html(get_the_date('', $p)); ?></td>
          <td><?php echo is_array($j) ? count($j['widgets'] ?? []) : '—'; ?></td>
          <td>
            <a class="button button-primary" href="<?php echo esc_url($n((int) $p->ID, 'approve')); ?>">Publier</a>
            <a class="button" href="<?php echo esc_url($n((int) $p->ID, 'trash')); ?>">Retirer</a>
          </td>
        </tr>
      <?php endforeach; ?>
      </tbody></table>
      <?php endif; ?>

      <h2>Publiés (<?php echo count($pub); ?>)</h2>
      <table class="widefat striped"><thead><tr><th>Nom</th><th>Auteur</th><th>Type</th><th>MàJ</th><th>Widgets</th><th></th></tr></thead><tbody>
      <?php foreach ($pub as $p): $j = json_decode((string) get_post_meta($p->ID, '_aterre_gal_json', true), true); ?>
        <tr>
          <td><b><?php echo esc_html(get_the_title($p)); ?></b></td>
          <td><?php echo esc_html(get_post_meta($p->ID, '_aterre_gal_author', true)); ?></td>
          <td><?php echo esc_html(get_post_meta($p->ID, '_aterre_gal_kind', true) ?: 'hud'); ?></td>
          <td><?php echo esc_html(get_post_modified_time('d/m/Y H:i', true, $p)); ?></td>
          <td><?php echo is_array($j) ? count($j['widgets'] ?? []) : '—'; ?></td>
          <td><a class="button" href="<?php echo esc_url($n((int) $p->ID, 'trash')); ?>">Retirer</a></td>
        </tr>
      <?php endforeach; ?>
      </tbody></table>
    </div>
    <?php
}
