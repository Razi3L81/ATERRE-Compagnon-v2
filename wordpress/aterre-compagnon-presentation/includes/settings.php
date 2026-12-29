<?php
/**
 * Réglages : Réglages → ATERRE Compagnon – Releases.
 * Tout est éditable depuis l'admin ; le shortcode [aterre_compagnon] peut surcharger chaque valeur.
 */
if (!defined('ABSPATH')) exit;

const ATERRE_CP_OPT = 'aterre_compagnon_pres';

/** Valeurs par défaut. */
function aterre_cp_defaults(): array {
    return [
        'titre'      => 'ATERRE Compagnon',
        'sous_titre' => 'Compagnon Star Citizen de la guilde ATERRE',
        'texte'      => "<p>Tu pilotes, tu trades, tu mines ? Le <strong>Compagnon ATERRE</strong> t'accompagne en jeu et hors jeu : "
                        . '<strong>HUD graphique</strong> (télémétrie live, quantum, boucliers, énergie, armes), <strong>timers</strong> '
                        . '(Hangar exécutif, Porte du Vault, imprimantes, compboards), <strong>routes de trading</strong> pas à pas '
                        . 'et raccourcis clavier intégrés.</p>'
                        . '<p>Il se connecte au service local de Star Citizen : <strong>toutes les données restent sur ton PC</strong>.</p>',
        'store_url'  => '',
        'github_url' => '',
        'gitlab_url' => '',
        // Boutiques Linux : une ligne par boutique, format "Label | URL"
        'linux_urls' => '',
        'logo_url'   => '',
        'note'       => 'Gratuit — les mises à jour arrivent automatiquement.',
    ];
}

function aterre_cp_get(): array {
    $saved = get_option(ATERRE_CP_OPT, []);
    return array_merge(aterre_cp_defaults(), is_array($saved) ? $saved : []);
}

/** Analyse la liste des boutiques Linux : "Label | URL" par ligne. */
function aterre_cp_linux_items(string $raw): array {
    $out = [];
    foreach (preg_split('/\r\n|\r|\n/', $raw) as $line) {
        $line = trim($line);
        if ($line === '') continue;
        $parts = array_map('trim', explode('|', $line, 2));
        $label = $parts[0] !== '' ? $parts[0] : 'Boutique Linux';
        $url   = isset($parts[1]) ? esc_url_raw($parts[1]) : '';
        if ($url === '') continue;
        $out[] = ['label' => sanitize_text_field($label), 'url' => $url];
    }
    return $out;
}

add_action('admin_menu', function () {
    add_options_page(
        'ATERRE Compagnon – Releases',
        'ATERRE Compagnon – Releases',
        'manage_options',
        'aterre-compagnon-pres',
        'aterre_cp_render_settings'
    );
});

add_action('admin_init', function () {
    register_setting('aterre_cp', ATERRE_CP_OPT, [
        'type' => 'array',
        'sanitize_callback' => function ($in) {
            $d = aterre_cp_defaults();
            $in = is_array($in) ? $in : [];
            return [
                'titre'      => sanitize_text_field($in['titre'] ?? $d['titre']),
                'sous_titre' => sanitize_text_field($in['sous_titre'] ?? $d['sous_titre']),
                'texte'      => wp_kses_post($in['texte'] ?? $d['texte']),
                'store_url'  => esc_url_raw($in['store_url'] ?? ''),
                'github_url' => esc_url_raw($in['github_url'] ?? ''),
                'gitlab_url' => esc_url_raw($in['gitlab_url'] ?? ''),
                'linux_urls' => sanitize_textarea_field($in['linux_urls'] ?? ''),
                'logo_url'   => esc_url_raw($in['logo_url'] ?? ''),
                'note'       => sanitize_text_field($in['note'] ?? ''),
            ];
        },
    ]);
});

function aterre_cp_render_settings() {
    if (!current_user_can('manage_options')) return;
    $v = aterre_cp_get();
    ?>
    <div class="wrap">
        <h1>ATERRE Compagnon – Releases</h1>
        <p class="description">Contenu affiché par le shortcode <code>[aterre_compagnon]</code> (insérable dans n'importe quelle page).
            Laisser un lien vide masque le bouton correspondant.</p>
        <form method="post" action="options.php">
            <?php settings_fields('aterre_cp'); ?>
            <table class="form-table" role="presentation">
                <tr><th scope="row"><label for="aterre-cp-titre">Titre</label></th>
                    <td><input id="aterre-cp-titre" name="<?php echo ATERRE_CP_OPT; ?>[titre]" type="text" class="regular-text" value="<?php echo esc_attr($v['titre']); ?>"></td></tr>
                <tr><th scope="row"><label for="aterre-cp-soustitre">Sous-titre</label></th>
                    <td><input id="aterre-cp-soustitre" name="<?php echo ATERRE_CP_OPT; ?>[sous_titre]" type="text" class="regular-text" value="<?php echo esc_attr($v['sous_titre']); ?>"></td></tr>
                <tr><th scope="row"><label for="aterre-cp-texte">Texte de présentation</label></th>
                    <td><?php wp_editor($v['texte'], 'aterre-cp-texte', ['textarea_name' => ATERRE_CP_OPT . '[texte]', 'teeny' => true, 'media_buttons' => false, 'textarea_rows' => 9]); ?>
                        <p class="description">HTML simple autorisé (p, strong, em, listes…).</p></td></tr>
                <tr><th scope="row"><label for="aterre-cp-store">Microsoft Store (URL)</label></th>
                    <td><input id="aterre-cp-store" name="<?php echo ATERRE_CP_OPT; ?>[store_url]" type="url" class="regular-text code" placeholder="https://apps.microsoft.com/detail/…" value="<?php echo esc_attr($v['store_url']); ?>">
                        <p class="description">Affiche le bouton « Obtenir sur le Microsoft Store ».</p></td></tr>
                <tr><th scope="row"><label for="aterre-cp-github">GitHub (URL, optionnel)</label></th>
                    <td><input id="aterre-cp-github" name="<?php echo ATERRE_CP_OPT; ?>[github_url]" type="url" class="regular-text code" placeholder="https://github.com/…" value="<?php echo esc_attr($v['github_url']); ?>"></td></tr>
                <tr><th scope="row"><label for="aterre-cp-gitlab">GitLab (URL, optionnel)</label></th>
                    <td><input id="aterre-cp-gitlab" name="<?php echo ATERRE_CP_OPT; ?>[gitlab_url]" type="url" class="regular-text code" placeholder="https://gitlab.exemple.fr/…" value="<?php echo esc_attr($v['gitlab_url']); ?>"></td></tr>
                <tr><th scope="row"><label for="aterre-cp-linux">Boutiques Linux (optionnel)</label></th>
                    <td><textarea id="aterre-cp-linux" name="<?php echo ATERRE_CP_OPT; ?>[linux_urls]" rows="4" class="large-text code" placeholder="Flathub | https://flathub.org/apps/…&#10;Snap Store | https://snapcraft.io/…"><?php echo esc_textarea($v['linux_urls']); ?></textarea>
                        <p class="description">Une ligne par boutique, au format <code>Label | URL</code>. Laisser vide pour masquer la section Linux (prévu pour plus tard).</p></td></tr>
                <tr><th scope="row"><label for="aterre-cp-logo">Logo de l'app (URL image, optionnel)</label></th>
                    <td><input id="aterre-cp-logo" name="<?php echo ATERRE_CP_OPT; ?>[logo_url]" type="url" class="regular-text code" value="<?php echo esc_attr($v['logo_url']); ?>">
                        <p class="description">Image carrée (PNG ~256×256). Vide = monogramme « A » stylisé.</p></td></tr>
                <tr><th scope="row"><label for="aterre-cp-note">Note affichée sous les boutons</label></th>
                    <td><input id="aterre-cp-note" name="<?php echo ATERRE_CP_OPT; ?>[note]" type="text" class="regular-text" value="<?php echo esc_attr($v['note']); ?>"></td></tr>
            </table>
            <?php submit_button('Enregistrer'); ?>
        </form>
    </div>
    <?php
}
