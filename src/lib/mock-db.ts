// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Pre-Seeded Persistent Mock DB
// ----------------------------------------------------------------------------
// INTERNAL DATA STORE ONLY. Never import this file from src/app/* or
// src/components/*. All UI access MUST go through src/lib/ieds-service.ts.
// Persists mutations + reversible tamper backup to window.localStorage under
// versioned key ieds_mock_db_v3 in an SSR-safe manner.
// ============================================================================

import type {
  AuditLogRecord,
  IedsDatabaseSchema,
  InfrastructureNodeHealth,
} from "@/types/ieds";
import { computeAuditEntryHash, GENESIS_AUDIT_HASH, sha256Hex } from "@/lib/sha256";

export const DEMO_CAC_PIN = "2026";
const DEMO_PIN_HASH = sha256Hex(DEMO_CAC_PIN);

const MOCK_DB_STORAGE_KEY = "ieds_mock_db_v3";
const MOCK_DB_SCHEMA_VERSION = 3;

export interface TamperSimulationBackup {
  log_id: string;
  original_details: string;
}

interface PersistedDbEnvelope {
  version: number;
  data: IedsDatabaseSchema;
  tamper_backup: TamperSimulationBackup | null;
}

function buildSeededAuditChain(
  entries: Array<Omit<AuditLogRecord, "prev_hash" | "entry_hash">>
): AuditLogRecord[] {
  const chained: AuditLogRecord[] = [];
  let prevHash = GENESIS_AUDIT_HASH;

  for (const entry of entries) {
    const entryHash = computeAuditEntryHash({
      prev_hash: prevHash,
      id: entry.id,
      actor_badge_id: entry.actor_badge_id,
      action: entry.action,
      entity_table: entry.entity_table,
      entity_id: entry.entity_id,
      details: entry.details,
      created_at: entry.created_at,
    });
    chained.push({
      ...entry,
      prev_hash: prevHash,
      entry_hash: entryHash,
    });
    prevHash = entryHash;
  }

  return chained;
}

export function createSeededDatabase(): IedsDatabaseSchema {
  const auditLogs = buildSeededAuditChain([
    {
      id: "aud-001",
      actor_id: "usr-dir-001",
      actor_badge_id: "CAC-DIR-001",
      actor_role: "CONTRACTING_DIRECTOR",
      action: "CONTRACT_AWARDED",
      entity_table: "contracts",
      entity_id: "ctr-001",
      severity: "INFO",
      details: "Awarded W56HZV-26-C-0041 (US Army Contracting Command, $46.2M).",
      ip_source: "SIPR-10.42.1.11",
      created_at: "2026-10-04T09:15:00Z",
    },
    {
      id: "aud-002",
      actor_id: "usr-eng-002",
      actor_badge_id: "CAC-ENG-002",
      actor_role: "LEAD_ENGINEER",
      action: "BLUEPRINT_VERIFIED",
      entity_table: "blueprints",
      entity_id: "blp-003",
      severity: "INFO",
      details: "Ballistic trajectory simulation passed Mach 5.1 threshold on CAD-AIR-01.",
      ip_source: "SIPR-10.42.2.24",
      created_at: "2026-11-12T14:42:00Z",
    },
    {
      id: "aud-003",
      actor_id: "usr-mfg-003",
      actor_badge_id: "CAC-MFG-003",
      actor_role: "MFG_TECH",
      action: "CNC_BATCH_STARTED",
      entity_table: "production_batches",
      entity_id: "bat-003",
      severity: "INFO",
      details: "Dispatched LOT-2026-108A to 5-Axis CNC-5AX-01 via SCADA Fieldbus.",
      ip_source: "SCADA-172.16.4.8",
      created_at: "2026-11-28T07:30:00Z",
    },
    {
      id: "aud-004",
      actor_id: "usr-mfg-003",
      actor_badge_id: "CAC-MFG-003",
      actor_role: "MFG_TECH",
      action: "INVENTORY_LOW_STOCK_ALERT",
      entity_table: "inventory_items",
      entity_id: "inv-001",
      severity: "WARNING",
      details: "Smokeless Propellant Grade-M fell to 140 kg (reorder threshold: 300 kg).",
      ip_source: "SCADA-172.16.4.8",
      created_at: "2026-12-01T16:12:00Z",
    },
    {
      id: "aud-005",
      actor_id: "usr-qa-004",
      actor_badge_id: "CAC-QA-004",
      actor_role: "QA_INSPECTOR",
      action: "AS9100_CERT_ISSUED",
      entity_table: "live_fire_tests",
      entity_id: "lft-006",
      severity: "INFO",
      details: "Issued AS9100-2026-0882 for Lockheed Martin lot LOT-2026-088B (0.42 MOA).",
      ip_source: "RANGE-10.42.5.30",
      created_at: "2026-12-03T11:20:00Z",
    },
    {
      id: "aud-006",
      actor_id: "usr-itr-005",
      actor_badge_id: "CAC-ITR-005",
      actor_role: "ITAR_OFFICER",
      action: "ITAR_DISPATCH_SEALED",
      entity_table: "itar_dispatches",
      entity_id: "dsp-001",
      severity: "INFO",
      details: "HSM-SEC-01 signed export manifest DSP-5-2026-4401 for US Army shipment.",
      ip_source: "VAULT-10.42.9.2",
      created_at: "2026-12-04T18:05:00Z",
    },
    {
      id: "aud-007",
      actor_id: "usr-mfg-003",
      actor_badge_id: "CAC-MFG-003",
      actor_role: "MFG_TECH",
      action: "CONTRACT_FABRICATED",
      entity_table: "contracts",
      entity_id: "ctr-005",
      severity: "INFO",
      details: "Completed LOT-2026-312A for N00024-26-C-0312 — unlocked BP4 Live-Fire AS9100 QA.",
      ip_source: "SCADA-172.16.4.8",
      created_at: "2026-12-05T17:15:00Z",
    },
    {
      id: "aud-008",
      actor_id: "usr-itr-005",
      actor_badge_id: "CAC-ITR-005",
      actor_role: "ITAR_OFFICER",
      action: "ITAR_HOLD_TRIGGERED",
      entity_table: "itar_dispatches",
      entity_id: "dsp-003",
      severity: "CRITICAL",
      details: "Automatic ITAR Hold applied: Allied Tactical Labs lacks active DDTC verification.",
      ip_source: "VAULT-10.42.9.2",
      created_at: "2026-12-06T08:48:00Z",
    },
  ]);

  return {
    // 1. users (6 exact CAC roles)
    users: [
      {
        id: "usr-dir-001",
        badge_id: "CAC-DIR-001",
        full_name: "Col. Marcus Vance",
        rank_title: "Defense Contracting Director",
        role: "CONTRACTING_DIRECTOR",
        clearance_level: "TOP_SECRET",
        department: "Federal Procurement & Contracts",
        pin_hash: DEMO_PIN_HASH,
        is_active: true,
        last_login_at: "2026-12-07T06:15:00Z",
        created_at: "2025-01-12T08:00:00Z",
      },
      {
        id: "usr-eng-002",
        badge_id: "CAC-ENG-002",
        full_name: "Dr. Elena Rostova",
        rank_title: "Lead Weapons Systems Design Engineer",
        role: "LEAD_ENGINEER",
        clearance_level: "TOP_SECRET_SCI",
        department: "Classified CAD/CAM & Ballistics R&D",
        pin_hash: DEMO_PIN_HASH,
        is_active: true,
        last_login_at: "2026-12-07T06:40:00Z",
        created_at: "2025-01-12T08:00:00Z",
      },
      {
        id: "usr-mfg-003",
        badge_id: "CAC-MFG-003",
        full_name: "Sgt. Viktor Reyes",
        rank_title: "Defense Ordnance Manufacturing Tech",
        role: "MFG_TECH",
        clearance_level: "SECRET",
        department: "Precision Munitions Plant — Line A",
        pin_hash: DEMO_PIN_HASH,
        is_active: true,
        last_login_at: "2026-12-07T05:55:00Z",
        created_at: "2025-02-01T08:00:00Z",
      },
      {
        id: "usr-qa-004",
        badge_id: "CAC-QA-004",
        full_name: "Claire Thornton",
        rank_title: "Ballistics & AS9100 Quality Inspector",
        role: "QA_INSPECTOR",
        clearance_level: "SECRET",
        department: "Live-Fire Ballistics Range & QA",
        pin_hash: DEMO_PIN_HASH,
        is_active: true,
        last_login_at: "2026-12-06T22:10:00Z",
        created_at: "2025-02-14T08:00:00Z",
      },
      {
        id: "usr-itr-005",
        badge_id: "CAC-ITR-005",
        full_name: "Sarah Chen",
        rank_title: "ITAR Security & Compliance Officer",
        role: "ITAR_OFFICER",
        clearance_level: "TOP_SECRET_SCI",
        department: "ITAR Export Control & HSM Vault",
        pin_hash: DEMO_PIN_HASH,
        is_active: true,
        last_login_at: "2026-12-07T06:50:00Z",
        created_at: "2025-01-18T08:00:00Z",
      },
      {
        id: "usr-adm-000",
        badge_id: "CAC-ADM-000",
        full_name: "Cmdr. Alex Mercer",
        rank_title: "Enterprise Defense Systems Commander",
        role: "ADMIN",
        clearance_level: "TOP_SECRET_SCI",
        department: "Infinitech Military Division HQ",
        pin_hash: DEMO_PIN_HASH,
        is_active: true,
        last_login_at: "2026-12-07T07:00:00Z",
        created_at: "2025-01-01T08:00:00Z",
      },
    ],

    // 2. partners (4 institutional defense actors)
    partners: [
      {
        id: "prt-001",
        organization_name: "US Army Contracting Command",
        cage_code: "1UACC",
        partner_type: "US_ARMED_FORCES",
        itar_verified: true,
        ddtc_registration_code: "DDTC-GOV-ARMY-001",
        contact_officer: "Maj. Gen. R. Holloway",
        contact_email: "r.holloway@acc.army.mil",
        country_code: "US",
        created_at: "2025-01-10T09:00:00Z",
      },
      {
        id: "prt-002",
        organization_name: "DARPA",
        cage_code: "0DRPA",
        partner_type: "DEFENSE_AGENCY",
        itar_verified: true,
        ddtc_registration_code: "DDTC-GOV-DRPA-009",
        contact_officer: "Dr. H. Takahashi",
        contact_email: "takahashi@tto.darpa.mil",
        country_code: "US",
        created_at: "2025-01-15T10:30:00Z",
      },
      {
        id: "prt-003",
        organization_name: "Lockheed Martin",
        cage_code: "81755",
        partner_type: "PRIME_CONTRACTOR",
        itar_verified: true,
        ddtc_registration_code: "M-18442-LM",
        contact_officer: "K. Lindqvist, VP Ordnance",
        contact_email: "k.lindqvist@lmco-defense.us",
        country_code: "US",
        created_at: "2025-02-05T11:00:00Z",
      },
      {
        id: "prt-004",
        organization_name: "Allied Tactical Labs",
        cage_code: "9ATLB",
        partner_type: "PRIVATE_RESEARCH",
        itar_verified: false,
        ddtc_registration_code: null,
        contact_officer: "D. Kowalski",
        contact_email: "dkowalski@alliedtacticallabs.io",
        country_code: "US",
        created_at: "2026-11-20T13:45:00Z",
      },
    ],

    // 3. contracts (5 contracts covering BID_SUBMITTED, DESIGN_VERIFIED, FABRICATED, AS9100_CERTIFIED, ITAR_DISPATCHED)
    contracts: [
      {
        id: "ctr-001",
        contract_number: "W56HZV-26-C-0041",
        title: "155mm Precision Guided Extended-Range Munition",
        partner_id: "prt-001",
        assigned_director_id: "usr-dir-001",
        stage: "ITAR_DISPATCHED",
        contract_value_usd: 46200000,
        quantity_units: 1200,
        classification: "TOP_SECRET",
        itar_controlled: true,
        target_delivery_date: "2026-12-15",
        awarded_at: "2026-10-04T09:15:00Z",
        created_at: "2026-09-22T10:00:00Z",
        updated_at: "2026-12-04T18:05:00Z",
      },
      {
        id: "ctr-002",
        contract_number: "LM-ORD-26-0882",
        title: "M982 Titanium Sabot & Fin Assembly Lot",
        partner_id: "prt-003",
        assigned_director_id: "usr-dir-001",
        stage: "AS9100_CERTIFIED",
        contract_value_usd: 32800000,
        quantity_units: 850,
        classification: "SECRET",
        itar_controlled: true,
        target_delivery_date: "2026-12-28",
        awarded_at: "2026-10-18T14:00:00Z",
        created_at: "2026-10-02T09:30:00Z",
        updated_at: "2026-12-03T11:20:00Z",
      },
      {
        id: "ctr-005",
        contract_number: "N00024-26-C-0312",
        title: "Naval Railgun Sabot & Armature Assembly",
        partner_id: "prt-001",
        assigned_director_id: "usr-dir-001",
        stage: "FABRICATED",
        contract_value_usd: 14500000,
        quantity_units: 300,
        classification: "SECRET",
        itar_controlled: true,
        target_delivery_date: "2027-01-22",
        awarded_at: "2026-10-24T10:10:00Z",
        created_at: "2026-10-10T09:00:00Z",
        updated_at: "2026-12-05T17:15:00Z",
      },
      {
        id: "ctr-003",
        contract_number: "HR0011-26-C-0108",
        title: "Hypersonic Kinetic Penetrator Prototype",
        partner_id: "prt-002",
        assigned_director_id: "usr-dir-001",
        stage: "DESIGN_VERIFIED",
        contract_value_usd: 18400000,
        quantity_units: 240,
        classification: "TOP_SECRET",
        itar_controlled: true,
        target_delivery_date: "2027-02-10",
        awarded_at: "2026-10-30T11:45:00Z",
        created_at: "2026-10-15T08:00:00Z",
        updated_at: "2026-11-28T07:30:00Z",
      },
      {
        id: "ctr-004",
        contract_number: "ATL-RES-26-0019",
        title: "Tactical Sub-Caliber Ballistic Test Rounds",
        partner_id: "prt-004",
        assigned_director_id: "usr-dir-001",
        stage: "BID_SUBMITTED",
        contract_value_usd: 4850000,
        quantity_units: 500,
        classification: "CUI",
        itar_controlled: true,
        target_delivery_date: "2027-03-20",
        awarded_at: null,
        created_at: "2026-12-05T15:20:00Z",
        updated_at: "2026-12-06T08:48:00Z",
      },
    ],

    // 4. blueprints
    blueprints: [
      {
        id: "blp-001",
        contract_id: "ctr-001",
        blueprint_code: "BP-CAD-155ER-R4",
        title: "155mm ER Guided Ogive & Base-Bleed Assembly",
        revision: "REV-4.1",
        cad_format: "STEP_AP242",
        caliber_mm: 155,
        mass_grams: 43200,
        material_spec: "Maraging Steel 300 / Ti-6Al-4V Canards",
        authored_by: "usr-eng-002",
        verification_status: "VERIFIED",
        sha256_checksum: sha256Hex("BP-CAD-155ER-R4|REV-4.1"),
        file_url: "/vault/cad/BP-CAD-155ER-R4.step",
        created_at: "2026-10-08T13:20:00Z",
      },
      {
        id: "blp-002",
        contract_id: "ctr-002",
        blueprint_code: "BP-CAD-M982-R2",
        title: "M982 Segmented Titanium Sabot & Cruciform Fins",
        revision: "REV-2.4",
        cad_format: "SOLIDWORKS_ASM",
        caliber_mm: 155,
        mass_grams: 11850,
        material_spec: "Ti-6Al-4V Grade 5 Forged Billet",
        authored_by: "usr-eng-002",
        verification_status: "VERIFIED",
        sha256_checksum: sha256Hex("BP-CAD-M982-R2|REV-2.4"),
        file_url: "/vault/cad/BP-CAD-M982-R2.sldasm",
        created_at: "2026-10-21T16:10:00Z",
      },
      {
        id: "blp-003",
        contract_id: "ctr-003",
        blueprint_code: "BP-CAD-HKP-R1",
        title: "Hypersonic Tungsten Penetrator Aerothermal Dart",
        revision: "REV-1.8",
        cad_format: "STEP_AP242",
        caliber_mm: 120,
        mass_grams: 8640,
        material_spec: "W-Ni-Fe Tungsten Heavy Alloy Core",
        authored_by: "usr-eng-002",
        verification_status: "VERIFIED",
        sha256_checksum: sha256Hex("BP-CAD-HKP-R1|REV-1.8"),
        file_url: null,
        created_at: "2026-11-05T10:05:00Z",
      },
      {
        id: "blp-004",
        contract_id: "ctr-005",
        blueprint_code: "BP-CAD-312-R2",
        title: "Naval Railgun Discarding Sabot & Copper Armature",
        revision: "REV-2.1",
        cad_format: "STEP_AP242",
        caliber_mm: 127,
        mass_grams: 3400,
        material_spec: "Ti-6Al-4V / OFHC Copper-Tungsten Armature",
        authored_by: "usr-eng-002",
        verification_status: "VERIFIED",
        sha256_checksum: sha256Hex("BP-CAD-312-R2|REV-2.1"),
        file_url: "/vault/cad/BP-CAD-312-R2.step",
        created_at: "2026-11-02T09:15:00Z",
      },
    ],

    // 5. ballistic_simulations (normalized structural_stress_factor <= 1.0 utilization ratio)
    ballistic_simulations: [
      {
        id: "sim-001",
        blueprint_id: "blp-001",
        equipment_asset_id: "eqp-005",
        run_by: "usr-eng-002",
        muzzle_velocity_mps: 945,
        projectile_mass_g: 450,
        launch_angle_deg: 32,
        chamber_pressure_mpa: 412,
        effective_range_m: 12480,
        apex_height_m: 3120,
        muzzle_energy_j: 200931,
        drag_coefficient: 0.21,
        structural_stress_factor: 0.68,
        passed_threshold: true,
        telemetry_points_json: [
          { distance_m: 0, altitude_m: 0, velocity_mps: 945, t_s: 0 },
          { distance_m: 3100, altitude_m: 1840, velocity_mps: 690, t_s: 5.4 },
          { distance_m: 6400, altitude_m: 3120, velocity_mps: 495, t_s: 12.8 },
          { distance_m: 9600, altitude_m: 2050, velocity_mps: 435, t_s: 21.4 },
          { distance_m: 12480, altitude_m: 0, velocity_mps: 410, t_s: 31.2 },
        ],
        simulated_at: "2026-10-10T11:00:00Z",
      },
      {
        id: "sim-002",
        blueprint_id: "blp-002",
        equipment_asset_id: "eqp-005",
        run_by: "usr-eng-002",
        muzzle_velocity_mps: 890,
        projectile_mass_g: 320,
        launch_angle_deg: 28,
        chamber_pressure_mpa: 388,
        effective_range_m: 10240,
        apex_height_m: 2380,
        muzzle_energy_j: 126736,
        drag_coefficient: 0.24,
        structural_stress_factor: 0.62,
        passed_threshold: true,
        telemetry_points_json: [
          { distance_m: 0, altitude_m: 0, velocity_mps: 890, t_s: 0 },
          { distance_m: 2600, altitude_m: 1410, velocity_mps: 645, t_s: 4.8 },
          { distance_m: 5300, altitude_m: 2380, velocity_mps: 468, t_s: 11.3 },
          { distance_m: 8100, altitude_m: 1490, velocity_mps: 412, t_s: 18.7 },
          { distance_m: 10240, altitude_m: 0, velocity_mps: 386, t_s: 26.8 },
        ],
        simulated_at: "2026-10-23T15:30:00Z",
      },
      {
        id: "sim-003",
        blueprint_id: "blp-003",
        equipment_asset_id: "eqp-005",
        run_by: "usr-eng-002",
        muzzle_velocity_mps: 1620,
        projectile_mass_g: 220,
        launch_angle_deg: 24,
        chamber_pressure_mpa: 582,
        effective_range_m: 15840,
        apex_height_m: 3490,
        muzzle_energy_j: 288684,
        drag_coefficient: 0.17,
        structural_stress_factor: 0.86,
        passed_threshold: true,
        telemetry_points_json: [
          { distance_m: 0, altitude_m: 0, velocity_mps: 1620, t_s: 0 },
          { distance_m: 4100, altitude_m: 2040, velocity_mps: 1210, t_s: 4.2 },
          { distance_m: 8400, altitude_m: 3490, velocity_mps: 880, t_s: 10.6 },
          { distance_m: 12400, altitude_m: 2180, velocity_mps: 715, t_s: 18.2 },
          { distance_m: 15840, altitude_m: 0, velocity_mps: 628, t_s: 26.4 },
        ],
        simulated_at: "2026-11-12T14:40:00Z",
      },
      {
        id: "sim-004",
        blueprint_id: "blp-004",
        equipment_asset_id: "eqp-005",
        run_by: "usr-eng-002",
        muzzle_velocity_mps: 1120,
        projectile_mass_g: 260,
        launch_angle_deg: 26,
        chamber_pressure_mpa: 448,
        effective_range_m: 11920,
        apex_height_m: 2640,
        muzzle_energy_j: 163072,
        drag_coefficient: 0.2,
        structural_stress_factor: 0.71,
        passed_threshold: true,
        telemetry_points_json: [
          { distance_m: 0, altitude_m: 0, velocity_mps: 1120, t_s: 0 },
          { distance_m: 3000, altitude_m: 1510, velocity_mps: 840, t_s: 4.5 },
          { distance_m: 6200, altitude_m: 2640, velocity_mps: 615, t_s: 11.2 },
          { distance_m: 9300, altitude_m: 1620, velocity_mps: 510, t_s: 18.9 },
          { distance_m: 11920, altitude_m: 0, velocity_mps: 465, t_s: 27.1 },
        ],
        simulated_at: "2026-11-04T12:15:00Z",
      },
    ],

    // 6. inventory_items (6 items, Smokeless Propellant Grade-M below reorder_level)
    inventory_items: [
      {
        id: "inv-001",
        sku: "ORD-PRP-001",
        item_name: "Smokeless Propellant Grade-M",
        category: "PROPELLANT",
        lot_number: "PROP-M-2026-09",
        quantity_on_hand: 140,
        reorder_level: 300,
        unit_of_measure: "kg",
        unit_cost_usd: 185,
        storage_vault: "Bunker B-02 (Energetics)",
        itar_controlled: true,
        updated_at: "2026-12-01T16:12:00Z",
      },
      {
        id: "inv-002",
        sku: "ORD-MET-002",
        item_name: "Ti-6Al-4V Titanium Billet Grade 5",
        category: "METALLURGY",
        lot_number: "TI5-2026-14",
        quantity_on_hand: 680,
        reorder_level: 250,
        unit_of_measure: "kg",
        unit_cost_usd: 142,
        storage_vault: "Alloy Bay A-04",
        itar_controlled: false,
        updated_at: "2026-12-02T09:10:00Z",
      },
      {
        id: "inv-003",
        sku: "ORD-MET-003",
        item_name: "Tungsten Heavy Alloy Penetrator Core",
        category: "METALLURGY",
        lot_number: "WHA-2026-07",
        quantity_on_hand: 420,
        reorder_level: 150,
        unit_of_measure: "units",
        unit_cost_usd: 610,
        storage_vault: "Secure Vault A-01",
        itar_controlled: true,
        updated_at: "2026-11-29T12:00:00Z",
      },
      {
        id: "inv-004",
        sku: "ORD-ELC-004",
        item_name: "MIL-STD-1553 Guidance Avionics PCB",
        category: "ELECTRONICS",
        lot_number: "AVN-2026-22",
        quantity_on_hand: 95,
        reorder_level: 40,
        unit_of_measure: "units",
        unit_cost_usd: 2450,
        storage_vault: "ESD Clean Vault C-03",
        itar_controlled: true,
        updated_at: "2026-12-03T10:25:00Z",
      },
      {
        id: "inv-005",
        sku: "ORD-MET-005",
        item_name: "Maraging Steel 300 Precision Casing",
        category: "METALLURGY",
        lot_number: "MS300-2026-11",
        quantity_on_hand: 310,
        reorder_level: 120,
        unit_of_measure: "units",
        unit_cost_usd: 390,
        storage_vault: "Alloy Bay A-02",
        itar_controlled: false,
        updated_at: "2026-11-30T14:50:00Z",
      },
      {
        id: "inv-006",
        sku: "ORD-PKG-006",
        item_name: "MIL-PRF-131 Hermetic Ordnance Crate",
        category: "PACKAGING",
        lot_number: "CRT-2026-31",
        quantity_on_hand: 215,
        reorder_level: 80,
        unit_of_measure: "units",
        unit_cost_usd: 275,
        storage_vault: "Logistics Staging Bay D-01",
        itar_controlled: false,
        updated_at: "2026-12-04T17:15:00Z",
      },
    ],

    // 7. equipment_assets (CNC-5AX-01 BUSY on bat-003; CNC-5AX-02 ONLINE ready for BP3 batch launch)
    equipment_assets: [
      {
        id: "eqp-001",
        asset_code: "CNC-5AX-01",
        asset_name: "5-Axis CNC Milling & Robotics Unit #1",
        asset_type: "CNC_MILL",
        location_node: "Precision Munitions Plant — Cell 01",
        status: "BUSY",
        firmware_version: "cnc-robotics.hex v4.2.1",
        utilization_pct: 84,
        last_calibration_at: "2026-11-15T06:00:00Z",
        next_maintenance_at: "2027-01-15T06:00:00Z",
      },
      {
        id: "eqp-002",
        asset_code: "CNC-5AX-02",
        asset_name: "5-Axis CNC Milling & Robotics Unit #2",
        asset_type: "CNC_MILL",
        location_node: "Precision Munitions Plant — Cell 02",
        status: "ONLINE",
        firmware_version: "cnc-robotics.hex v4.2.1",
        utilization_pct: 15,
        last_calibration_at: "2026-11-18T06:00:00Z",
        next_maintenance_at: "2027-01-18T06:00:00Z",
      },
      {
        id: "eqp-003",
        asset_code: "RIG-BAL-01",
        asset_name: "Ballistics Firing Chamber Telemetry Sensor Rig",
        asset_type: "BALLISTIC_RIG",
        location_node: "Live-Fire Ballistics Range — Bay Alpha",
        status: "ONLINE",
        firmware_version: "ballistic-telemetry.bin v2.8.4",
        utilization_pct: 42,
        last_calibration_at: "2026-12-01T07:00:00Z",
        next_maintenance_at: "2027-01-01T07:00:00Z",
      },
      {
        id: "eqp-004",
        asset_code: "HSM-SEC-01",
        asset_name: "HSM FIPS 140-2 Cryptographic Appliance",
        asset_type: "HSM_CRYPTO",
        location_node: "Defense Security & Encryption Vault",
        status: "ONLINE",
        firmware_version: "itar-vault.keystore FIPS-140-2 L3",
        utilization_pct: 19,
        last_calibration_at: "2026-11-01T00:00:00Z",
        next_maintenance_at: "2027-05-01T00:00:00Z",
      },
      {
        id: "eqp-005",
        asset_code: "CAD-AIR-01",
        asset_name: "Air-Gapped High-Performance CAD Workstation",
        asset_type: "AIRGAPPED_CAD",
        location_node: "Defense Security & Encryption Vault — Pod 01",
        status: "ONLINE",
        firmware_version: "RHEL-9.4-Hardened / CAD-PLM 8.1",
        utilization_pct: 74,
        last_calibration_at: "2026-11-25T09:00:00Z",
        next_maintenance_at: "2027-02-25T09:00:00Z",
      },
    ],

    // 8. production_batches (includes completed LOT-2026-312A for FABRICATED contract N00024-26-C-0312)
    production_batches: [
      {
        id: "bat-001",
        batch_code: "LOT-2026-041A",
        contract_id: "ctr-001",
        blueprint_id: "blp-001",
        equipment_asset_id: "eqp-001",
        operator_id: "usr-mfg-003",
        target_quantity: 1200,
        completed_quantity: 1200,
        defect_count: 3,
        status: "COMPLETED",
        scada_spindle_rpm: null,
        scada_temp_c: null,
        started_at: "2026-10-14T07:00:00Z",
        completed_at: "2026-11-18T19:30:00Z",
      },
      {
        id: "bat-002",
        batch_code: "LOT-2026-088B",
        contract_id: "ctr-002",
        blueprint_id: "blp-002",
        equipment_asset_id: "eqp-002",
        operator_id: "usr-mfg-003",
        target_quantity: 850,
        completed_quantity: 850,
        defect_count: 1,
        status: "COMPLETED",
        scada_spindle_rpm: null,
        scada_temp_c: null,
        started_at: "2026-10-27T07:00:00Z",
        completed_at: "2026-11-26T16:45:00Z",
      },
      {
        id: "bat-003",
        batch_code: "LOT-2026-108A",
        contract_id: "ctr-003",
        blueprint_id: "blp-003",
        equipment_asset_id: "eqp-001",
        operator_id: "usr-mfg-003",
        target_quantity: 160,
        completed_quantity: 112,
        defect_count: 0,
        status: "IN_PROGRESS",
        scada_spindle_rpm: 14250,
        scada_temp_c: 54.6,
        started_at: "2026-11-28T07:30:00Z",
        completed_at: null,
      },
      {
        id: "bat-004",
        batch_code: "LOT-2026-108B",
        contract_id: "ctr-003",
        blueprint_id: "blp-003",
        equipment_asset_id: "eqp-002",
        operator_id: "usr-mfg-003",
        target_quantity: 80,
        completed_quantity: 0,
        defect_count: 0,
        status: "QUEUED",
        scada_spindle_rpm: null,
        scada_temp_c: null,
        started_at: null,
        completed_at: null,
      },
      {
        id: "bat-005",
        batch_code: "LOT-2026-312A",
        contract_id: "ctr-005",
        blueprint_id: "blp-004",
        equipment_asset_id: "eqp-002",
        operator_id: "usr-mfg-003",
        target_quantity: 300,
        completed_quantity: 300,
        defect_count: 0,
        status: "COMPLETED",
        scada_spindle_rpm: null,
        scada_temp_c: null,
        started_at: "2026-11-18T08:00:00Z",
        completed_at: "2026-12-05T17:10:00Z",
      },
    ],

    // 9. batch_bom_usage
    batch_bom_usage: [
      {
        id: "bom-001",
        batch_id: "bat-001",
        inventory_item_id: "inv-001",
        quantity_allocated: 420,
        quantity_consumed: 420,
        deducted_at: "2026-10-14T07:15:00Z",
      },
      {
        id: "bom-002",
        batch_id: "bat-001",
        inventory_item_id: "inv-005",
        quantity_allocated: 1200,
        quantity_consumed: 1200,
        deducted_at: "2026-10-14T07:15:00Z",
      },
      {
        id: "bom-003",
        batch_id: "bat-002",
        inventory_item_id: "inv-002",
        quantity_allocated: 510,
        quantity_consumed: 510,
        deducted_at: "2026-10-27T07:10:00Z",
      },
      {
        id: "bom-004",
        batch_id: "bat-002",
        inventory_item_id: "inv-001",
        quantity_allocated: 240,
        quantity_consumed: 240,
        deducted_at: "2026-12-01T16:10:00Z",
      },
      {
        id: "bom-005",
        batch_id: "bat-003",
        inventory_item_id: "inv-003",
        quantity_allocated: 160,
        quantity_consumed: 112,
        deducted_at: "2026-11-28T07:45:00Z",
      },
      {
        id: "bom-006",
        batch_id: "bat-004",
        inventory_item_id: "inv-004",
        quantity_allocated: 80,
        quantity_consumed: 0,
        deducted_at: "2026-12-03T08:15:00Z",
      },
      {
        id: "bom-007",
        batch_id: "bat-005",
        inventory_item_id: "inv-002",
        quantity_allocated: 180,
        quantity_consumed: 180,
        deducted_at: "2026-11-18T08:15:00Z",
      },
    ],

    // 10. live_fire_tests (ctr-005 N00024-26-C-0312 intentionally starts with 0 tests for immediate BP4 QA testing!)
    live_fire_tests: [
      {
        id: "lft-001",
        test_code: "LFT-2026-041-01",
        contract_id: "ctr-001",
        batch_id: "bat-001",
        rig_asset_id: "eqp-003",
        inspector_id: "usr-qa-004",
        rounds_fired: 10,
        mean_velocity_mps: 944.2,
        peak_pressure_mpa: 410.5,
        dispersion_moa: 0.38,
        as9100_pass: true,
        certificate_number: "AS9100-2026-0411",
        telemetry_series_json: [
          { t_ms: 0, pressure_mpa: 12, velocity_mps: 0 },
          { t_ms: 1.5, pressure_mpa: 265, velocity_mps: 310 },
          { t_ms: 3.0, pressure_mpa: 410.5, velocity_mps: 690 },
          { t_ms: 5.0, pressure_mpa: 220, velocity_mps: 880 },
          { t_ms: 8.0, pressure_mpa: 85, velocity_mps: 944.2 },
        ],
        notes: "Nominal interior ballistics; zero obturator gas leakage.",
        tested_at: "2026-11-20T09:00:00Z",
      },
      {
        id: "lft-002",
        test_code: "LFT-2026-041-02",
        contract_id: "ctr-001",
        batch_id: "bat-001",
        rig_asset_id: "eqp-003",
        inspector_id: "usr-qa-004",
        rounds_fired: 10,
        mean_velocity_mps: 946.1,
        peak_pressure_mpa: 413.2,
        dispersion_moa: 0.41,
        as9100_pass: true,
        certificate_number: "AS9100-2026-0412",
        telemetry_series_json: [
          { t_ms: 0, pressure_mpa: 10, velocity_mps: 0 },
          { t_ms: 1.5, pressure_mpa: 270, velocity_mps: 318 },
          { t_ms: 3.0, pressure_mpa: 413.2, velocity_mps: 695 },
          { t_ms: 5.0, pressure_mpa: 224, velocity_mps: 886 },
          { t_ms: 8.0, pressure_mpa: 82, velocity_mps: 946.1 },
        ],
        notes: "Cold-soak (-40C) conditioning pass within MIL-STD-810H bounds.",
        tested_at: "2026-11-21T10:30:00Z",
      },
      {
        id: "lft-003",
        test_code: "LFT-2026-041-03",
        contract_id: "ctr-001",
        batch_id: "bat-001",
        rig_asset_id: "eqp-003",
        inspector_id: "usr-qa-004",
        rounds_fired: 10,
        mean_velocity_mps: 945.8,
        peak_pressure_mpa: 411.9,
        dispersion_moa: 0.36,
        as9100_pass: true,
        certificate_number: "AS9100-2026-0413",
        telemetry_series_json: [
          { t_ms: 0, pressure_mpa: 11, velocity_mps: 0 },
          { t_ms: 1.5, pressure_mpa: 268, velocity_mps: 315 },
          { t_ms: 3.0, pressure_mpa: 411.9, velocity_mps: 692 },
          { t_ms: 5.0, pressure_mpa: 222, velocity_mps: 884 },
          { t_ms: 8.0, pressure_mpa: 84, velocity_mps: 945.8 },
        ],
        notes: "Final acceptance lot sign-off cleared for ITAR packaging.",
        tested_at: "2026-11-22T14:15:00Z",
      },
      {
        id: "lft-004",
        test_code: "LFT-2026-088-01",
        contract_id: "ctr-002",
        batch_id: "bat-002",
        rig_asset_id: "eqp-003",
        inspector_id: "usr-qa-004",
        rounds_fired: 6,
        mean_velocity_mps: 874.0,
        peak_pressure_mpa: 446.8,
        dispersion_moa: 0.94,
        as9100_pass: false,
        certificate_number: null,
        telemetry_series_json: [
          { t_ms: 0, pressure_mpa: 14, velocity_mps: 0 },
          { t_ms: 1.5, pressure_mpa: 308, velocity_mps: 325 },
          { t_ms: 3.0, pressure_mpa: 446.8, velocity_mps: 650 },
          { t_ms: 5.0, pressure_mpa: 260, velocity_mps: 822 },
          { t_ms: 8.0, pressure_mpa: 104, velocity_mps: 874.0 },
        ],
        notes: "Initial sabot petal torque variance exceeded 430 MPa cap; tooling recalibrated.",
        tested_at: "2026-11-27T11:10:00Z",
      },
      {
        id: "lft-005",
        test_code: "LFT-2026-088-02",
        contract_id: "ctr-002",
        batch_id: "bat-002",
        rig_asset_id: "eqp-003",
        inspector_id: "usr-qa-004",
        rounds_fired: 10,
        mean_velocity_mps: 889.5,
        peak_pressure_mpa: 387.4,
        dispersion_moa: 0.45,
        as9100_pass: true,
        certificate_number: "AS9100-2026-0881",
        telemetry_series_json: [
          { t_ms: 0, pressure_mpa: 10, velocity_mps: 0 },
          { t_ms: 1.5, pressure_mpa: 248, velocity_mps: 298 },
          { t_ms: 3.0, pressure_mpa: 387.4, velocity_mps: 655 },
          { t_ms: 5.0, pressure_mpa: 204, velocity_mps: 836 },
          { t_ms: 8.0, pressure_mpa: 76, velocity_mps: 889.5 },
        ],
        notes: "Retest post-recalibration passed all AS9100D dimensional & pressure specs.",
        tested_at: "2026-12-01T10:00:00Z",
      },
      {
        id: "lft-006",
        test_code: "LFT-2026-088-03",
        contract_id: "ctr-002",
        batch_id: "bat-002",
        rig_asset_id: "eqp-003",
        inspector_id: "usr-qa-004",
        rounds_fired: 12,
        mean_velocity_mps: 891.2,
        peak_pressure_mpa: 389.0,
        dispersion_moa: 0.42,
        as9100_pass: true,
        certificate_number: "AS9100-2026-0882",
        telemetry_series_json: [
          { t_ms: 0, pressure_mpa: 11, velocity_mps: 0 },
          { t_ms: 1.5, pressure_mpa: 251, velocity_mps: 301 },
          { t_ms: 3.0, pressure_mpa: 389.0, velocity_mps: 659 },
          { t_ms: 5.0, pressure_mpa: 208, velocity_mps: 839 },
          { t_ms: 8.0, pressure_mpa: 77, velocity_mps: 891.2 },
        ],
        notes: "Final AS9100 lot certification issued; routed to ITAR compliance gateway.",
        tested_at: "2026-12-03T11:20:00Z",
      },
      {
        id: "lft-007",
        test_code: "LFT-2026-108-01",
        contract_id: "ctr-003",
        batch_id: "bat-003",
        rig_asset_id: "eqp-003",
        inspector_id: "usr-qa-004",
        rounds_fired: 4,
        mean_velocity_mps: 1732.0,
        peak_pressure_mpa: 562.2,
        dispersion_moa: 0.31,
        as9100_pass: true,
        certificate_number: "AS9100-2026-1081",
        telemetry_series_json: [
          { t_ms: 0, pressure_mpa: 18, velocity_mps: 0 },
          { t_ms: 1.2, pressure_mpa: 370, velocity_mps: 640 },
          { t_ms: 2.5, pressure_mpa: 562.2, velocity_mps: 1280 },
          { t_ms: 4.0, pressure_mpa: 302, velocity_mps: 1620 },
          { t_ms: 6.5, pressure_mpa: 112, velocity_mps: 1732.0 },
        ],
        notes: "First-article DARPA proof firing verified clean fin deployment.",
        tested_at: "2026-12-04T15:00:00Z",
      },
      {
        id: "lft-008",
        test_code: "LFT-2026-108-02",
        contract_id: "ctr-003",
        batch_id: "bat-003",
        rig_asset_id: "eqp-003",
        inspector_id: "usr-qa-004",
        rounds_fired: 4,
        mean_velocity_mps: 1738.6,
        peak_pressure_mpa: 568.5,
        dispersion_moa: 0.29,
        as9100_pass: true,
        certificate_number: "AS9100-2026-1082",
        telemetry_series_json: [
          { t_ms: 0, pressure_mpa: 17, velocity_mps: 0 },
          { t_ms: 1.2, pressure_mpa: 378, velocity_mps: 648 },
          { t_ms: 2.5, pressure_mpa: 568.5, velocity_mps: 1292 },
          { t_ms: 4.0, pressure_mpa: 309, velocity_mps: 1630 },
          { t_ms: 6.5, pressure_mpa: 114, velocity_mps: 1738.6 },
        ],
        notes: "Second-article verification matched simulation within 0.4%.",
        tested_at: "2026-12-05T13:45:00Z",
      },
    ],

    // 11. itar_dispatches
    itar_dispatches: [
      {
        id: "dsp-001",
        dispatch_code: "ITAR-2026-041",
        contract_id: "ctr-001",
        batch_id: "bat-001",
        partner_id: "prt-001",
        officer_id: "usr-itr-005",
        export_license_number: "DSP-5-2026-4401",
        hsm_signature_hash: sha256Hex("HSM-SEC-01|ITAR-2026-041|W56HZV-26-C-0041"),
        clearance_status: "DISPATCHED",
        transport_manifest_id: "SIPR-MNF-88412",
        cleared_at: "2026-12-04T18:05:00Z",
        dispatched_at: "2026-12-05T04:30:00Z",
      },
      {
        id: "dsp-002",
        dispatch_code: "ITAR-2026-088",
        contract_id: "ctr-002",
        batch_id: "bat-002",
        partner_id: "prt-003",
        officer_id: "usr-itr-005",
        export_license_number: "DSP-5-2026-5109",
        hsm_signature_hash: null,
        clearance_status: "PENDING_REVIEW",
        transport_manifest_id: null,
        cleared_at: null,
        dispatched_at: null,
      },
      {
        id: "dsp-003",
        dispatch_code: "ITAR-2026-019",
        contract_id: "ctr-004",
        batch_id: null,
        partner_id: "prt-004",
        officer_id: "usr-itr-005",
        export_license_number: null,
        hsm_signature_hash: null,
        clearance_status: "HOLD_UNVERIFIED_PARTNER",
        transport_manifest_id: null,
        cleared_at: null,
        dispatched_at: null,
      },
    ],

    // 12. audit_logs (SHA-256 hash chain)
    audit_logs: auditLogs,
  };
}

export const INFRASTRUCTURE_HEALTH_SEED: InfrastructureNodeHealth[] = [
  {
    id: "infra-appblade",
    node_name: "AppBlade 01 / 02",
    subtitle: "Defense Hardened RHEL + K8s Cluster",
    archimate_ref: "TS1 // Classified Datacenter",
    status: "ONLINE",
    metric_label: "Cluster Load",
    metric_value: "41% / HA Active",
    load_pct: 41,
    latency_ms: 4.2,
  },
  {
    id: "infra-securedb",
    node_name: "SecureDB",
    subtitle: "PostgreSQL Hardened / TDE AES-256",
    archimate_ref: "TS2 // Relational Persistence",
    status: "ONLINE",
    metric_label: "IOPS / Sync",
    metric_value: "1.8k TPS / 0ms lag",
    load_pct: 36,
    latency_ms: 1.9,
  },
  {
    id: "infra-hsm",
    node_name: "HSM FIPS 140-2",
    subtitle: "HSM-SEC-01 Cryptographic Key Vault",
    archimate_ref: "TS5 // Encryption Vault",
    status: "ONLINE",
    metric_label: "Key Vault",
    metric_value: "FIPS L3 Sealed",
    load_pct: 19,
    latency_ms: 2.4,
  },
  {
    id: "infra-siprnet",
    node_name: "SIPRNet Fiber",
    subtitle: "Air-Gapped Optical Backbone (IPsec TLS 1.3)",
    archimate_ref: "NET1 // Classified Link",
    status: "ONLINE",
    metric_label: "Throughput",
    metric_value: "10 Gbps / 0% drop",
    load_pct: 28,
    latency_ms: 1.1,
  },
  {
    id: "infra-scada",
    node_name: "SCADA Fieldbus",
    subtitle: "Industrial Ethernet RTOS — CNC & Range",
    archimate_ref: "TS3 // Munitions Plant",
    status: "WARNING",
    metric_label: "Bus Load",
    metric_value: "64% / 1 CNC Active",
    load_pct: 64,
    latency_ms: 0.7,
  },
];

// SSR-safe singleton + client localStorage hydration/persistence (v3)
let dbInstance: IedsDatabaseSchema | null = null;
let tamperBackupInstance: TamperSimulationBackup | null = null;
let hasHydratedFromStorage = false;

function isBrowser(): boolean {
  return (
    typeof window !== "undefined" && typeof window.localStorage !== "undefined"
  );
}

function loadEnvelopeFromLocalStorage(): PersistedDbEnvelope | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(MOCK_DB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedDbEnvelope>;
    if (
      parsed.version !== MOCK_DB_SCHEMA_VERSION ||
      !parsed.data ||
      !Array.isArray(parsed.data.users) ||
      !Array.isArray(parsed.data.contracts) ||
      !Array.isArray(parsed.data.audit_logs)
    ) {
      return null;
    }
    return {
      version: MOCK_DB_SCHEMA_VERSION,
      data: parsed.data,
      tamper_backup: parsed.tamper_backup ?? null,
    };
  } catch {
    return null;
  }
}

export function persistMockDb(): void {
  if (!isBrowser() || !dbInstance) return;
  try {
    const envelope: PersistedDbEnvelope = {
      version: MOCK_DB_SCHEMA_VERSION,
      data: dbInstance,
      tamper_backup: tamperBackupInstance,
    };
    window.localStorage.setItem(MOCK_DB_STORAGE_KEY, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota errors cleanly in demo mode
  }
}

export function getMockDb(): IedsDatabaseSchema {
  if (isBrowser() && !hasHydratedFromStorage) {
    const envelope = loadEnvelopeFromLocalStorage();
    if (envelope) {
      dbInstance = envelope.data;
      tamperBackupInstance = envelope.tamper_backup;
    } else {
      dbInstance = createSeededDatabase();
      tamperBackupInstance = null;
      persistMockDb();
    }
    hasHydratedFromStorage = true;
    return dbInstance;
  }

  if (!dbInstance) {
    dbInstance = createSeededDatabase();
  }
  return dbInstance;
}

export function getTamperBackup(): TamperSimulationBackup | null {
  getMockDb();
  return tamperBackupInstance;
}

export function setTamperBackup(backup: TamperSimulationBackup | null): void {
  getMockDb();
  tamperBackupInstance = backup;
  persistMockDb();
}

export function resetMockDb(): IedsDatabaseSchema {
  dbInstance = createSeededDatabase();
  tamperBackupInstance = null;
  hasHydratedFromStorage = isBrowser();
  if (isBrowser()) {
    try {
      window.localStorage.removeItem(MOCK_DB_STORAGE_KEY);
    } catch {
      // Ignore
    }
    persistMockDb();
  }
  return dbInstance;
}
