// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Strict Relational Data Contract
// ----------------------------------------------------------------------------
// All 12 core table interfaces strictly use PostgreSQL snake_case column names
// so mock-db.ts can be swapped to Supabase PostgreSQL / Server Actions later
// without modifying any UI component.
// ============================================================================

export type ContractStage =
  | "BID_SUBMITTED"
  | "CONTRACT_AWARDED"
  | "DESIGN_VERIFIED"
  | "FABRICATED"
  | "AS9100_CERTIFIED"
  | "ITAR_DISPATCHED";

export type UserRole =
  | "CONTRACTING_DIRECTOR"
  | "LEAD_ENGINEER"
  | "MFG_TECH"
  | "QA_INSPECTOR"
  | "ITAR_OFFICER"
  | "ADMIN";

export type ClearanceLevel = "SECRET" | "TOP_SECRET" | "TOP_SECRET_SCI";

export type SecurityClassification = "CUI" | "SECRET" | "TOP_SECRET";

export type PartnerType =
  | "US_ARMED_FORCES"
  | "DEFENSE_AGENCY"
  | "PRIME_CONTRACTOR"
  | "PRIVATE_RESEARCH";

export type BlueprintStatus = "DRAFT" | "SIMULATING" | "VERIFIED" | "REJECTED";

export type InventoryCategory =
  | "METALLURGY"
  | "PROPELLANT"
  | "ELECTRONICS"
  | "OPTICS"
  | "PACKAGING";

export type EquipmentAssetType =
  | "CNC_MILL"
  | "BALLISTIC_RIG"
  | "HSM_CRYPTO"
  | "AIRGAPPED_CAD"
  | "COMPUTE_BLADE";

export type EquipmentStatus =
  | "ONLINE"
  | "BUSY"
  | "MAINTENANCE"
  | "OFFLINE"
  | "ALERT";

export type ProductionBatchStatus =
  | "QUEUED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "HALTED";

export type ItarClearanceStatus =
  | "PENDING_REVIEW"
  | "HOLD_UNVERIFIED_PARTNER"
  | "CLEARED"
  | "DISPATCHED"
  | "REVOKED";

export type AuditSeverity = "INFO" | "WARNING" | "CRITICAL";

export interface BallisticTrajectoryPoint {
  distance_m: number;
  altitude_m: number;
  velocity_mps: number;
  t_s: number;
}

export interface LiveFireTelemetryPoint {
  t_ms: number;
  pressure_mpa: number;
  velocity_mps: number;
}

// ----------------------------------------------------------------------------
// 12 Core Relational Table Interfaces (Exact snake_case for Supabase Postgres)
// ----------------------------------------------------------------------------

/** Table: users */
export interface UserRecord {
  id: string;
  badge_id: string;
  full_name: string;
  rank_title: string;
  role: UserRole;
  clearance_level: ClearanceLevel;
  department: string;
  pin_hash: string;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

/** Table: partners (ArchiMate External Business Actors) */
export interface PartnerRecord {
  id: string;
  organization_name: string;
  cage_code: string;
  partner_type: PartnerType;
  itar_verified: boolean;
  ddtc_registration_code: string | null;
  contact_officer: string;
  contact_email: string;
  country_code: string;
  created_at: string;
}

/** Table: contracts (BO1: Federal Defense Procurement Contract) */
export interface ContractRecord {
  id: string;
  contract_number: string;
  title: string;
  partner_id: string;
  assigned_director_id: string;
  stage: ContractStage;
  contract_value_usd: number;
  quantity_units: number;
  classification: SecurityClassification;
  itar_controlled: boolean;
  target_delivery_date: string;
  awarded_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Table: blueprints (BO2 / DO1: Classified Tactical Weapon Blueprint & 3D CAD) */
export interface BlueprintRecord {
  id: string;
  contract_id: string;
  blueprint_code: string;
  title: string;
  revision: string;
  cad_format: "STEP_AP242" | "IGES" | "SOLIDWORKS_ASM";
  caliber_mm: number;
  mass_grams: number;
  material_spec: string;
  authored_by: string;
  verification_status: BlueprintStatus;
  sha256_checksum: string;
  file_url: string | null;
  created_at: string;
}

/** Table: ballistic_simulations (DO3 / AC3: Ballistic Trajectory Simulation Dataset) */
export interface BallisticSimulationRecord {
  id: string;
  blueprint_id: string;
  equipment_asset_id: string;
  run_by: string;
  muzzle_velocity_mps: number;
  projectile_mass_g: number;
  launch_angle_deg: number;
  chamber_pressure_mpa: number;
  effective_range_m: number;
  apex_height_m: number;
  muzzle_energy_j: number;
  drag_coefficient: number;
  structural_stress_factor: number;
  passed_threshold: boolean;
  telemetry_points_json: BallisticTrajectoryPoint[];
  simulated_at: string;
}

/** Table: inventory_items (BO3 / DO2: Ordnance BOM & Inventory Ledger) */
export interface InventoryItemRecord {
  id: string;
  sku: string;
  item_name: string;
  category: InventoryCategory;
  lot_number: string;
  quantity_on_hand: number;
  reorder_level: number;
  unit_of_measure: string;
  unit_cost_usd: number;
  storage_vault: string;
  itar_controlled: boolean;
  updated_at: string;
}

/** Table: equipment_assets (ArchiMate Technology Layer Physical & Compute Devices) */
export interface EquipmentAssetRecord {
  id: string;
  asset_code: string;
  asset_name: string;
  asset_type: EquipmentAssetType;
  location_node: string;
  status: EquipmentStatus;
  firmware_version: string;
  utilization_pct: number;
  last_calibration_at: string;
  next_maintenance_at: string;
}

/** Table: production_batches (BP3: Fabricate Precision Munitions & Mechanical Assemblies) */
export interface ProductionBatchRecord {
  id: string;
  batch_code: string;
  contract_id: string;
  blueprint_id: string;
  equipment_asset_id: string;
  operator_id: string;
  target_quantity: number;
  completed_quantity: number;
  defect_count: number;
  status: ProductionBatchStatus;
  scada_spindle_rpm: number | null;
  scada_temp_c: number | null;
  started_at: string | null;
  completed_at: string | null;
}

/** Table: batch_bom_usage (BOM Material Allocation & Consumption per Batch) */
export interface BatchBomUsageRecord {
  id: string;
  batch_id: string;
  inventory_item_id: string;
  quantity_allocated: number;
  quantity_consumed: number;
  deducted_at: string;
}

/** Table: live_fire_tests (BP4 / BO4 / DO4: AS9100 Ballistic Inspection & Telemetry) */
export interface LiveFireTestRecord {
  id: string;
  test_code: string;
  contract_id: string;
  batch_id: string;
  rig_asset_id: string;
  inspector_id: string;
  rounds_fired: number;
  mean_velocity_mps: number;
  peak_pressure_mpa: number;
  dispersion_moa: number;
  as9100_pass: boolean;
  certificate_number: string | null;
  telemetry_series_json: LiveFireTelemetryPoint[];
  notes: string;
  tested_at: string;
}

/** Table: itar_dispatches (BP5 / BO5: ITAR Export Clearance & Chain of Custody) */
export interface ItarDispatchRecord {
  id: string;
  dispatch_code: string;
  contract_id: string;
  batch_id: string | null;
  partner_id: string;
  officer_id: string;
  export_license_number: string | null;
  hsm_signature_hash: string | null;
  clearance_status: ItarClearanceStatus;
  transport_manifest_id: string | null;
  cleared_at: string | null;
  dispatched_at: string | null;
}

/** Table: audit_logs (DO5: Tamper-Evident SHA-256 Hash-Chained ITAR Security Audit Trail) */
export interface AuditLogRecord {
  id: string;
  actor_id: string;
  actor_badge_id: string;
  actor_role: UserRole;
  action: string;
  entity_table: string;
  entity_id: string;
  severity: AuditSeverity;
  details: string;
  ip_source: string;
  prev_hash: string;
  entry_hash: string;
  created_at: string;
}

/** Complete 12-table relational map matching future Supabase schema */
export interface IedsDatabaseSchema {
  users: UserRecord[];
  partners: PartnerRecord[];
  contracts: ContractRecord[];
  blueprints: BlueprintRecord[];
  ballistic_simulations: BallisticSimulationRecord[];
  inventory_items: InventoryItemRecord[];
  equipment_assets: EquipmentAssetRecord[];
  production_batches: ProductionBatchRecord[];
  batch_bom_usage: BatchBomUsageRecord[];
  live_fire_tests: LiveFireTestRecord[];
  itar_dispatches: ItarDispatchRecord[];
  audit_logs: AuditLogRecord[];
}

// ----------------------------------------------------------------------------
// Service Result & Input / View DTOs (Returned exclusively by ieds-service.ts)
// ----------------------------------------------------------------------------

export type ServiceErrorCode =
  | "FORBIDDEN"
  | "STAGE_GATE_VIOLATION"
  | "INSUFFICIENT_STOCK"
  | "EQUIPMENT_UNAVAILABLE"
  | "ITAR_HOLD"
  | "VALIDATION_ERROR"
  | "NOT_FOUND";

export type ServiceResult<T> =
  | { ok: true; data: T; audit_id: string }
  | { ok: false; code: ServiceErrorCode; error: string };

export type SafeUserProfile = Omit<UserRecord, "pin_hash">;

export interface ContractPipelineRow {
  contract: ContractRecord;
  partner: PartnerRecord;
  director: SafeUserProfile | null;
  active_batch_code: string | null;
  itar_clearance_status: ItarClearanceStatus | null;
}

export interface DashboardMetrics {
  total_pipeline_value_usd: number;
  total_contracts_count: number;
  active_cnc_batches_count: number;
  total_cnc_units_busy: number;
  total_cnc_units_count: number;
  as9100_pass_rate_pct: number;
  as9100_passed_count: number;
  as9100_total_tests: number;
  pending_itar_clearances_count: number;
  itar_holds_count: number;
}

export interface InfrastructureNodeHealth {
  id: string;
  node_name: string;
  subtitle: string;
  archimate_ref: string;
  status: "ONLINE" | "DEGRADED" | "WARNING" | "OFFLINE";
  metric_label: string;
  metric_value: string;
  load_pct: number;
  latency_ms: number;
}

export interface OperationalAlert {
  id: string;
  severity: "WARNING" | "CRITICAL";
  code: string;
  title: string;
  description: string;
  target_route: string;
  action_label: string;
}

export interface AuditChainVerificationResult {
  intact: boolean;
  total_records: number;
  verified_count: number;
  first_broken_log_id: string | null;
  first_broken_index: number | null;
  expected_hash: string | null;
  actual_hash: string | null;
  reason: string | null;
  has_active_tamper_sim: boolean;
}

export interface DashboardSnapshot {
  metrics: DashboardMetrics;
  contracts: ContractPipelineRow[];
  infrastructure: InfrastructureNodeHealth[];
  equipment: EquipmentAssetRecord[];
  alerts: OperationalAlert[];
  recent_audits: AuditLogRecord[];
  audit_chain_status: AuditChainVerificationResult;
}

export interface AuthResult {
  success: boolean;
  user?: SafeUserProfile;
  error?: string;
}

export interface ModuleStubSummary {
  route: string;
  total_primary_records: number;
  primary_metric_label: string;
  secondary_metric_value: string;
  secondary_metric_label: string;
  alert_count: number;
  alert_summary: string | null;
  recent_items: Array<{
    id: string;
    code: string;
    label: string;
    status: string;
    tone: "emerald" | "amber" | "crimson" | "navy" | "slate";
  }>;
}

// --- Phase 2 Module DTOs (BP1, BP2, BP3) ---

export interface PartnerDirectoryRow {
  partner: PartnerRecord;
  contract_count: number;
  total_value_usd: number;
}

export interface ContractsModuleData {
  contracts: ContractPipelineRow[];
  partners: PartnerDirectoryRow[];
}

export interface RegisterPartnerInput {
  organization_name: string;
  cage_code: string;
  partner_type: PartnerType;
  ddtc_registration_code: string | null;
  contact_officer: string;
  contact_email: string;
  country_code: string;
}

export interface SubmitBidInput {
  contract_number: string;
  title: string;
  partner_id: string;
  contract_value_usd: number;
  quantity_units: number;
  classification: SecurityClassification;
  itar_controlled: boolean;
  target_delivery_date: string;
}

export interface EngineeringModuleData {
  eligible_contracts: ContractPipelineRow[];
  blueprints: BlueprintRecord[];
  simulations: BallisticSimulationRecord[];
  cad_assets: EquipmentAssetRecord[];
}

export interface RegisterBlueprintInput {
  contract_id: string;
  blueprint_code: string;
  title: string;
  revision: string;
  cad_format: "STEP_AP242" | "IGES" | "SOLIDWORKS_ASM";
  caliber_mm: number;
  mass_grams: number;
  material_spec: string;
  file_url: string | null;
  file_hash_payload?: string;
}

export interface SaveSimulationInput {
  blueprint_id: string;
  equipment_asset_id?: string;
  muzzle_velocity_mps: number;
  projectile_mass_g: number;
  launch_angle_deg: number;
  drag_coefficient: number;
}

export interface BatchBomAllocationView {
  usage: BatchBomUsageRecord;
  item_name: string;
  sku: string;
  unit_of_measure: string;
}

export interface ProductionBatchView {
  batch: ProductionBatchRecord;
  contract_number: string;
  contract_title: string;
  contract_stage: ContractStage;
  blueprint_code: string;
  equipment_code: string;
  equipment_name: string;
  operator_name: string;
  bom_allocations: BatchBomAllocationView[];
}

export interface ManufacturingContractSummary {
  contract: ContractRecord;
  partner: PartnerRecord;
  verified_blueprints: BlueprintRecord[];
  completed_batches_count: number;
  in_progress_batches_count: number;
  queued_batches_count: number;
  can_mark_fabricated: boolean;
}

export interface ManufacturingModuleData {
  batches: ProductionBatchView[];
  design_verified_contracts: ManufacturingContractSummary[];
  inventory: InventoryItemRecord[];
  equipment: EquipmentAssetRecord[];
}

export interface LaunchBatchInput {
  contract_id: string;
  blueprint_id: string;
  equipment_asset_id: string;
  target_quantity: number;
  bom_allocations: Array<{
    inventory_item_id: string;
    quantity_allocated: number;
  }>;
}

export interface RestockMaterialInput {
  inventory_item_id: string;
  add_quantity: number;
  lot_number?: string;
}

// --- Phase 3 Module DTOs (BP4, BP5, Official PDFs) ---

export interface LiveFireTestView {
  test: LiveFireTestRecord;
  contract_number: string;
  contract_title: string;
  partner_name: string;
  batch_code: string;
  rig_code: string;
  inspector_name: string;
  inspector_badge_id: string;
}

export interface QaContractOption {
  contract: ContractRecord;
  partner: PartnerRecord;
  completed_batch: ProductionBatchRecord | null;
  passed_tests_count: number;
  failed_tests_count: number;
  latest_certificate_number: string | null;
  can_certify_as9100: boolean;
}

export interface QaTestingModuleData {
  eligible_contracts: QaContractOption[];
  tests: LiveFireTestView[];
  rig_asset: EquipmentAssetRecord | null;
}

export interface RunLiveFireCaptureInput {
  contract_id: string;
  batch_id: string;
  rounds_fired: number;
  inject_fault: boolean;
  notes?: string;
}

export interface ItarClearanceItem {
  contract: ContractRecord;
  partner: PartnerRecord;
  dispatch: ItarDispatchRecord | null;
  batch_code: string | null;
  batch_id: string | null;
  as9100_certificate_number: string | null;
  as9100_tested_at: string | null;
  officer_name: string | null;
  is_ready_for_dispatch: boolean;
  blocking_reasons: string[];
}

export interface ItarComplianceModuleData {
  clearance_items: ItarClearanceItem[];
  audit_logs: AuditLogRecord[];
  hsm_asset: EquipmentAssetRecord | null;
  has_active_tamper_sim: boolean;
}

export interface ClearAndDispatchItarInput {
  contract_id: string;
  export_license_number: string;
  transport_manifest_id: string;
}

// --- Branded Official PDF Export Payloads (BO1 / BO4 / BO5) ---

export interface ContractPdfPayload {
  contract: ContractRecord;
  partner: PartnerRecord;
  director_name: string;
  director_badge_id: string;
  blueprints: BlueprintRecord[];
  generated_at: string;
}

export interface As9100PdfPayload {
  test: LiveFireTestRecord;
  contract: ContractRecord;
  partner: PartnerRecord;
  batch_code: string;
  rig_code: string;
  rig_firmware: string;
  inspector_name: string;
  inspector_badge_id: string;
  generated_at: string;
}

export interface ItarManifestPdfPayload {
  dispatch: ItarDispatchRecord;
  contract: ContractRecord;
  partner: PartnerRecord;
  batch_code: string | null;
  as9100_certificate_number: string | null;
  officer_name: string;
  officer_badge_id: string;
  hsm_asset_code: string;
  generated_at: string;
}
