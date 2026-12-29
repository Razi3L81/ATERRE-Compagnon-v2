<?php
/**
 * Panneau d'administration : Réglages → ATERRE Reputation.
 * - Édition manuelle du catalogue (échelles, rangs, organisations) stocké en base.
 * - Bouton de synchronisation depuis une source JSON (même format que l'API REST).
 * - Réinitialisation sur les valeurs embarquées du plugin.
 */
if (!defined('ABSPATH')) exit;

add_action('admin_menu', function () {
    add_options_page('ATERRE Reputation', 'ATERRE Reputation', 'manage_options', 'aterre-reputation', 'aterre_rep_render_admin');
});

add_action('admin_post_aterre_rep_save', 'aterre_rep_handle_save');
add_action('admin_post_aterre_rep_sync', 'aterre_rep_handle_sync');
add_action('admin_post_aterre_rep_reset', 'aterre_rep_handle_reset');

/** Redirige vers la page avec un message de retour. */
function aterre_rep_redirect(string $msg): void {
    wp_safe_redirect(add_query_arg(['page' => 'aterre-reputation', 'aterre_rep_msg' => rawurlencode($msg)], admin_url('options-general.php')));
    exit;
}

function aterre_rep_handle_save(): void {
    if (!current_user_can('manage_options')) wp_die('Accès refusé');
    check_admin_referer('aterre_rep_save');

    // Échelles : scales[i] = [key, label, ranks[j][name, points]]
    $in = isset($_POST['scales']) && is_array($_POST['scales']) ? wp_unslash($_POST['scales']) : [];
    $scales = [];
    $seen = [];
    foreach ($in as $s) {
        $key = sanitize_key((string) ($s['key'] ?? ''));
        $label = sanitize_text_field((string) ($s['label'] ?? ''));
        if ($key === '' || isset($seen[$key])) continue;
        $ranks = [];
        foreach ((array) ($s['ranks'] ?? []) as $r) {
            $name = sanitize_text_field((string) ($r['name'] ?? ''));
            if ($name === '') continue;
            $ranks[] = ['name' => $name, 'points' => max(0, (int) ($r['points'] ?? 0))];
        }
        if (!count($ranks)) continue;
        usort($ranks, fn($a, $b) => $a['points'] <=> $b['points']);
        $scales[] = ['key' => $key, 'label' => $label !== '' ? $label : $key, 'ranks' => array_values($ranks)];
        $seen[$key] = true;
    }

    // Organisations : orgs[i] = [name, scale] — seules celles dont l'échelle existe sont gardées
    $orgs = [];
    foreach ((array) (wp_unslash($_POST['orgs'] ?? [])) as $o) {
        $name = sanitize_text_field((string) ($o['name'] ?? ''));
        $scale = sanitize_key((string) ($o['scale'] ?? ''));
        if ($name === '' || !isset($seen[$scale])) continue;
        $orgs[] = ['name' => $name, 'scale' => $scale];
    }
    usort($orgs, fn($a, $b) => strcasecmp($a['name'], $b['name']));

    if (!count($scales) || !count($orgs)) aterre_rep_redirect('erreur : au moins une échelle et une organisation sont requises');

    aterre_rep_save_data(['version' => ATERRE_REP_VERSION, 'updated' => gmdate('Y-m-d'), 'scales' => $scales, 'orgs' => $orgs]);
    aterre_rep_redirect('catalogue enregistré (' . count($orgs) . ' organisations, ' . count($scales) . ' échelles)');
}

function aterre_rep_handle_sync(): void {
    if (!current_user_can('manage_options')) wp_die('Accès refusé');
    check_admin_referer('aterre_rep_sync');
    update_option('aterre_rep_source_url', esc_url_raw((string) wp_unslash($_POST['source_url'] ?? '')), false);

    $res = aterre_rep_sync_task();
    aterre_rep_redirect(($res['ok'] ? '' : 'erreur : ') . $res['msg']);
}

/** Synchronisation du catalogue depuis l'URL source enregistrée. Retourne [ok, msg] — utilisée
 *  par la page d'admin du plugin et par le centre de synchronisation (ATERRE – Synchronisation). */
function aterre_rep_sync_task(): array {
    $url = (string) get_option('aterre_rep_source_url', '');
    if ($url === '') return ['ok' => false, 'msg' => "définis d'abord l'URL source (JSON au même format que l'API)"];
    $res = wp_remote_get($url, ['timeout' => 20]);
    if (is_wp_error($res)) return ['ok' => false, 'msg' => $res->get_error_message()];
    if ((int) wp_remote_retrieve_response_code($res) !== 200) return ['ok' => false, 'msg' => 'HTTP ' . wp_remote_retrieve_response_code($res)];
    $j = json_decode((string) wp_remote_retrieve_body($res), true);
    if (!is_array($j) || empty($j['scales']) || empty($j['orgs'])) return ['ok' => false, 'msg' => 'JSON invalide (clés « scales » et « orgs » attendues)'];

    $scales = [];
    foreach ((array) $j['scales'] as $s) {
        if (empty($s['key']) || empty($s['ranks'])) continue;
        $ranks = [];
        foreach ((array) $s['ranks'] as $r) {
            if (empty($r['name'])) continue;
            $ranks[] = ['name' => sanitize_text_field((string) $r['name']), 'points' => max(0, (int) ($r['points'] ?? 0))];
        }
        if (count($ranks)) $scales[] = ['key' => sanitize_key((string) $s['key']), 'label' => sanitize_text_field((string) ($s['label'] ?? $s['key'])), 'ranks' => $ranks];
    }
    $keys = array_column($scales, 'key');
    $orgs = [];
    foreach ((array) $j['orgs'] as $o) {
        if (empty($o['name']) || empty($o['scale']) || !in_array($o['scale'], $keys, true)) continue;
        $orgs[] = ['name' => sanitize_text_field((string) $o['name']), 'scale' => (string) $o['scale']];
    }
    if (!count($scales) || !count($orgs)) return ['ok' => false, 'msg' => 'données source incomplètes'];

    $version = sanitize_text_field((string) ($j['version'] ?? gmdate('Y.m.d')));
    aterre_rep_save_data([
        'version' => $version,
        'updated' => gmdate('Y-m-d'),
        'scales'  => $scales,
        'orgs'    => $orgs,
    ]);
    return ['ok' => true, 'msg' => count($orgs) . ' organisations, ' . count($scales) . ' échelles (v' . $version . ')'];
}

function aterre_rep_handle_reset(): void {
    if (!current_user_can('manage_options')) wp_die('Accès refusé');
    check_admin_referer('aterre_rep_reset');
    aterre_rep_save_data(aterre_rep_defaults());
    aterre_rep_redirect('valeurs embarquées du plugin restaurées');
}

function aterre_rep_render_admin(): void {
    if (!current_user_can('manage_options')) return;
    $data = aterre_rep_data();
    $src  = (string) get_option('aterre_rep_source_url', '');
    $msg  = isset($_GET['aterre_rep_msg']) ? sanitize_text_field((string) $_GET['aterre_rep_msg']) : '';
    $base = admin_url('options-general.php?page=aterre-reputation');
    ?>
    <div class="wrap">
        <h1>ATERRE Reputation</h1>
        <p>Catalogue servi à l'application <strong>ATERRE Compagnon</strong> sur
            <code>/wp-json/aterre-rep/v1/orgs</code> — <strong>v<?php echo esc_html((string) $data['version']); ?></strong>,
            <?php echo count($data['orgs']); ?> organisations, <?php echo count($data['scales']); ?> échelles,
            mis à jour le <?php echo esc_html((string) $data['updated']); ?>.</p>
        <?php if ($msg !== '') : ?><div class="notice notice-<?php echo strpos($msg, 'erreur') === 0 ? 'error' : 'success'; ?> is-dismissible"><p><?php echo esc_html($msg); ?></p></div><?php endif; ?>

        <h2 class="title">Synchronisation</h2>
        <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>" style="margin-bottom:6px">
            <input type="hidden" name="action" value="aterre_rep_sync">
            <?php wp_nonce_field('aterre_rep_sync'); ?>
            <table class="form-table" role="presentation">
                <tr><th scope="row"><label for="aterre_rep_source">URL source</label></th>
                <td><input type="url" id="aterre_rep_source" name="source_url" class="regular-text" value="<?php echo esc_attr($src); ?>" placeholder="https://…/orgs.json">
                <p class="description">Doit renvoyer un JSON <code>{ version, scales, orgs }</code> (même format que l'API).
                Laisser vide si tu édites uniquement à la main. Ex. : un fichier brut GitHub maintenu après les datamines.</p></td></tr>
            </table>
            <?php submit_button('↻ Synchroniser depuis la source', 'primary', 'submit', false); ?>
        </form>
        <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>" style="display:inline">
            <input type="hidden" name="action" value="aterre_rep_reset">
            <?php wp_nonce_field('aterre_rep_reset'); ?>
            <?php submit_button('Restaurer les valeurs embarquées', 'secondary', 'submit', false, ['onclick' => "return confirm('Remplacer le catalogue actuel par les valeurs embarquées du plugin ?')"]); ?>
        </form>

        <h2 class="title">Organisations</h2>
        <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
            <input type="hidden" name="action" value="aterre_rep_save">
            <?php wp_nonce_field('aterre_rep_save'); ?>
            <table class="widefat striped" id="aterre-rep-orgs" style="max-width:720px"><tbody>
            <?php foreach ((array) $data['orgs'] as $i => $o) : ?>
                <tr>
                    <td><input type="text" name="orgs[<?php echo $i; ?>][name]" class="regular-text" value="<?php echo esc_attr((string) $o['name']); ?>"></td>
                    <td><select name="orgs[<?php echo $i; ?>][scale]">
                        <?php foreach ((array) $data['scales'] as $s) : ?>
                            <option value="<?php echo esc_attr((string) $s['key']); ?>" <?php selected($s['key'], $o['scale']); ?>><?php echo esc_html((string) $s['key']); ?></option>
                        <?php endforeach; ?>
                    </select></td>
                    <td><button type="button" class="button" onclick="this.closest('tr').remove()">✕</button></td>
                </tr>
            <?php endforeach; ?>
            </tbody></table>
            <p><button type="button" class="button" id="aterre-rep-add-org">+ Ajouter une organisation</button></p>

            <h2 class="title">Échelles de rangs</h2>
            <div id="aterre-rep-scales">
            <?php foreach ((array) $data['scales'] as $i => $s) : ?>
                <fieldset class="aterre-rep-scale" data-si="<?php echo esc_attr((string) $i); ?>" style="border:1px solid #c3c4c7;padding:10px;margin-bottom:12px;max-width:720px">
                    <legend>Échelle</legend>
                    <input type="text" name="scales[<?php echo $i; ?>][key]" class="small-text" value="<?php echo esc_attr((string) $s['key']); ?>" title="Clé technique (utilisée par les organisations)" readonly>
                    <input type="text" name="scales[<?php echo $i; ?>][label]" class="regular-text" value="<?php echo esc_attr((string) $s['label']); ?>" placeholder="Libellé">
                    <div class="aterre-rep-ranks">
                    <?php foreach ((array) $s['ranks'] as $j => $r) : ?>
                        <div>
                            <input type="text" name="scales[<?php echo $i; ?>][ranks][<?php echo $j; ?>][name]" value="<?php echo esc_attr((string) $r['name']); ?>" placeholder="Nom du rang">
                            <input type="number" name="scales[<?php echo $i; ?>][ranks][<?php echo $j; ?>][points]" value="<?php echo esc_attr((string) $r['points']); ?>" min="0" step="1">
                            <button type="button" class="button" onclick="this.closest('div').remove()">✕</button>
                        </div>
                    <?php endforeach; ?>
                    </div>
                    <p><button type="button" class="button" onclick="aterreRepAddRank(this)">+ Ajouter un rang</button></p>
                </fieldset>
            <?php endforeach; ?>
            </div>
            <p><button type="button" class="button" id="aterre-rep-add-scale">+ Ajouter une échelle</button></p>
            <?php submit_button('Enregistrer le catalogue', 'primary'); ?>
        </form>
    </div>
    <script>
    // Index automatiques pour les nouvelles lignes (évite les collisions de noms de champs)
    function aterreRepNextIndex(root, sel, re) {
        let max = -1;
        root.querySelectorAll(sel).forEach((el) => {
            const m = el.name ? el.name.match(re) : null;
            if (m) max = Math.max(max, parseInt(m[1], 10));
        });
        return max + 1;
    }
    document.getElementById('aterre-rep-add-org').addEventListener('click', () => {
        const tb = document.querySelector('#aterre-rep-orgs tbody');
        const i = aterreRepNextIndex(tb, 'input[type=text]', /\[(-?\d+)\]\[name\]/);
        const tr = document.createElement('tr');
        tr.innerHTML = `<td><input type="text" class="regular-text" name="orgs[${i}][name]" placeholder="Nom de l'organisation"></td>
            <td><select name="orgs[${i}][scale]">${document.querySelector('#aterre-rep-orgs select') ? document.querySelector('#aterre-rep-orgs select').innerHTML : ''}</select></td>
            <td><button type="button" class="button" onclick="this.closest('tr').remove()">✕</button></td>`;
        tb.append(tr);
    });
    function aterreRepAddRank(btn) {
        const fs = btn.closest('fieldset'), ranks = fs.querySelector('.aterre-rep-ranks');
        const si = fs.dataset.si ?? '0';
        const j = aterreRepNextIndex(fs, 'input[name*="[ranks]"]', /\[ranks\]\[(-?\d+)\]/);
        const div = document.createElement('div');
        div.innerHTML = `<input type="text" name="scales[${si}][ranks][${j}][name]" placeholder="Nom du rang">
            <input type="number" name="scales[${si}][ranks][${j}][points]" value="0" min="0" step="1">
            <button type="button" class="button" onclick="this.closest('div').remove()">✕</button>`;
        ranks.append(div);
    }
    document.getElementById('aterre-rep-add-scale').addEventListener('click', () => {
        const wrap = document.getElementById('aterre-rep-scales');
        const i = aterreRepNextIndex(wrap, 'input[name^="scales"]', /^scales\[(-?\d+)\]/);
        const fs = document.createElement('fieldset');
        fs.className = 'aterre-rep-scale';
        fs.style.cssText = 'border:1px solid #c3c4c7;padding:10px;margin-bottom:12px;max-width:720px';
        fs.dataset.si = i;
        fs.innerHTML = `<legend>Échelle</legend>
            <input type="text" name="scales[${i}][key]" class="small-text" placeholder="cle-technique" title="Clé technique (utilisée par les organisations)">
            <input type="text" name="scales[${i}][label]" class="regular-text" placeholder="Libellé">
            <div class="aterre-rep-ranks">
                <div><input type="text" name="scales[${i}][ranks][0][name]" placeholder="Nom du rang">
                <input type="number" name="scales[${i}][ranks][0][points]" value="0" min="0" step="1">
                <button type="button" class="button" onclick="this.closest('div').remove()">✕</button></div>
            </div>`;
        const p = document.createElement('p');
        p.innerHTML = '<button type="button" class="button" onclick="aterreRepAddRank(this)">+ Ajouter un rang</button>';
        fs.append(p);
        wrap.append(fs);
    });
    </script>
    <?php
}
