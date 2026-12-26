<?php
if (!defined('ABSPATH')) exit;

/* ----------------------------------------------------------------------
   Pages « épurées » pour l'application : la page d'un plugin ATERRE sans l'en-tête,
   le menu ni le pied de page du thème.
   Adresse : https://ton-site/?aterre_app=miner   (ou trade)
   Ajouter un module : add_filter('aterre_bridge_app_pages', ...)
   ---------------------------------------------------------------------- */

function aterre_bridge_app_pages(): array {
    return apply_filters('aterre_bridge_app_pages', [
        'miner' => [
            'title'     => 'SC Miner',
            'shortcode' => '[aterre_scminer full_width="1" height="calc(100vh - 24px)" min_height="520px"]',
            'needs'     => 'atsm_get_settings',
        ],
        'trade' => [
            'title'     => 'Trade Route',
            'shortcode' => '[aterre_trade_routes]',
            'needs'     => 'UEXTR_Frontend',
        ],
    ]);
}

add_action('template_redirect', function () {
    if (empty($_GET['aterre_app'])) return;
    $slug  = sanitize_key(wp_unslash($_GET['aterre_app']));
    $pages = aterre_bridge_app_pages();
    if (!isset($pages[$slug])) return;
    $p = $pages[$slug];

    $needs = (string) ($p['needs'] ?? '');
    if ($needs !== '' && !function_exists($needs) && !class_exists($needs)) {
        status_header(404);
        nocache_headers();
        header('Content-Type: text/plain; charset=utf-8');
        echo 'Module indisponible : le plugin correspondant n’est pas actif.';
        exit;
    }

    show_admin_bar(false);
    nocache_headers();
    header('X-Robots-Tag: noindex, nofollow');
    header('Content-Type: text/html; charset=utf-8');

    // Le shortcode ajoute lui-même ses scripts et styles : on le rend avant wp_head().
    $content = do_shortcode((string) $p['shortcode']);
    ?>
<!doctype html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo('charset'); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title><?php echo esc_html($p['title'] ?? 'ATERRE'); ?></title>
<?php wp_head(); ?>
<style>
  html, body.aterre-app { margin: 0 !important; padding: 0 !important; background: #0a0c0f; color: #e8edf3; min-height: 100%; }
  body.aterre-app { overflow-x: hidden; }
  html { margin-top: 0 !important; }
</style>
</head>
<body class="aterre-app">
<?php echo $content; // phpcs:ignore WordPress.Security.EscapeOutput -- sortie de shortcodes de confiance ?>
<?php wp_footer(); ?>
</body>
</html>
    <?php
    exit;
}, 0);
