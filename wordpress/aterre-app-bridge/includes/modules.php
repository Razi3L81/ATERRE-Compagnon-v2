<?php
if (!defined('ABSPATH')) exit;

/* ----------------------------------------------------------------------
   Modules proposés au Compagnon : écran « Réglages → ATERRE Compagnon »
   + route publique GET /wp-json/aterre/v1/app-modules
   Types : native (intégré à l'app) · frame (page web affichée dans l'app) · link (ouvre le navigateur)
   ---------------------------------------------------------------------- */

const ATERRE_BRIDGE_MODULES_OPTION = 'aterre_app_modules';

function aterre_bridge_default_modules(): array {
    // Ordre du menu : télémétrie et outils du jeu en dernier, juste avant le bouton HUD de l'application.
    return [
        ['id' => 'ships',     'label' => 'Prix des vaisseaux',  'type' => 'native', 'order' => 10],
        ['id' => 'loot',      'label' => 'Loot',                'type' => 'native', 'order' => 20],
        ['id' => 'timers',    'label' => 'Timers & HUD',        'type' => 'native', 'order' => 30],
        ['id' => 'versetime', 'label' => 'Verse Time',          'type' => 'native', 'order' => 40],
        ['id' => 'wikelo',    'label' => 'Wikelo’s Emporium',   'type' => 'native', 'order' => 50],
        ['id' => 'loaners',   'label' => 'Loaners',             'type' => 'native', 'order' => 60],
        ['id' => 'trade',     'label' => 'Trade Route',         'type' => 'native', 'order' => 70, 'needs' => 'UEXTR_Market'],
        ['id' => 'scminer',   'label' => 'SC Miner',            'type' => 'native', 'order' => 80, 'needs' => 'atsm_mining_rigs_catalog'],
        ['id' => 'agence',    'label' => 'L’agence',            'type' => 'native', 'order' => 90],
        ['id' => 'telemetry', 'label' => 'Télémétrie',          'type' => 'native', 'order' => 100],
        ['id' => 'gametools', 'label' => 'Traduction & Cache',  'type' => 'native', 'order' => 110],
    ];
}

function aterre_bridge_https_url($u): string {
    $u = esc_url_raw(trim((string) $u), ['https']);
    return $u ?: '';
}

/** Modules fusionnés (défauts + réglages enregistrés + modules personnalisés), triés. */
function aterre_bridge_modules(bool $only_enabled = false): array {
    $saved = get_option(ATERRE_BRIDGE_MODULES_OPTION, []);
    if (!is_array($saved)) $saved = [];
    $over = isset($saved['modules']) && is_array($saved['modules']) ? $saved['modules'] : [];
    $custom = isset($saved['custom']) && is_array($saved['custom']) ? $saved['custom'] : [];

    $fresh = ((int) ($saved['v'] ?? 1)) >= 2; // v1 : ancien ordre et ancien réglage SC Miner (page web) ignorés
    $out = [];
    foreach (aterre_bridge_default_modules() as $m) {
        $o = isset($over[$m['id']]) && is_array($over[$m['id']]) ? $over[$m['id']] : [];
        if (!$fresh) unset($o['order'], $o['type'], $o['url']);
        $available = empty($m['needs']) || function_exists($m['needs']) || class_exists($m['needs']);
        $m['available'] = $available;
        $m['enabled']   = $available && (array_key_exists('enabled', $o) ? (bool) $o['enabled'] : true);
        $m['order']     = isset($o['order']) ? (int) $o['order'] : (int) $m['order'];
        if (!empty($o['label'])) $m['label'] = (string) $o['label'];
        if (!empty($m['editable'])) {
            if (!empty($o['type']) && in_array($o['type'], ['frame', 'link'], true)) $m['type'] = $o['type'];
            if (!empty($o['url']) && true) $m['url'] = (string) $o['url'];
        }
        $out[] = $m;
    }
    foreach ($custom as $c) {
        if (!is_array($c) || empty($c['id']) || empty($c['label']) || empty($c['url'])) continue;
        $out[] = [
            'id' => (string) $c['id'], 'label' => (string) $c['label'],
            'type' => in_array($c['type'] ?? '', ['frame', 'link'], true) ? $c['type'] : 'link',
            'url' => (string) $c['url'], 'order' => (int) ($c['order'] ?? 500),
            'enabled' => !empty($c['enabled']), 'available' => true, 'custom' => true,
        ];
    }
    usort($out, function ($a, $b) { return $a['order'] <=> $b['order']; });
    if ($only_enabled) $out = array_values(array_filter($out, function ($m) { return $m['enabled'] && $m['available']; }));
    return $out;
}

add_action('rest_api_init', function () {
    register_rest_route('aterre/v1', '/app-modules', [
        'methods' => 'GET', 'permission_callback' => '__return_true',
        'callback' => function (WP_REST_Request $req) {
            $mods = [];
            foreach (aterre_bridge_modules(true) as $m) {
                $row = ['id' => $m['id'], 'label' => $m['label'], 'type' => $m['type'], 'order' => $m['order']];
                if ($m['type'] !== 'native') $row['url'] = $m['url'];
                $mods[] = $row;
            }
            return aterre_bridge_json($req, ['modules' => $mods], 60);
        },
    ]);
});

/* ------------------------------- Administration ------------------------------- */

add_action('admin_menu', function () {
    add_options_page('ATERRE Compagnon', 'ATERRE Compagnon', 'manage_options', 'aterre-compagnon', 'aterre_bridge_render_admin');
});

function aterre_bridge_render_admin() {
    if (!current_user_can('manage_options')) return;
    $mods = aterre_bridge_modules(false);
    $saved = !empty($_GET['saved']);
    $tr_err = isset($_GET['tr_err']) ? sanitize_text_field(wp_unslash($_GET['tr_err'])) : '';
    $tr_saved = get_option(ATERRE_BRIDGE_TR_OPTION, []);
    $tr_json = (is_array($tr_saved) && $tr_saved) ? wp_json_encode(array_values($tr_saved), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : '';
    ?>
    <div class="wrap">
      <h1>ATERRE Compagnon — modules envoyés à l’application</h1>
      <?php if ($tr_err !== ''): ?><div class="notice notice-error"><p>Sources de traduction non enregistrées : <?php echo esc_html($tr_err); ?></p></div><?php endif; ?>
      <?php if ($saved): ?><div class="notice notice-success is-dismissible"><p>Modules enregistrés. L’application les récupère à son prochain lancement (ou sous 10 minutes).</p></div><?php endif; ?>
      <p>Coche les modules proposés aux utilisateurs du Compagnon. Chacun peut ensuite en masquer dans les réglages de l’application.<br>
         <b>Natif</b> = intégré à l’application · <b>Page dans l’app</b> = site web affiché dans l’application · <b>Lien</b> = ouvre le navigateur.</p>
      <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
        <input type="hidden" name="action" value="aterre_save_modules">
        <?php wp_nonce_field('aterre_save_modules'); ?>
        <table class="widefat striped" style="max-width:980px">
          <thead><tr><th>Actif</th><th>Ordre</th><th>Nom affiché</th><th>Type</th><th>Adresse (https)</th><th></th></tr></thead>
          <tbody>
          <?php foreach ($mods as $m): $id = $m['id']; $custom = !empty($m['custom']); $editable = $custom || !empty($m['editable']); ?>
            <tr>
              <td><input type="checkbox" name="<?php echo $custom ? 'c[' . esc_attr($id) . '][enabled]' : 'm[' . esc_attr($id) . '][enabled]'; ?>" value="1" <?php checked($m['enabled']); disabled(!$m['available']); ?>></td>
              <td><input type="number" style="width:70px" name="<?php echo $custom ? 'c[' . esc_attr($id) . '][order]' : 'm[' . esc_attr($id) . '][order]'; ?>" value="<?php echo (int) $m['order']; ?>"></td>
              <td><input type="text" class="regular-text" name="<?php echo $custom ? 'c[' . esc_attr($id) . '][label]' : 'm[' . esc_attr($id) . '][label]'; ?>" value="<?php echo esc_attr($m['label']); ?>"></td>
              <td>
                <?php if ($editable): $base = $custom ? 'c[' . esc_attr($id) . '][type]' : 'm[' . esc_attr($id) . '][type]'; ?>
                  <select name="<?php echo $base; ?>">
                    <option value="frame" <?php selected($m['type'], 'frame'); ?>>Page dans l’app</option>
                    <option value="link" <?php selected($m['type'], 'link'); ?>>Lien (navigateur)</option>
                  </select>
                <?php else: ?>Natif<?php endif; ?>
              </td>
              <td>
                <?php if ($editable): ?>
                  <input type="url" class="regular-text" name="<?php echo $custom ? 'c[' . esc_attr($id) . '][url]' : 'm[' . esc_attr($id) . '][url]'; ?>" value="<?php echo esc_attr($m['url'] ?? ''); ?>" placeholder="https://…">
                <?php else: echo '—'; endif; ?>
              </td>
              <td>
                <?php if ($custom): ?><label><input type="checkbox" name="c[<?php echo esc_attr($id); ?>][delete]" value="1"> Supprimer</label><?php endif; ?>
                <?php if (!$m['available']): ?><em>plugin « <?php echo esc_html($id === 'trade' ? 'ATERRE - TRADE ROUTE' : ($id === 'scminer' ? 'ATERRE SC MINER' : 'requis')); ?> » inactif</em><?php endif; ?>
              </td>
            </tr>
          <?php endforeach; ?>
          <?php for ($n = 1; $n <= 3; $n++): ?>
            <tr>
              <td><input type="checkbox" name="new[<?php echo $n; ?>][enabled]" value="1" checked></td>
              <td><input type="number" style="width:70px" name="new[<?php echo $n; ?>][order]" value="<?php echo 500 + $n * 10; ?>"></td>
              <td><input type="text" class="regular-text" name="new[<?php echo $n; ?>][label]" placeholder="Nouveau module (nom)"></td>
              <td><select name="new[<?php echo $n; ?>][type]"><option value="frame">Page dans l’app</option><option value="link">Lien (navigateur)</option></select></td>
              <td><input type="url" class="regular-text" name="new[<?php echo $n; ?>][url]" placeholder="https://…"></td>
              <td><em>ajout</em></td>
            </tr>
          <?php endfor; ?>
          </tbody>
        </table>
        <h2 style="margin-top:28px">Sources de traduction (avancé)</h2>
        <p>Module « Traduction &amp; Cache » : laisse ce champ <b>vide</b> pour utiliser la liste intégrée à l’application (SCEFRA, français enrichi, Dymerz…).
           Sinon, colle un tableau JSON de sources : <code>id, label, language</code> (ex. <code>french_(france)</code>), <code>lang_label, url</code> (https, GitHub/GitLab/Codeberg ou ce site), <code>homepage, license, credit, note</code>.
           L’application télécharge le fichier à l’adresse indiquée, sans le modifier : respecte la licence de chaque traduction.</p>
        <textarea name="translations_json" rows="12" class="large-text code" spellcheck="false"><?php echo esc_textarea($tr_json); ?></textarea>
        <?php submit_button('Enregistrer'); ?>
      </form>
    </div>
    <?php
}

add_action('admin_post_aterre_save_modules', function () {
    if (!current_user_can('manage_options')) wp_die('Accès refusé.', 403);
    check_admin_referer('aterre_save_modules');

    $in  = isset($_POST['m']) && is_array($_POST['m']) ? wp_unslash($_POST['m']) : [];
    $cin = isset($_POST['c']) && is_array($_POST['c']) ? wp_unslash($_POST['c']) : [];
    $new = isset($_POST['new']) && is_array($_POST['new']) ? wp_unslash($_POST['new']) : [];

    $modules = [];
    foreach (aterre_bridge_default_modules() as $d) {
        $id = $d['id'];
        $r  = isset($in[$id]) && is_array($in[$id]) ? $in[$id] : [];
        $row = ['enabled' => !empty($r['enabled']), 'order' => (int) ($r['order'] ?? 0), 'label' => sanitize_text_field($r['label'] ?? '')];
        if (!empty($d['editable'])) {
            $row['type'] = in_array($r['type'] ?? '', ['frame', 'link'], true) ? $r['type'] : 'frame';
            $row['url']  = aterre_bridge_https_url($r['url'] ?? '') ?: ($d['url'] ?? '');
        }
        $modules[$id] = $row;
    }

    $custom = [];
    foreach ($cin as $id => $r) {
        if (!is_array($r) || !empty($r['delete'])) continue;
        $url = aterre_bridge_https_url($r['url'] ?? ''); $label = sanitize_text_field($r['label'] ?? '');
        if ($url === '' || $label === '') continue;
        $custom[] = ['id' => sanitize_key($id), 'label' => $label, 'type' => (($r['type'] ?? '') === 'frame') ? 'frame' : 'link', 'url' => $url, 'order' => (int) ($r['order'] ?? 500), 'enabled' => !empty($r['enabled'])];
    }
    foreach ($new as $r) {
        if (!is_array($r)) continue;
        $url = aterre_bridge_https_url($r['url'] ?? ''); $label = sanitize_text_field($r['label'] ?? '');
        if ($url === '' || $label === '') continue;
        $custom[] = ['id' => 'custom-' . sanitize_title($label), 'label' => $label, 'type' => (($r['type'] ?? '') === 'frame') ? 'frame' : 'link', 'url' => $url, 'order' => (int) ($r['order'] ?? 500), 'enabled' => !empty($r['enabled'])];
    }

    update_option(ATERRE_BRIDGE_MODULES_OPTION, ['v' => 2, 'modules' => $modules, 'custom' => $custom], false);

    $args = ['page' => 'aterre-compagnon', 'saved' => 1];
    $tj = trim((string) wp_unslash($_POST['translations_json'] ?? ''));
    if ($tj === '') {
        delete_option(ATERRE_BRIDGE_TR_OPTION);
    } else {
        $res = aterre_bridge_tr_sanitize($tj);
        if (is_string($res)) $args['tr_err'] = rawurlencode($res);
        else update_option(ATERRE_BRIDGE_TR_OPTION, $res, false);
    }
    wp_safe_redirect(add_query_arg($args, admin_url('options-general.php')));
    exit;
});
