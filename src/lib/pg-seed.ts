import "server-only";

import type { PoolClient } from "pg";
import type { InfrastructureNodeHealth } from "@/types/ieds";
import { computeAuditEntryHash, GENESIS_AUDIT_HASH, sha256Hex } from "@/lib/sha256";
import { withTransaction } from "@/lib/db";

export const DEMO_CAC_PIN = "2026";
const DEMO_PIN_HASH = sha256Hex(DEMO_CAC_PIN);

export const SEED_IDS = {
  users: {
    dir: "10000000-0000-4000-8000-000000000001",
    eng: "10000000-0000-4000-8000-000000000002",
    mfg: "10000000-0000-4000-8000-000000000003",
    qa: "10000000-0000-4000-8000-000000000004",
    itr: "10000000-0000-4000-8000-000000000005",
    adm: "10000000-0000-4000-8000-000000000000",
  },
  partners: {
    p1: "20000000-0000-4000-8000-000000000001",
    p2: "20000000-0000-4000-8000-000000000002",
    p3: "20000000-0000-4000-8000-000000000003",
    p4: "20000000-0000-4000-8000-000000000004",
    p5: "20000000-0000-4000-8000-000000000005",
  },
  contracts: {
    c1: "30000000-0000-4000-8000-000000000001",
    c2: "30000000-0000-4000-8000-000000000002",
    c3: "30000000-0000-4000-8000-000000000003",
    c4: "30000000-0000-4000-8000-000000000004",
    c5: "30000000-0000-4000-8000-000000000005",
  },
  blueprints: {
    b1: "40000000-0000-4000-8000-000000000001",
    b2: "40000000-0000-4000-8000-000000000002",
    b3: "40000000-0000-4000-8000-000000000003",
    b4: "40000000-0000-4000-8000-000000000004",
  },
  sims: {
    s1: "50000000-0000-4000-8000-000000000001",
    s2: "50000000-0000-4000-8000-000000000002",
    s3: "50000000-0000-4000-8000-000000000003",
    s4: "50000000-0000-4000-8000-000000000004",
  },
  inventory: {
    i1: "60000000-0000-4000-8000-000000000001",
    i2: "60000000-0000-4000-8000-000000000002",
    i3: "60000000-0000-4000-8000-000000000003",
    i4: "60000000-0000-4000-8000-000000000004",
    i5: "60000000-0000-4000-8000-000000000005",
    i6: "60000000-0000-4000-8000-000000000006",
  },
  equipment: {
    e1: "70000000-0000-4000-8000-000000000001",
    e2: "70000000-0000-4000-8000-000000000002",
    e3: "70000000-0000-4000-8000-000000000003",
    e4: "70000000-0000-4000-8000-000000000004",
    e5: "70000000-0000-4000-8000-000000000005",
  },
  batches: {
    bat1: "80000000-0000-4000-8000-000000000001",
    bat2: "80000000-0000-4000-8000-000000000002",
    bat3: "80000000-0000-4000-8000-000000000003",
    bat4: "80000000-0000-4000-8000-000000000004",
    bat5: "80000000-0000-4000-8000-000000000005",
  },
  boms: {
    bom1: "90000000-0000-4000-8000-000000000001",
    bom2: "90000000-0000-4000-8000-000000000002",
    bom3: "90000000-0000-4000-8000-000000000003",
    bom4: "90000000-0000-4000-8000-000000000004",
    bom5: "90000000-0000-4000-8000-000000000005",
    bom6: "90000000-0000-4000-8000-000000000006",
    bom7: "90000000-0000-4000-8000-000000000007",
  },
  tests: {
    t1: "a0000000-0000-4000-8000-000000000001",
    t2: "a0000000-0000-4000-8000-000000000002",
    t3: "a0000000-0000-4000-8000-000000000003",
    t4: "a0000000-0000-4000-8000-000000000004",
    t5: "a0000000-0000-4000-8000-000000000005",
    t6: "a0000000-0000-4000-8000-000000000006",
    t7: "a0000000-0000-4000-8000-000000000007",
    t8: "a0000000-0000-4000-8000-000000000008",
  },
  dispatches: {
    d1: "b0000000-0000-4000-8000-000000000001",
    d2: "b0000000-0000-4000-8000-000000000002",
    d3: "b0000000-0000-4000-8000-000000000003",
  },
} as const;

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
    subtitle: "PostgreSQL 17 / Storage AES-256 + TLS 1.3",
    archimate_ref: "TS2 // Relational Persistence",
    status: "ONLINE",
    metric_label: "IOPS / Sync",
    metric_value: "1.8k TPS / 0ms lag",
    load_pct: 36,
    latency_ms: 1.9,
  },
  {
    id: "infra-hsm",
    node_name: "HSM FIPS 140-3",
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
    subtitle: "Air-Gapped Optical Backbone (NSA Type 1 HAIPE / TLS 1.3)",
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

async function seedInsideTransaction(client: PoolClient): Promise<void> {
  await client.query("SET LOCAL ieds.allow_audit_maintenance = 'on'");

  await client.query(`
    TRUNCATE TABLE
      audit_tamper_backups,
      audit_logs,
      itar_dispatches,
      live_fire_tests,
      batch_bom_usage,
      production_batches,
      ballistic_simulations,
      blueprints,
      contracts,
      inventory_items,
      equipment_assets,
      partners,
      users
    RESTART IDENTITY CASCADE
  `);

  // 1. Users (canonical gate order: Command -> BP1 -> BP2 -> BP3 -> BP4 -> BP5)
  const users = [
    [SEED_IDS.users.adm, "CAC-ADM-000", "Gian Kyle Del Sol", "Enterprise Defense Systems Commander", "ADMIN", "TOP_SECRET_SCI", "Infinitech Military Division HQ", DEMO_PIN_HASH, true, "2026-12-07T07:00:00.000Z", "2025-01-01T08:00:00.000Z"],
    [SEED_IDS.users.dir, "CAC-DIR-001", "June Kathleen Villanueva", "Defense Contracting Director", "CONTRACTING_DIRECTOR", "TOP_SECRET", "Federal Procurement & Contracts", DEMO_PIN_HASH, true, "2026-12-07T06:15:00.000Z", "2025-01-12T08:00:00.000Z"],
    [SEED_IDS.users.eng, "CAC-ENG-002", "Aira Banca", "Lead Weapons Systems Design Engineer", "LEAD_ENGINEER", "TOP_SECRET_SCI", "Classified CAD/CAM & Ballistics R&D", DEMO_PIN_HASH, true, "2026-12-07T06:40:00.000Z", "2025-01-12T08:00:00.000Z"],
    [SEED_IDS.users.mfg, "CAC-MFG-003", "Mark Andrie Cantara", "Defense Ordnance Manufacturing Tech", "MFG_TECH", "SECRET", "Precision Munitions Plant — Line A", DEMO_PIN_HASH, true, "2026-12-07T05:55:00.000Z", "2025-02-01T08:00:00.000Z"],
    [SEED_IDS.users.qa, "CAC-QA-004", "Franz Darnell Francisco", "Ballistics & AS9100 Quality Inspector", "QA_INSPECTOR", "SECRET", "Live-Fire Ballistics Range & QA", DEMO_PIN_HASH, true, "2026-12-06T22:10:00.000Z", "2025-02-14T08:00:00.000Z"],
    [SEED_IDS.users.itr, "CAC-ITR-005", "Chrisha Marie Quiatchon", "ITAR Security & Compliance Officer", "ITAR_OFFICER", "TOP_SECRET_SCI", "ITAR Export Control & HSM Vault", DEMO_PIN_HASH, true, "2026-12-07T06:50:00.000Z", "2025-01-18T08:00:00.000Z"],
  ];
  for (const row of users) {
    await client.query(
      `INSERT INTO users (id, badge_id, full_name, rank_title, role, clearance_level, department, pin_hash, is_active, last_login_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::timestamptz,$11::timestamptz)`,
      row
    );
  }

  // 2. Partners
  const partners = [
    [SEED_IDS.partners.p1, "US Army Contracting Command", "1UACC", "US_ARMED_FORCES", true, "EXEMPT-22CFR126.4-ARMY", "Maj. Gen. R. Holloway", "r.holloway@acc.army.mil", "US", "2025-01-10T09:00:00.000Z"],
    [SEED_IDS.partners.p2, "DARPA", "0DRPA", "DEFENSE_AGENCY", true, "EXEMPT-22CFR126.4-DARPA", "Dr. H. Takahashi", "takahashi@tto.darpa.mil", "US", "2025-01-15T10:30:00.000Z"],
    [SEED_IDS.partners.p3, "Lockheed Martin", "64059", "PRIME_CONTRACTOR", true, "M-18442-LM", "K. Lindqvist, VP Ordnance", "k.lindqvist@lmco-defense.us", "US", "2025-02-05T11:00:00.000Z"],
    [SEED_IDS.partners.p4, "Allied Tactical Labs", "9ATLB", "PRIVATE_RESEARCH", false, null, "D. Kowalski", "dkowalski@alliedtacticallabs.io", "US", "2026-11-20T13:45:00.000Z"],
    [SEED_IDS.partners.p5, "Naval Sea Systems Command (NAVSEA)", "1NVSA", "US_ARMED_FORCES", true, "EXEMPT-22CFR126.4-NAVY", "Rear Adm. T. Caldwell", "t.caldwell@navsea.navy.mil", "US", "2025-01-20T09:30:00.000Z"],
  ];
  for (const row of partners) {
    await client.query(
      `INSERT INTO partners (id, organization_name, cage_code, partner_type, itar_verified, ddtc_registration_code, contact_officer, contact_email, country_code, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::timestamptz)`,
      row
    );
  }

  // 3. Contracts
  const contracts = [
    [SEED_IDS.contracts.c1, "W56HZV-26-C-0041", "155mm Precision Guided Extended-Range Munition", SEED_IDS.partners.p1, SEED_IDS.users.dir, "ITAR_DISPATCHED", 46200000, 1200, "TOP_SECRET", true, "2026-12-15", "2026-10-04T09:15:00.000Z", "2026-09-22T10:00:00.000Z", "2026-12-04T18:05:00.000Z"],
    [SEED_IDS.contracts.c2, "LM-ORD-26-0882", "GMLRS Titanium Fin & Control Surface Lot", SEED_IDS.partners.p3, SEED_IDS.users.dir, "AS9100_CERTIFIED", 32800000, 850, "SECRET", true, "2026-12-28", "2026-10-18T14:00:00.000Z", "2026-10-02T09:30:00.000Z", "2026-12-03T11:20:00.000Z"],
    [SEED_IDS.contracts.c5, "N00024-26-C-0312", "Naval Railgun Sabot & Armature Assembly", SEED_IDS.partners.p5, SEED_IDS.users.dir, "FABRICATED", 14500000, 300, "SECRET", true, "2027-01-22", "2026-10-24T10:10:00.000Z", "2026-10-10T09:00:00.000Z", "2026-12-05T17:15:00.000Z"],
    [SEED_IDS.contracts.c3, "HR0011-26-C-0108", "Hypersonic Kinetic Penetrator Prototype", SEED_IDS.partners.p2, SEED_IDS.users.dir, "DESIGN_VERIFIED", 18400000, 240, "TOP_SECRET", true, "2027-02-10", "2026-10-30T11:45:00.000Z", "2026-10-15T08:00:00.000Z", "2026-11-28T07:30:00.000Z"],
    [SEED_IDS.contracts.c4, "ATL-RES-26-0019", "Tactical Sub-Caliber Ballistic Test Rounds", SEED_IDS.partners.p4, SEED_IDS.users.dir, "BID_SUBMITTED", 4850000, 500, "CUI", true, "2027-03-20", null, "2026-12-05T15:20:00.000Z", "2026-12-06T08:48:00.000Z"],
  ];
  for (const row of contracts) {
    await client.query(
      `INSERT INTO contracts (id, contract_number, title, partner_id, assigned_director_id, stage, contract_value_usd, quantity_units, classification, itar_controlled, target_delivery_date, awarded_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::date,$12::timestamptz,$13::timestamptz,$14::timestamptz)`,
      row
    );
  }

  // 4. Equipment Assets
  const equipment = [
    [SEED_IDS.equipment.e1, "CNC-5AX-01", "5-Axis CNC Milling & Robotics Unit #1", "CNC_MILL", "Precision Munitions Plant — Cell 01", "BUSY", "cnc-robotics.hex v4.2.1", 84, "2026-11-15T06:00:00.000Z", "2027-01-15T06:00:00.000Z"],
    [SEED_IDS.equipment.e2, "CNC-5AX-02", "5-Axis CNC Milling & Robotics Unit #2", "CNC_MILL", "Precision Munitions Plant — Cell 02", "ONLINE", "cnc-robotics.hex v4.2.1", 15, "2026-11-18T06:00:00.000Z", "2027-01-18T06:00:00.000Z"],
    [SEED_IDS.equipment.e3, "RIG-BAL-01", "Ballistics Firing Chamber Telemetry Sensor Rig", "BALLISTIC_RIG", "Live-Fire Ballistics Range — Bay Alpha", "ONLINE", "ballistic-telemetry.bin v2.8.4", 42, "2026-12-01T07:00:00.000Z", "2027-01-01T07:00:00.000Z"],
    [SEED_IDS.equipment.e4, "HSM-SEC-01", "HSM FIPS 140-3 Cryptographic Appliance", "HSM_CRYPTO", "Defense Security & Encryption Vault", "ONLINE", "itar-vault.keystore FIPS-140-3 L3", 19, "2026-11-01T00:00:00.000Z", "2027-05-01T00:00:00.000Z"],
    [SEED_IDS.equipment.e5, "CAD-AIR-01", "Air-Gapped High-Performance CAD Workstation", "AIRGAPPED_CAD", "Defense Security & Encryption Vault — Pod 01", "ONLINE", "RHEL-9.6-Hardened / CAD-PLM 8.1", 74, "2026-11-25T09:00:00.000Z", "2027-02-25T09:00:00.000Z"],
  ];
  for (const row of equipment) {
    await client.query(
      `INSERT INTO equipment_assets (id, asset_code, asset_name, asset_type, location_node, status, firmware_version, utilization_pct, last_calibration_at, next_maintenance_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::timestamptz,$10::timestamptz)`,
      row
    );
  }

  // 5. Blueprints
  const blueprints = [
    [SEED_IDS.blueprints.b1, SEED_IDS.contracts.c1, "BP-CAD-155ER-R4", "155mm ER Guided Ogive & Base-Bleed Assembly", "REV-4.1", "STEP_AP242", 155, 43200, "Maraging Steel 300 / Ti-6Al-4V Canards", SEED_IDS.users.eng, "VERIFIED", sha256Hex("BP-CAD-155ER-R4|REV-4.1"), "/vault/cad/BP-CAD-155ER-R4.step", "2026-10-08T13:20:00.000Z"],
    [SEED_IDS.blueprints.b2, SEED_IDS.contracts.c2, "BP-CAD-GMLRS-R2", "GMLRS Titanium Cruciform Fin & Control Assembly", "REV-2.4", "STEP_AP242", 155, 11850, "Ti-6Al-4V Grade 5 Forged Billet", SEED_IDS.users.eng, "VERIFIED", sha256Hex("BP-CAD-GMLRS-R2|REV-2.4"), "/vault/cad/BP-CAD-GMLRS-R2.step", "2026-10-21T16:10:00.000Z"],
    [SEED_IDS.blueprints.b3, SEED_IDS.contracts.c3, "BP-CAD-HKP-R1", "Hypersonic Tungsten Penetrator Aerothermal Dart", "REV-1.8", "STEP_AP242", 120, 8640, "W-Ni-Fe Tungsten Heavy Alloy Core", SEED_IDS.users.eng, "VERIFIED", sha256Hex("BP-CAD-HKP-R1|REV-1.8"), null, "2026-11-05T10:05:00.000Z"],
    [SEED_IDS.blueprints.b4, SEED_IDS.contracts.c5, "BP-CAD-312-R2", "Naval Railgun Discarding Sabot & Copper Armature", "REV-2.1", "STEP_AP242", 127, 3400, "Ti-6Al-4V / OFHC Copper-Tungsten Armature", SEED_IDS.users.eng, "VERIFIED", sha256Hex("BP-CAD-312-R2|REV-2.1"), "/vault/cad/BP-CAD-312-R2.step", "2026-11-02T09:15:00.000Z"],
  ];
  for (const row of blueprints) {
    await client.query(
      `INSERT INTO blueprints (id, contract_id, blueprint_code, title, revision, cad_format, caliber_mm, mass_grams, material_spec, authored_by, verification_status, sha256_checksum, file_url, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::timestamptz)`,
      row
    );
  }

  // 6. Ballistic Simulations
  const sims = [
    [
      SEED_IDS.sims.s1, SEED_IDS.blueprints.b1, SEED_IDS.equipment.e5, SEED_IDS.users.eng,
      945, 450, 32, 412, 12480, 3120, 200931, 0.21, 0.68, true,
      JSON.stringify([
        { distance_m: 0, altitude_m: 0, velocity_mps: 945, t_s: 0 },
        { distance_m: 3100, altitude_m: 1840, velocity_mps: 690, t_s: 5.4 },
        { distance_m: 6400, altitude_m: 3120, velocity_mps: 495, t_s: 12.8 },
        { distance_m: 9600, altitude_m: 2050, velocity_mps: 435, t_s: 21.4 },
        { distance_m: 12480, altitude_m: 0, velocity_mps: 410, t_s: 31.2 },
      ]),
      "2026-10-10T11:00:00.000Z",
    ],
    [
      SEED_IDS.sims.s2, SEED_IDS.blueprints.b2, SEED_IDS.equipment.e5, SEED_IDS.users.eng,
      890, 320, 28, 388, 10240, 2380, 126736, 0.24, 0.62, true,
      JSON.stringify([
        { distance_m: 0, altitude_m: 0, velocity_mps: 890, t_s: 0 },
        { distance_m: 2600, altitude_m: 1410, velocity_mps: 645, t_s: 4.8 },
        { distance_m: 5300, altitude_m: 2380, velocity_mps: 468, t_s: 11.3 },
        { distance_m: 8100, altitude_m: 1490, velocity_mps: 412, t_s: 18.7 },
        { distance_m: 10240, altitude_m: 0, velocity_mps: 386, t_s: 26.8 },
      ]),
      "2026-10-23T15:30:00.000Z",
    ],
    [
      SEED_IDS.sims.s3, SEED_IDS.blueprints.b3, SEED_IDS.equipment.e5, SEED_IDS.users.eng,
      1620, 220, 24, 582, 15840, 3490, 288684, 0.17, 0.86, true,
      JSON.stringify([
        { distance_m: 0, altitude_m: 0, velocity_mps: 1620, t_s: 0 },
        { distance_m: 4100, altitude_m: 2040, velocity_mps: 1210, t_s: 4.2 },
        { distance_m: 8400, altitude_m: 3490, velocity_mps: 880, t_s: 10.6 },
        { distance_m: 12400, altitude_m: 2180, velocity_mps: 715, t_s: 18.2 },
        { distance_m: 15840, altitude_m: 0, velocity_mps: 628, t_s: 26.4 },
      ]),
      "2026-11-12T14:40:00.000Z",
    ],
    [
      SEED_IDS.sims.s4, SEED_IDS.blueprints.b4, SEED_IDS.equipment.e5, SEED_IDS.users.eng,
      1120, 260, 26, 448, 11920, 2640, 163072, 0.2, 0.71, true,
      JSON.stringify([
        { distance_m: 0, altitude_m: 0, velocity_mps: 1120, t_s: 0 },
        { distance_m: 3000, altitude_m: 1510, velocity_mps: 840, t_s: 4.5 },
        { distance_m: 6200, altitude_m: 2640, velocity_mps: 615, t_s: 11.2 },
        { distance_m: 9300, altitude_m: 1620, velocity_mps: 510, t_s: 18.9 },
        { distance_m: 11920, altitude_m: 0, velocity_mps: 465, t_s: 27.1 },
      ]),
      "2026-11-04T12:15:00.000Z",
    ],
  ];
  for (const row of sims) {
    await client.query(
      `INSERT INTO ballistic_simulations (id, blueprint_id, equipment_asset_id, run_by, muzzle_velocity_mps, projectile_mass_g, launch_angle_deg, chamber_pressure_mpa, effective_range_m, apex_height_m, muzzle_energy_j, drag_coefficient, structural_stress_factor, passed_threshold, telemetry_points_json, simulated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::timestamptz)`,
      row
    );
  }

  // 7. Inventory Items
  const inventory = [
    [SEED_IDS.inventory.i1, "ORD-PRP-001", "M31A1E1 Triple-Base Propellant", "PROPELLANT", "PROP-M-2026-09", 140, 300, "kg", 185, "Bunker B-02 (Energetics)", true, "2026-12-01T16:12:00.000Z"],
    [SEED_IDS.inventory.i2, "ORD-MET-002", "Ti-6Al-4V Titanium Billet Grade 5", "METALLURGY", "TI5-2026-14", 680, 250, "kg", 142, "Alloy Bay A-04", false, "2026-12-02T09:10:00.000Z"],
    [SEED_IDS.inventory.i3, "ORD-MET-003", "Tungsten Heavy Alloy Penetrator Core", "METALLURGY", "WHA-2026-07", 420, 150, "units", 610, "Secure Vault A-01", true, "2026-11-29T12:00:00.000Z"],
    [SEED_IDS.inventory.i4, "ORD-ELC-004", "MIL-STD-1553 Guidance Avionics PCB", "ELECTRONICS", "AVN-2026-22", 95, 40, "units", 2450, "ESD Clean Vault C-03", true, "2026-12-03T10:25:00.000Z"],
    [SEED_IDS.inventory.i5, "ORD-MET-005", "Maraging Steel 300 Precision Casing", "METALLURGY", "MS300-2026-11", 310, 120, "units", 390, "Alloy Bay A-02", true, "2026-11-30T14:50:00.000Z"],
    [SEED_IDS.inventory.i6, "ORD-PKG-006", "MIL-DTL-2427 Ordnance Crate", "PACKAGING", "CRT-2026-31", 215, 80, "units", 275, "Logistics Staging Bay D-01", false, "2026-12-04T17:15:00.000Z"],
  ];
  for (const row of inventory) {
    await client.query(
      `INSERT INTO inventory_items (id, sku, item_name, category, lot_number, quantity_on_hand, reorder_level, unit_of_measure, unit_cost_usd, storage_vault, itar_controlled, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::timestamptz)`,
      row
    );
  }

  // 8. Production Batches
  const batches = [
    [SEED_IDS.batches.bat1, "LOT-2026-041A", SEED_IDS.contracts.c1, SEED_IDS.blueprints.b1, SEED_IDS.equipment.e1, SEED_IDS.users.mfg, 1200, 1200, 3, "COMPLETED", null, null, "2026-10-14T07:00:00.000Z", "2026-11-18T19:30:00.000Z"],
    [SEED_IDS.batches.bat2, "LOT-2026-088B", SEED_IDS.contracts.c2, SEED_IDS.blueprints.b2, SEED_IDS.equipment.e2, SEED_IDS.users.mfg, 850, 850, 1, "COMPLETED", null, null, "2026-10-27T07:00:00.000Z", "2026-11-26T16:45:00.000Z"],
    [SEED_IDS.batches.bat3, "LOT-2026-108A", SEED_IDS.contracts.c3, SEED_IDS.blueprints.b3, SEED_IDS.equipment.e1, SEED_IDS.users.mfg, 160, 112, 0, "IN_PROGRESS", 14250, 54.6, "2026-11-28T07:30:00.000Z", null],
    [SEED_IDS.batches.bat4, "LOT-2026-108B", SEED_IDS.contracts.c3, SEED_IDS.blueprints.b3, SEED_IDS.equipment.e2, SEED_IDS.users.mfg, 80, 0, 0, "QUEUED", null, null, null, null],
    [SEED_IDS.batches.bat5, "LOT-2026-312A", SEED_IDS.contracts.c5, SEED_IDS.blueprints.b4, SEED_IDS.equipment.e2, SEED_IDS.users.mfg, 300, 300, 0, "COMPLETED", null, null, "2026-11-18T08:00:00.000Z", "2026-12-05T17:10:00.000Z"],
  ];
  for (const row of batches) {
    await client.query(
      `INSERT INTO production_batches (id, batch_code, contract_id, blueprint_id, equipment_asset_id, operator_id, target_quantity, completed_quantity, defect_count, status, scada_spindle_rpm, scada_temp_c, started_at, completed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::timestamptz,$14::timestamptz)`,
      row
    );
  }

  // 9. Batch BOM Usage
  const boms = [
    [SEED_IDS.boms.bom1, SEED_IDS.batches.bat1, SEED_IDS.inventory.i1, 420, 420, "2026-10-14T07:15:00.000Z"],
    [SEED_IDS.boms.bom2, SEED_IDS.batches.bat1, SEED_IDS.inventory.i5, 1200, 1200, "2026-10-14T07:15:00.000Z"],
    [SEED_IDS.boms.bom3, SEED_IDS.batches.bat2, SEED_IDS.inventory.i2, 510, 510, "2026-10-27T07:10:00.000Z"],
    [SEED_IDS.boms.bom4, SEED_IDS.batches.bat2, SEED_IDS.inventory.i1, 240, 240, "2026-12-01T16:10:00.000Z"],
    [SEED_IDS.boms.bom5, SEED_IDS.batches.bat3, SEED_IDS.inventory.i3, 160, 112, "2026-11-28T07:45:00.000Z"],
    [SEED_IDS.boms.bom6, SEED_IDS.batches.bat4, SEED_IDS.inventory.i4, 80, 0, "2026-12-03T08:15:00.000Z"],
    [SEED_IDS.boms.bom7, SEED_IDS.batches.bat5, SEED_IDS.inventory.i2, 180, 180, "2026-11-18T08:15:00.000Z"],
  ];
  for (const row of boms) {
    await client.query(
      `INSERT INTO batch_bom_usage (id, batch_id, inventory_item_id, quantity_allocated, quantity_consumed, deducted_at)
       VALUES ($1,$2,$3,$4,$5,$6::timestamptz)`,
      row
    );
  }

  // 10. Live-Fire Tests
  const tests = [
    [SEED_IDS.tests.t1, "LFT-2026-041-01", SEED_IDS.contracts.c1, SEED_IDS.batches.bat1, SEED_IDS.equipment.e3, SEED_IDS.users.qa, 10, 944.2, 410.5, 0.38, true, "AS9100-2026-0411", JSON.stringify([{ t_ms: 0, pressure_mpa: 12, velocity_mps: 0 }, { t_ms: 1.5, pressure_mpa: 265, velocity_mps: 310 }, { t_ms: 3, pressure_mpa: 410.5, velocity_mps: 690 }, { t_ms: 5, pressure_mpa: 220, velocity_mps: 880 }, { t_ms: 8, pressure_mpa: 85, velocity_mps: 944.2 }]), "Nominal interior ballistics; zero obturator gas leakage.", "2026-11-20T09:00:00.000Z"],
    [SEED_IDS.tests.t2, "LFT-2026-041-02", SEED_IDS.contracts.c1, SEED_IDS.batches.bat1, SEED_IDS.equipment.e3, SEED_IDS.users.qa, 10, 946.1, 413.2, 0.41, true, "AS9100-2026-0412", JSON.stringify([{ t_ms: 0, pressure_mpa: 10, velocity_mps: 0 }, { t_ms: 1.5, pressure_mpa: 270, velocity_mps: 318 }, { t_ms: 3, pressure_mpa: 413.2, velocity_mps: 695 }, { t_ms: 5, pressure_mpa: 224, velocity_mps: 886 }, { t_ms: 8, pressure_mpa: 82, velocity_mps: 946.1 }]), "Cold-soak (-40C) conditioning pass within MIL-STD-810H bounds.", "2026-11-21T10:30:00.000Z"],
    [SEED_IDS.tests.t3, "LFT-2026-041-03", SEED_IDS.contracts.c1, SEED_IDS.batches.bat1, SEED_IDS.equipment.e3, SEED_IDS.users.qa, 10, 945.8, 411.9, 0.36, true, "AS9100-2026-0413", JSON.stringify([{ t_ms: 0, pressure_mpa: 11, velocity_mps: 0 }, { t_ms: 1.5, pressure_mpa: 268, velocity_mps: 315 }, { t_ms: 3, pressure_mpa: 411.9, velocity_mps: 692 }, { t_ms: 5, pressure_mpa: 222, velocity_mps: 884 }, { t_ms: 8, pressure_mpa: 84, velocity_mps: 945.8 }]), "Final acceptance lot sign-off cleared for ITAR packaging.", "2026-11-22T14:15:00.000Z"],
    [SEED_IDS.tests.t4, "LFT-2026-088-01", SEED_IDS.contracts.c2, SEED_IDS.batches.bat2, SEED_IDS.equipment.e3, SEED_IDS.users.qa, 6, 874.0, 446.8, 0.94, false, null, JSON.stringify([{ t_ms: 0, pressure_mpa: 14, velocity_mps: 0 }, { t_ms: 1.5, pressure_mpa: 308, velocity_mps: 325 }, { t_ms: 3, pressure_mpa: 446.8, velocity_mps: 650 }, { t_ms: 5, pressure_mpa: 260, velocity_mps: 822 }, { t_ms: 8, pressure_mpa: 104, velocity_mps: 874 }]), "Initial fin collar torque variance exceeded 430 MPa cap; tooling recalibrated.", "2026-11-27T11:10:00.000Z"],
    [SEED_IDS.tests.t5, "LFT-2026-088-02", SEED_IDS.contracts.c2, SEED_IDS.batches.bat2, SEED_IDS.equipment.e3, SEED_IDS.users.qa, 10, 889.5, 387.4, 0.45, true, "AS9100-2026-0881", JSON.stringify([{ t_ms: 0, pressure_mpa: 10, velocity_mps: 0 }, { t_ms: 1.5, pressure_mpa: 248, velocity_mps: 298 }, { t_ms: 3, pressure_mpa: 387.4, velocity_mps: 655 }, { t_ms: 5, pressure_mpa: 204, velocity_mps: 836 }, { t_ms: 8, pressure_mpa: 76, velocity_mps: 889.5 }]), "Retest post-recalibration passed all AS9100D dimensional & pressure specs.", "2026-12-01T10:00:00.000Z"],
    [SEED_IDS.tests.t6, "LFT-2026-088-03", SEED_IDS.contracts.c2, SEED_IDS.batches.bat2, SEED_IDS.equipment.e3, SEED_IDS.users.qa, 12, 891.2, 389.0, 0.42, true, "AS9100-2026-0882", JSON.stringify([{ t_ms: 0, pressure_mpa: 11, velocity_mps: 0 }, { t_ms: 1.5, pressure_mpa: 251, velocity_mps: 301 }, { t_ms: 3, pressure_mpa: 389, velocity_mps: 659 }, { t_ms: 5, pressure_mpa: 208, velocity_mps: 839 }, { t_ms: 8, pressure_mpa: 77, velocity_mps: 891.2 }]), "Final AS9100 lot certification issued; routed to ITAR compliance gateway.", "2026-12-03T11:20:00.000Z"],
    [SEED_IDS.tests.t7, "LFT-2026-108-01", SEED_IDS.contracts.c3, SEED_IDS.batches.bat3, SEED_IDS.equipment.e3, SEED_IDS.users.qa, 4, 1732.0, 562.2, 0.31, true, "AS9100-2026-1081", JSON.stringify([{ t_ms: 0, pressure_mpa: 18, velocity_mps: 0 }, { t_ms: 1.2, pressure_mpa: 370, velocity_mps: 640 }, { t_ms: 2.5, pressure_mpa: 562.2, velocity_mps: 1280 }, { t_ms: 4, pressure_mpa: 302, velocity_mps: 1620 }, { t_ms: 6.5, pressure_mpa: 112, velocity_mps: 1732 }]), "First-article DARPA proof firing verified clean fin deployment.", "2026-12-04T15:00:00.000Z"],
    [SEED_IDS.tests.t8, "LFT-2026-108-02", SEED_IDS.contracts.c3, SEED_IDS.batches.bat3, SEED_IDS.equipment.e3, SEED_IDS.users.qa, 4, 1738.6, 568.5, 0.29, true, "AS9100-2026-1082", JSON.stringify([{ t_ms: 0, pressure_mpa: 17, velocity_mps: 0 }, { t_ms: 1.2, pressure_mpa: 378, velocity_mps: 648 }, { t_ms: 2.5, pressure_mpa: 568.5, velocity_mps: 1292 }, { t_ms: 4, pressure_mpa: 309, velocity_mps: 1630 }, { t_ms: 6.5, pressure_mpa: 114, velocity_mps: 1738.6 }]), "Second-article verification matched simulation within 0.4%.", "2026-12-05T13:45:00.000Z"],
  ];
  for (const row of tests) {
    await client.query(
      `INSERT INTO live_fire_tests (id, test_code, contract_id, batch_id, rig_asset_id, inspector_id, rounds_fired, mean_velocity_mps, peak_pressure_mpa, dispersion_moa, as9100_pass, certificate_number, telemetry_series_json, notes, tested_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15::timestamptz)`,
      row
    );
  }

  // 11. ITAR Dispatches
  const dispatches = [
    [SEED_IDS.dispatches.d1, "ITAR-2026-041", SEED_IDS.contracts.c1, SEED_IDS.batches.bat1, SEED_IDS.partners.p1, SEED_IDS.users.itr, "DSP-5-2026-4401", sha256Hex("HSM-SEC-01|ITAR-2026-041|W56HZV-26-C-0041"), "DISPATCHED", "SIPR-MNF-88412", "2026-12-04T18:05:00.000Z", "2026-12-05T04:30:00.000Z"],
    [SEED_IDS.dispatches.d2, "ITAR-2026-088", SEED_IDS.contracts.c2, SEED_IDS.batches.bat2, SEED_IDS.partners.p3, SEED_IDS.users.itr, "DSP-5-2026-5109", null, "PENDING_REVIEW", null, null, null],
    [SEED_IDS.dispatches.d3, "ITAR-2026-019", SEED_IDS.contracts.c4, null, SEED_IDS.partners.p4, SEED_IDS.users.itr, null, null, "HOLD_UNVERIFIED_PARTNER", null, null, null],
  ];
  for (const row of dispatches) {
    await client.query(
      `INSERT INTO itar_dispatches (id, dispatch_code, contract_id, batch_id, partner_id, officer_id, export_license_number, hsm_signature_hash, clearance_status, transport_manifest_id, cleared_at, dispatched_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::timestamptz,$12::timestamptz)`,
      row
    );
  }

  // 12. Audit Logs (FIPS 180-4 SHA-256 Hash Chain)
  const seedAudits = [
    { id: "aud-001", actor_id: SEED_IDS.users.dir, actor_badge_id: "CAC-DIR-001", actor_role: "CONTRACTING_DIRECTOR", action: "CONTRACT_AWARDED", entity_table: "contracts", entity_id: SEED_IDS.contracts.c1, severity: "INFO", details: "Awarded W56HZV-26-C-0041 (US Army Contracting Command, $46.2M).", ip_source: "SIPR-10.42.1.11", created_at: "2026-10-04T09:15:00.000Z" },
    { id: "aud-002", actor_id: SEED_IDS.users.eng, actor_badge_id: "CAC-ENG-002", actor_role: "LEAD_ENGINEER", action: "BLUEPRINT_VERIFIED", entity_table: "blueprints", entity_id: SEED_IDS.blueprints.b3, severity: "INFO", details: "Ballistic trajectory simulation passed Mach 5.1 threshold on CAD-AIR-01.", ip_source: "SIPR-10.42.2.24", created_at: "2026-11-12T14:42:00.000Z" },
    { id: "aud-003", actor_id: SEED_IDS.users.mfg, actor_badge_id: "CAC-MFG-003", actor_role: "MFG_TECH", action: "CNC_BATCH_STARTED", entity_table: "production_batches", entity_id: SEED_IDS.batches.bat3, severity: "INFO", details: "Dispatched LOT-2026-108A to 5-Axis CNC-5AX-01 via SCADA Fieldbus.", ip_source: "SCADA-172.16.4.8", created_at: "2026-11-28T07:30:00.000Z" },
    { id: "aud-004", actor_id: SEED_IDS.users.mfg, actor_badge_id: "CAC-MFG-003", actor_role: "MFG_TECH", action: "INVENTORY_LOW_STOCK_ALERT", entity_table: "inventory_items", entity_id: SEED_IDS.inventory.i1, severity: "WARNING", details: "M31A1E1 Triple-Base Propellant fell to 140 kg (reorder threshold: 300 kg).", ip_source: "SCADA-172.16.4.8", created_at: "2026-12-01T16:12:00.000Z" },
    { id: "aud-005", actor_id: SEED_IDS.users.qa, actor_badge_id: "CAC-QA-004", actor_role: "QA_INSPECTOR", action: "AS9100_CERT_ISSUED", entity_table: "live_fire_tests", entity_id: SEED_IDS.tests.t6, severity: "INFO", details: "Issued AS9100-2026-0882 for Lockheed Martin lot LOT-2026-088B (0.42 MOA).", ip_source: "RANGE-10.42.5.30", created_at: "2026-12-03T11:20:00.000Z" },
    { id: "aud-006", actor_id: SEED_IDS.users.itr, actor_badge_id: "CAC-ITR-005", actor_role: "ITAR_OFFICER", action: "ITAR_DISPATCH_SEALED", entity_table: "itar_dispatches", entity_id: SEED_IDS.dispatches.d1, severity: "INFO", details: "HSM-SEC-01 signed export manifest DSP-5-2026-4401 for US Army shipment.", ip_source: "VAULT-10.42.9.2", created_at: "2026-12-04T18:05:00.000Z" },
    { id: "aud-007", actor_id: SEED_IDS.users.mfg, actor_badge_id: "CAC-MFG-003", actor_role: "MFG_TECH", action: "CONTRACT_FABRICATED", entity_table: "contracts", entity_id: SEED_IDS.contracts.c5, severity: "INFO", details: "Completed LOT-2026-312A for N00024-26-C-0312 — unlocked BP4 Live-Fire AS9100 QA.", ip_source: "SCADA-172.16.4.8", created_at: "2026-12-05T17:15:00.000Z" },
    { id: "aud-008", actor_id: SEED_IDS.users.itr, actor_badge_id: "CAC-ITR-005", actor_role: "ITAR_OFFICER", action: "ITAR_HOLD_TRIGGERED", entity_table: "itar_dispatches", entity_id: SEED_IDS.dispatches.d3, severity: "CRITICAL", details: "Automatic ITAR Hold applied: Allied Tactical Labs lacks active DDTC verification.", ip_source: "VAULT-10.42.9.2", created_at: "2026-12-06T08:48:00.000Z" },
  ] as const;

  let prevHash = GENESIS_AUDIT_HASH;
  for (const entry of seedAudits) {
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

    await client.query(
      `INSERT INTO audit_logs (
         id, actor_id, actor_badge_id, actor_role, action,
         entity_table, entity_id, severity, details, ip_source,
         prev_hash, entry_hash, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::timestamptz)`,
      [
        entry.id,
        entry.actor_id,
        entry.actor_badge_id,
        entry.actor_role,
        entry.action,
        entry.entity_table,
        entry.entity_id,
        entry.severity,
        entry.details,
        entry.ip_source,
        prevHash,
        entryHash,
        entry.created_at,
      ]
    );
    prevHash = entryHash;
  }
}

export async function resetAndSeedPostgresDb(): Promise<void> {
  await withTransaction(async (client) => {
    await seedInsideTransaction(client);
  });
}
