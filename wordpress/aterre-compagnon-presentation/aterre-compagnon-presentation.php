<?php
/**
 * Plugin Name: ATERRE – Compagnon (présentation & téléchargement)
 * Description: Bloc de présentation de l'application ATERRE Compagnon (Star Citizen) : texte éditable, lien Microsoft Store, liens GitHub/GitLab (optionnels) et boutons des boutiques Linux (Flathub, Snap…). Utilisation : shortcode [aterre_compagnon] ou réglages dans Réglages → ATERRE Compagnon.
 * Version: 1.0.0
 * Requires PHP: 7.4
 * Author: ATERRE
 * License: GPL-2.0-or-later
 */
if (!defined('ABSPATH')) exit;

require_once __DIR__ . '/includes/settings.php';
require_once __DIR__ . '/includes/shortcode.php';
