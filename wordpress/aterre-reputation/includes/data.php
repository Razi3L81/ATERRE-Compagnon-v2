<?php
/**
 * Données du catalogue : échelles de rangs officielles et organisations qui donnent des contrats.
 * Source : fichiers du jeu (v5.0), recoupées sur citadelsc.com, sc-market.space et starcitizen.tools.
 * Mettre à jour ce fichier après chaque patch majeur de Star Citizen, puis incrémenter
 * ATERRE_REP_VERSION dans aterre-reputation.php pour que l'app re-synchronise.
 */
if (!defined('ABSPATH')) exit;

/** Jeu de données embarqué (valeurs d'origine du plugin). Sert de secours au REST et de réinitialisation. */
function aterre_rep_defaults(): array {
    return [
        'version' => ATERRE_REP_VERSION,
        'updated' => gmdate('Y-m-d', (int) filemtime(__DIR__ . '/data.php')),
        'scales'  => aterre_rep_scales(),
        'orgs'    => aterre_rep_orgs(),
    ];
}

/** Catalogue courant : données éditées/synchronisées stockées en base, sinon valeurs embarquées. */
function aterre_rep_data(): array {
    $d = get_option('aterre_rep_data');
    if (is_array($d) && !empty($d['scales']) && !empty($d['orgs'])) return $d;
    return aterre_rep_defaults();
}

function aterre_rep_save_data(array $d): void {
    update_option('aterre_rep_data', $d, false);
}

/** Échelles de rangs officielles (points requis pour atteindre chaque rang). */
function aterre_rep_scales(): array {
    return [
        [
            'key'   => 'security',
            'label' => '« Security » — Eckhart, InterSec, Crusader/Hurston Security, Northrock',
            'ranks' => [
                ['name' => 'Applicant', 'points' => 0],
                ['name' => 'Security Trainee', 'points' => 1],
                ['name' => 'Jr. Security Contractor', 'points' => 5000],
                ['name' => 'Security Contractor', 'points' => 30000],
                ['name' => 'Sr. Security Contractor', 'points' => 120000],
                ['name' => 'Lead Security Contractor', 'points' => 480000],
                ['name' => 'Elite Security Contractor', 'points' => 1600000],
            ],
        ],
        [
            'key'   => 'contractor',
            'label' => '« Contractor » — Covalex, Headhunters, FTL, Hockrow, Adagio, Rayari…',
            'ranks' => [
                ['name' => 'Applicant', 'points' => 0],
                ['name' => 'Jr. Contractor', 'points' => 350],
                ['name' => 'Contractor', 'points' => 750],
                ['name' => 'Sr. Contractor', 'points' => 1650],
                ['name' => 'Veteran Contractor', 'points' => 4800],
                ['name' => 'Head Contractor', 'points' => 10250],
                ['name' => 'Elite Contractor', 'points' => 21150],
            ],
        ],
        [
            'key'   => 'bounty',
            'label' => '« Bounty Hunters Guild » — chasse aux primes',
            'ranks' => [
                ['name' => 'Applicant', 'points' => 0],
                ['name' => 'Probationary Guild Member', 'points' => 500],
                ['name' => 'Junior Guild Member', 'points' => 1050],
                ['name' => 'Guild Member', 'points' => 2100],
                ['name' => 'Senior Guild Member', 'points' => 17200],
                ['name' => 'Veteran Guild Member', 'points' => 53750],
                ['name' => 'Guild Steward', 'points' => 128550],
            ],
        ],
        [
            'key'   => 'hauling',
            'label' => '« Hauling » — Ling Family Hauling, Red Wind Linehaul, UDM',
            'ranks' => [
                ['name' => 'Trainee', 'points' => 0],
                ['name' => 'Rookie', 'points' => 200],
                ['name' => 'Junior', 'points' => 500],
                ['name' => 'Member', 'points' => 950],
                ['name' => 'Experienced', 'points' => 2650],
                ['name' => 'Senior', 'points' => 7400],
                ['name' => 'Master', 'points' => 16600],
            ],
        ],
        [
            'key'   => 'guild',
            'label' => '« Guild » (5.0) — Mercenary Guild, Transport Guild, URW, Academy of Science',
            'ranks' => [
                ['name' => 'Applicant', 'points' => 0],
                ['name' => 'Jr. Contractor', 'points' => 650],
                ['name' => 'Contractor', 'points' => 1550],
                ['name' => 'Sr. Contractor', 'points' => 2600],
                ['name' => 'Veteran Contractor', 'points' => 3750],
                ['name' => 'Head Contractor', 'points' => 5050],
            ],
        ],
    ];
}

/** Organisations qui donnent des contrats et l'échelle qu'elles utilisent. */
function aterre_rep_orgs(): array {
    return [
        // Sécurité privée (échelle « Security »)
        ['name' => 'Eckhart Security', 'scale' => 'security'],
        ['name' => 'InterSec Defense Solutions', 'scale' => 'security'],
        ['name' => 'Northrock Service Group', 'scale' => 'security'],
        // Échelle « Contractor » (la plus répandue)
        ['name' => 'Adagio Holdings', 'scale' => 'contractor'],
        ['name' => 'ArcCorp', 'scale' => 'contractor'],
        ['name' => 'Bit Zeros', 'scale' => 'contractor'],
        ['name' => 'Citizens For Prosperity', 'scale' => 'contractor'],
        ['name' => 'Civilian Defense Force', 'scale' => 'contractor'],
        ['name' => 'Clovus Darneely', 'scale' => 'contractor'],
        ['name' => 'Cornerstone Developments', 'scale' => 'contractor'],
        ['name' => 'Crusader Industries', 'scale' => 'contractor'],
        ['name' => 'Covalex', 'scale' => 'contractor'],
        ['name' => 'Dead Saints', 'scale' => 'contractor'],
        ['name' => 'Foxwell Enforcement', 'scale' => 'contractor'],
        ['name' => 'FTL Courier', 'scale' => 'contractor'],
        ['name' => 'Headhunters', 'scale' => 'contractor'],
        ['name' => 'Highpoint Wilderness Specialists', 'scale' => 'contractor'],
        ['name' => 'Hockrow Agency', 'scale' => 'contractor'],
        ['name' => 'Hurston Dynamics', 'scale' => 'contractor'],
        ['name' => 'microTech', 'scale' => 'contractor'],
        ['name' => 'Rayari Incorporated', 'scale' => 'contractor'],
        ['name' => 'Recco Battaglia', 'scale' => 'contractor'],
        ['name' => 'Ruto', 'scale' => 'contractor'],
        ['name' => 'Shubin Interstellar', 'scale' => 'contractor'],
        ['name' => 'Tar Pits', 'scale' => 'contractor'],
        ['name' => 'Tecia “Twitch” Pacheco', 'scale' => 'contractor'],
        ['name' => 'United Wayfarers Club', 'scale' => 'contractor'],
        ['name' => 'Vaughn', 'scale' => 'contractor'],
        ['name' => 'Wallace Klim', 'scale' => 'contractor'],
        ['name' => 'XenoThreat', 'scale' => 'contractor'],
        // Transport / livraison (échelle « Hauling »)
        ['name' => 'Ling Family Hauling', 'scale' => 'hauling'],
        ['name' => 'Red Wind Linehaul', 'scale' => 'hauling'],
        ['name' => 'Unified Distribution Management', 'scale' => 'hauling'],
        // Guildes 5.0 (échelle « Guild »)
        ['name' => 'Academy of Science', 'scale' => 'guild'],
        ['name' => 'Interstellar Transport Guild', 'scale' => 'guild'],
        ['name' => 'Mercenary Guild', 'scale' => 'guild'],
        ['name' => 'United Resource Workers', 'scale' => 'guild'],
        // Chasse aux primes
        ['name' => 'Bounty Hunters Guild', 'scale' => 'bounty'],
        // Autres
        ['name' => 'Wikelo Emporium', 'scale' => 'contractor'],
    ];
}
