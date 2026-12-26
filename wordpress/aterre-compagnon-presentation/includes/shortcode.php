<?php
/**
 * Shortcode [aterre_compagnon] : carte de présentation + boutons de téléchargement.
 * Tous les attributs sont optionnels et surchargent les réglages :
 * [aterre_compagnon titre="…" texte="…" store="…" github="…" gitlab="…"]
 */
if (!defined('ABSPATH')) exit;

/** Icônes SVG inline (sources officielles simplifiées, pas de requête externe). */
function aterre_cp_icons(): array {
    return [
        // Microsoft Store (quatre volets inclinés, style tuile)
        'store'  => '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.6 2.4h16.8c.66 0 1.2.54 1.2 1.2v16.8c0 .66-.54 1.2-1.2 1.2H3.6c-.66 0-1.2-.54-1.2-1.2V3.6c0-.66.54-1.2 1.2-1.2zm3 3v5.4h5.4V5.4H6.6zm7.8 0v5.4h6.6V5.4h-6.6zM6.6 13.2v5.4h5.4v-5.4H6.6zm7.8 0v5.4h6.6v-5.4h-6.6z" transform="skewX(-8)"/></svg>',
        // GitHub (octocat)
        'github' => '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.59.23 2.76.11 3.05.73.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .31.21.68.8.56A10.52 10.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/></svg>',
        // GitLab (tanuki)
        'gitlab' => '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M23.6 9.6l-.03-.09a.4.4 0 0 0-.36-.26h-4.7L16.4 3.4a.42.42 0 0 0-.8 0l-2.1 5.85h-3L8.4 3.4a.42.42 0 0 0-.8 0L5.5 9.25H.8a.4.4 0 0 0-.37.26.4.4 0 0 0-.02.24c0 .03.02.05.03.09l4.6 10.4a.9.9 0 0 0 .83.56h12.26a.9.9 0 0 0 .83-.56l4.6-10.4a.4.4 0 0 0 .03-.24z"/></svg>',
        // Linux (Tux simplifié)
        'linux'  => '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2c-2.4 0-4.1 1.9-4.1 4.6 0 1.8-.3 3.2-1.1 4.7-.8 1.5-1.9 3-2.7 4.7-.5 1-.8 2.1-.6 3 .2 1.1 1 1.9 2 2.3.9.3 1.4-.2 2.3 0 .8.1 1.5.5 2.4.7.9.2 1.9.2 2.9-.2.6-.2 1.3-.6 2.1-.5.7.1 1.4.4 2.2.1 1.2-.4 2-1.6 1.9-2.9-.1-1-.6-1.9-1.2-2.8-1.1-1.7-2.6-3.2-3.6-4.9-.7-1.3-1-2.6-1-4.2C14.5 4 13.8 2 12 2zm-1.5 4.9c.3 0 .5.4.5.8s-.2.8-.5.8-.5-.4-.5-.8.2-.8.5-.8zm3 0c.3 0 .5.4.5.8s-.2.8-.5.8-.5-.4-.5-.8.2-.8.5-.8zM11.9 10h.2c.4 0 .7.3.6.7l.4 1.2.9.3c.3.1.3.6-.1.6l-1.5.2c-.2 0-.4 0-.6-.2l-.5-.6c-.1-.2 0-.6.2-.6l.5-.2-.1-.7c0-.4.1-.7 0-.7z"/></svg>',
    ];
}

add_action('wp_enqueue_scripts', function () {
    wp_register_style('aterre-compagnon-pres', plugins_url('assets/presentation.css', dirname(__DIR__) . '/aterre-compagnon-presentation.php'), [], '1.0.0');
});

add_shortcode('aterre_compagnon', function ($atts) {
    $v  = aterre_cp_get();
    $a  = shortcode_atts([
        'titre'  => '', 'texte' => '', 'store' => '', 'github' => '', 'gitlab' => '', 'logo' => '', 'note' => '',
    ], $atts, 'aterre_compagnon');

    $titre      = $a['titre'] !== '' ? $a['titre'] : $v['titre'];
    $texte      = $a['texte'] !== '' ? wp_kses_post(wpautop($a['texte'])) : wpautop($v['texte']);
    $store      = $a['store'] !== '' ? esc_url_raw($a['store']) : $v['store_url'];
    $github     = $a['github'] !== '' ? esc_url_raw($a['github']) : $v['github_url'];
    $gitlab     = $a['gitlab'] !== '' ? esc_url_raw($a['gitlab']) : $v['gitlab_url'];
    $note       = $a['note'] !== '' ? $a['note'] : $v['note'];
    $linux      = aterre_cp_linux_items($v['linux_urls']);
    $logo       = $a['logo'] !== '' ? esc_url_raw($a['logo']) : $v['logo_url'];
    $ico        = aterre_cp_icons();

    $btn = function (string $href, string $icon, string $label, string $sub, bool $primary) use ($ico) {
        $cls = 'aterre-cp-btn' . ($primary ? ' is-primary' : '');
        return '<a class="' . esc_attr($cls) . '" href="' . esc_url($href) . '" target="_blank" rel="noopener">'
            . '<span class="aterre-cp-ico">' . $ico[$icon] . '</span>'
            . '<span class="aterre-cp-txt"><b>' . esc_html($label) . '</b><small>' . esc_html($sub) . '</small></span></a>';
    };

    $buttons = '';
    if ($store)  $buttons .= $btn($store, 'store', 'Microsoft Store', 'Windows', true);
    if ($github) $buttons .= $btn($github, 'github', 'GitHub', 'Code source', false);
    if ($gitlab) $buttons .= $btn($gitlab, 'gitlab', 'GitLab', 'Code source', false);
    foreach ($linux as $l) $buttons .= $btn($l['url'], 'linux', $l['label'], 'Linux', false);

    $logoHtml = $logo
        ? '<img class="aterre-cp-logo" src="' . esc_url($logo) . '" alt="' . esc_attr($titre) . '" width="72" height="72" loading="lazy">'
        : '<span class="aterre-cp-logo aterre-cp-monogram" aria-hidden="true">A</span>';

    $out = '<div class="aterre-cp">'
        . '<header class="aterre-cp-head">' . $logoHtml
        . '<div><h2 class="aterre-cp-title">' . esc_html($titre) . '</h2>'
        . '<p class="aterre-cp-sub">' . esc_html($v['sous_titre']) . '</p></div></header>'
        . '<div class="aterre-cp-texte">' . $texte . '</div>'
        . ($buttons !== '' ? '<div class="aterre-cp-btns">' . $buttons . '</div>' : '')
        . ($note !== '' ? '<p class="aterre-cp-note">' . esc_html($note) . '</p>' : '')
        . '</div>';

    wp_enqueue_style('aterre-compagnon-pres');
    return $out;
});
