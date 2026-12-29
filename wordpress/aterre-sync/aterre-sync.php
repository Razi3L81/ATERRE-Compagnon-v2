<?php
/**
 * Plugin Name: ATERRE – Synchronisation
 * Description: Tableau de bord unique pour synchroniser d'un seul clic tous les plugins ATERRE qui exposent des tâches (filtre aterre_sync_tasks). Page Réglages → ATERRE Synchronisation et widget du tableau de bord, exécution tâche par tâche pour éviter les dépassements de délai.
 * Version: 1.0.0
 * Requires PHP: 7.4
 * Author: ATERRE
 * License: GPL-2.0-or-later
 */
if (!defined('ABSPATH')) exit;

const ATERRE_SYNC_LAST_OPTION = 'aterre_sync_last';

/** Tâches déclarées par les plugins ATERRE : [ ['id'=>…, 'label'=>…, 'cb'=>callable], … ] */
function aterre_sync_tasks(): array {
    $tasks = apply_filters('aterre_sync_tasks', []);
    $out = [];
    $seen = [];
    foreach ((array) $tasks as $t) {
        if (!is_array($t)) continue;
        $id = sanitize_key((string) ($t['id'] ?? ''));
        $cb = $t['cb'] ?? null;
        if ($id === '' || !is_callable($cb) || !empty($seen[$id])) continue;
        $seen[$id] = 1;
        $out[] = ['id' => $id, 'label' => sanitize_text_field((string) ($t['label'] ?? $id)), 'cb' => $cb];
    }
    return $out;
}

function aterre_sync_last(): array {
    $v = get_option(ATERRE_SYNC_LAST_OPTION, []);
    return is_array($v) ? $v : [];
}

/** Exécute une tâche et note l'horodatage. Retourne [ok, msg, s]. */
function aterre_sync_run_task(string $id): array {
    foreach (aterre_sync_tasks() as $t) {
        if ($t['id'] !== $id) continue;
        $t0 = microtime(true);
        $res = call_user_func($t['cb']);
        $res = is_array($res) ? $res : [];
        $ok = !empty($res['ok']);
        $msg = (string) ($res['msg'] ?? ($ok ? 'Terminé' : 'Échec'));
        $last = aterre_sync_last();
        if ($ok) {
            $last[$id] = time();
            update_option(ATERRE_SYNC_LAST_OPTION, $last, false);
        }
        return ['ok' => $ok, 'msg' => $msg, 's' => round(microtime(true) - $t0, 1)];
    }
    return ['ok' => false, 'msg' => 'tâche inconnue', 's' => 0];
}

add_action('wp_ajax_aterre_sync_run', function () {
    if (!current_user_can('manage_options')) wp_send_json_error(['msg' => 'Accès refusé'], 403);
    check_ajax_referer('aterre_sync', 'nonce');
    if (function_exists('set_time_limit')) @set_time_limit(300);
    $id = isset($_POST['task']) ? sanitize_key((string) $_POST['task']) : '';
    if ($id === '') wp_send_json_error(['msg' => 'tâche manquante']);
    wp_send_json_success(aterre_sync_run_task($id));
});

function aterre_sync_render_page(): void {
    if (!current_user_can('manage_options')) return;
    $tasks = aterre_sync_tasks();
    $last = aterre_sync_last();
    ?>
    <div class="wrap">
      <h1>ATERRE – Synchronisation</h1>
      <p>Synchronise en une fois tous les plugins ATERRE qui déclarent des tâches. Chaque tâche s'exécute l'une après l'autre ;
         le résultat s'affiche en direct. Les plugins sans tâche déclarée (éditables à la main) n'apparaissent pas ici.</p>
      <?php if (!$tasks): ?>
        <div class="notice notice-warning"><p>Aucune tâche déclarée. Les plugins ATERRE compatibles s'inscrivent via le filtre <code>aterre_sync_tasks</code>.</p></div>
      <?php else: ?>
        <p><button class="button button-primary button-hero" id="aterre-sync-all">↻ Tout synchroniser</button>
           <span id="aterre-sync-progress" style="margin-left:12px;color:#646970"></span></p>
        <table class="widefat striped" id="aterre-sync-table" style="max-width:860px">
          <thead><tr><th style="width:28px"></th><th>Tâche</th><th style="width:220px">Dernière synchronisation</th><th style="width:120px"></th><th>Résultat</th></tr></thead>
          <tbody>
          <?php foreach ($tasks as $t): $ts = $last[$t['id']] ?? 0; ?>
            <tr data-task="<?php echo esc_attr($t['id']); ?>">
              <td class="aterre-st">—</td>
              <td><?php echo esc_html($t['label']); ?></td>
              <td><?php echo $ts ? esc_html(wp_date('d/m/Y H:i', $ts)) : '<em>jamais</em>'; ?></td>
              <td><button class="button aterre-sync-one">Synchroniser</button></td>
              <td class="aterre-res"></td>
            </tr>
          <?php endforeach; ?>
          </tbody>
        </table>
      <?php endif; ?>
    </div>
    <script>
    (function () {
      var btnAll = document.getElementById('aterre-sync-all');
      var progress = document.getElementById('aterre-sync-progress');
      var nonce = '<?php echo esc_js(wp_create_nonce('aterre_sync')); ?>';

      function runRow(row, done) {
        var st = row.querySelector('.aterre-st'), res = row.querySelector('.aterre-res');
        st.textContent = '⟳'; res.textContent = 'en cours…';
        var body = new URLSearchParams({ action: 'aterre_sync_run', nonce: nonce, task: row.dataset.task });
        fetch('<?php echo esc_url(admin_url('admin-ajax.php')); ?>', { method: 'POST', credentials: 'same-origin', body: body })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            var d = (j && j.data) || {};
            if (j && j.success) {
              st.textContent = '✔'; st.style.color = '#00a32a';
              res.textContent = d.msg + ' (' + d.s + ' s)';
              var td = row.children[2]; if (td) td.textContent = 'à l’instant';
            } else {
              st.textContent = '✖'; st.style.color = '#b32d2e';
              res.textContent = d.msg || 'erreur';
            }
          })
          .catch(function () { st.textContent = '✖'; st.style.color = '#b32d2e'; res.textContent = 'erreur réseau'; })
          .finally(done);
      }
      function runAll(rows, i) {
        if (i >= rows.length) { progress.textContent = 'Terminé.'; btnAll.disabled = false; return; }
        progress.textContent = (i + 1) + ' / ' + rows.length + '…';
        runRow(rows[i], function () { runAll(rows, i + 1); });
      }
      if (btnAll) btnAll.addEventListener('click', function () {
        btnAll.disabled = true;
        runAll([].slice.call(document.querySelectorAll('#aterre-sync-table tbody tr')), 0);
      });
      [].slice.call(document.querySelectorAll('.aterre-sync-one')).forEach(function (b) {
        b.addEventListener('click', function () {
          b.disabled = true;
          var row = b.closest('tr');
          runRow(row, function () { b.disabled = false; });
        });
      });
    })();
    </script>
    <?php
}

/* ----------------- Adaptateurs : plugins ATERRE qui synchronisent -----------------
   Chaque adaptateur appelle les fonctions internes du plugin concerné (chargées car actif),
   et ramène tout au format [ok, msg]. Les plugins sans synchronisation automatique
   (contenus édités à la main, pages web) n'ont rien à déclarer. */

add_filter('aterre_sync_tasks', function ($tasks) {
    if (function_exists('aterre_ln_sync_step'))
        $tasks[] = ['id' => 'loaners', 'label' => 'Fiches vaisseaux (Pledges & Loaners)', 'cb' => 'aterre_sync_task_loaners'];
    if (function_exists('aterre_rep_sync_task'))
        $tasks[] = ['id' => 'reputation', 'label' => 'Réputations : catalogue des organisations', 'cb' => 'aterre_rep_sync_task'];
    if (function_exists('atsc_run_sync'))
        $tasks[] = ['id' => 'scdb', 'label' => 'SCDB : objets, vaisseaux & localisations', 'cb' => 'aterre_sync_task_scdb'];
    if (function_exists('atsm_run_sync'))
        $tasks[] = ['id' => 'scminer', 'label' => 'SC Miner : catalogue des rigs de minage', 'cb' => 'aterre_sync_task_scminer'];
    return $tasks;
});

/** ATERRE – Pledges & Loaners : pagination complète de l'API du Star Citizen Wiki. */
function aterre_sync_task_loaners(): array {
    $page = 1;
    do {
        $r = aterre_ln_sync_step($page);
        if (empty($r['ok'])) return ['ok' => false, 'msg' => 'page ' . $page . ' : ' . ($r['error'] ?? 'erreur')];
        $page = (int) $r['page'] + 1;
        if ($page > 200) return ['ok' => false, 'msg' => 'trop de pages (200) — abandon'];
    } while (empty($r['done']));
    return ['ok' => true, 'msg' => $r['count'] . ' fiches (' . $r['page'] . '/' . $r['last'] . ' pages)'];
}

/** ATERRE SCDB : objets, vaisseaux et localisations depuis l'API du Star Citizen Wiki. */
function aterre_sync_task_scdb(): array {
    $r = atsc_run_sync(true);
    $msg = (string) ($r['message'] ?? 'Terminé');
    if (!empty($r['ok']) && isset($r['added'], $r['updated'])) $msg .= ' ' . (int) $r['added'] . ' ajout(s), ' . (int) $r['updated'] . ' maj.';
    if (!empty($r['errors']) && is_array($r['errors'])) $msg .= ' Erreurs : ' . count($r['errors']);
    return ['ok' => !empty($r['ok']), 'msg' => $msg];
}

/** ATERRE SC Miner : synchronisation synchrone (le worker de fond reste utilisé par l'admin du plugin). */
function aterre_sync_task_scminer(): array {
    $r = atsm_run_sync('manual');
    if (is_wp_error($r)) return ['ok' => false, 'msg' => $r->get_error_message()];
    return ['ok' => true, 'msg' => 'catalogue des rigs synchronisé'];
}

add_action('admin_menu', function () {
    add_options_page('ATERRE – Synchronisation', 'ATERRE Synchronisation', 'manage_options', 'aterre-sync', 'aterre_sync_render_page');
});

add_action('wp_dashboard_setup', function () {
    if (!current_user_can('manage_options')) return;
    $tasks = aterre_sync_tasks();
    if (!$tasks) return;
    wp_add_dashboard_widget('aterre_sync_widget', 'ATERRE – Synchronisation', function () use ($tasks) {
        $last = aterre_sync_last();
        echo '<p style="margin-top:0">' . count($tasks) . ' tâche' . (count($tasks) > 1 ? 's' : '') . ' ATERRE — dernière action : ';
        $max = 0; foreach ($last as $ts) $max = max($max, (int) $ts);
        echo $max ? esc_html(wp_date('d/m/Y H:i', $max)) : '<em>jamais</em>';
        echo '</p><p>';
        foreach ($tasks as $t) {
            $ts = (int) ($last[$t['id']] ?? 0);
            echo '<span style="display:inline-block;margin:0 10px 6px 0">• ' . esc_html($t['label']) . ' : ' .
                 ($ts ? esc_html(wp_date('d/m H:i', $ts)) : '<em>jamais</em>') . '</span>';
        }
        echo '</p><p><a class="button button-primary" href="' . esc_url(admin_url('options-general.php?page=aterre-sync')) . '">Tout synchroniser</a></p>';
    });
});
