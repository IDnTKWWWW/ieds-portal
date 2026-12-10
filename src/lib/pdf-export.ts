"use client";

// ============================================================================
// Infinitech Enterprise Defense Suite (IEDS) — Branded Official PDF Exporter
// ----------------------------------------------------------------------------
// Client-side jsPDF generator producing print-ready defense documents for:
//   BO1: Federal Defense Procurement Contract
//   BO4: AS9100 Ballistic Inspection Certificate
//   BO5: ITAR Export Clearance & Chain of Custody Manifest
// ============================================================================

import { jsPDF } from "jspdf";
import type {
  As9100PdfPayload,
  ContractPdfPayload,
  ItarManifestPdfPayload,
} from "@/types/ieds";
import { sha256Hex } from "@/lib/sha256";
import { formatUsd } from "@/lib/format";

const NAVY: [number, number, number] = [11, 19, 84]; // #0B1354
const NAVY_DEEP: [number, number, number] = [7, 13, 59]; // #070D3B
const SLATE_TEXT: [number, number, number] = [15, 23, 42];
const SLATE_MUTED: [number, number, number] = [71, 85, 105];
const SLATE_BG: [number, number, number] = [248, 250, 252];
const BORDER: [number, number, number] = [203, 213, 225];
const EMERALD: [number, number, number] = [5, 150, 105];
const AMBER: [number, number, number] = [180, 83, 9];
const CRIMSON: [number, number, number] = [220, 38, 38];

let cachedLogoDataUrl: string | null | undefined;

async function loadInfinitechLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl !== undefined) {
    return cachedLogoDataUrl;
  }
  if (typeof window === "undefined") return null;

  try {
    const res = await fetch("/images/infinitech-icon.png");
    if (!res.ok) {
      cachedLogoDataUrl = null;
      return null;
    }
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    cachedLogoDataUrl = null;
    return null;
  }
}

function drawDocumentChrome(
  doc: jsPDF,
  logoDataUrl: string | null,
  options: {
    boCode: string;
    title: string;
    subtitle: string;
    classification: string;
    docId: string;
    generatedAt: string;
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top classification strip
  doc.setFillColor(...NAVY_DEEP);
  doc.rect(0, 0, pageWidth, 9, "F");
  doc.setFont("courier", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    "IEDS // CONTROLLED DEFENSE SIMULATION // SIPRNET-COMPATIBLE OFFICIAL RECORD",
    pageWidth / 2,
    5.8,
    { align: "center" }
  );

  // Infinitech Navy Header Band
  doc.setFillColor(...NAVY);
  doc.rect(0, 9, pageWidth, 29, "F");

  if (logoDataUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(14, 13, 21, 21, 2.5, 2.5, "F");
      doc.addImage(logoDataUrl, "PNG", 14.8, 13.8, 19.4, 19.4);
    } catch {
      // Fallback monogram drawn below if image decode fails
    }
  } else {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(14, 13, 21, 21, 2.5, 2.5, "F");
    doc.setTextColor(...NAVY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("IEDS", 24.5, 25.5, { align: "center" });
  }

  doc.setTextColor(165, 180, 252);
  doc.setFont("courier", "bold");
  doc.setFontSize(8);
  doc.text(`INFINITECH: MILITARY DIVISION // ${options.boCode}`, 40, 17);

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(options.title, 40, 24.5);

  doc.setTextColor(203, 213, 225);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(options.subtitle, 40, 30.5);

  // Right-aligned classification stamp
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(pageWidth - 52, 13.5, 38, 9, 1.5, 1.5, "F");
  doc.setTextColor(...NAVY);
  doc.setFont("courier", "bold");
  doc.setFontSize(8);
  doc.text(options.classification.replaceAll("_", " "), pageWidth - 33, 19.2, {
    align: "center",
  });

  doc.setTextColor(203, 213, 225);
  doc.setFont("courier", "normal");
  doc.setFontSize(7);
  doc.text(`DOC: ${options.docId}`, pageWidth - 14, 27.5, { align: "right" });
  doc.text(
    `UTC: ${options.generatedAt.slice(0, 19).replace("T", " ")}Z`,
    pageWidth - 14,
    32.2,
    { align: "right" }
  );

  return 46;
}

function drawSectionHeading(doc: jsPDF, y: number, label: string): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(...SLATE_BG);
  doc.setDrawColor(...BORDER);
  doc.rect(14, y, pageWidth - 28, 7.5, "FD");
  doc.setFillColor(...NAVY);
  doc.rect(14, y, 2.2, 7.5, "F");

  doc.setFont("courier", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...NAVY);
  doc.text(label.toUpperCase(), 19, y + 5.1);
  return y + 10.5;
}

function drawKeyValueGrid(
  doc: jsPDF,
  startY: number,
  rows: Array<[string, string]>
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const tableWidth = pageWidth - 28;
  const col1W = 58;
  let y = startY;

  for (let i = 0; i < rows.length; i++) {
    const [key, val] = rows[i];
    const wrapped = doc.splitTextToSize(val, tableWidth - col1W - 6) as string[];
    const rowH = Math.max(7.2, wrapped.length * 4.4 + 3);

    if (i % 2 === 0) {
      doc.setFillColor(255, 255, 255);
    } else {
      doc.setFillColor(...SLATE_BG);
    }
    doc.setDrawColor(...BORDER);
    doc.rect(14, y, tableWidth, rowH, "FD");

    doc.setFont("courier", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(key, 17, y + 4.8);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_TEXT);
    doc.text(wrapped, 14 + col1W, y + 4.8);

    y += rowH;
  }

  return y + 6;
}

function drawVerificationFooter(
  doc: jsPDF,
  canonicalHashPayload: string,
  hsmSealOverride?: string | null
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const footerTop = pageHeight - 30;
  const docHash = sha256Hex(canonicalHashPayload);

  doc.setDrawColor(...BORDER);
  doc.setFillColor(...SLATE_BG);
  doc.rect(14, footerTop, pageWidth - 28, 17, "FD");

  doc.setFont("courier", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(...NAVY);
  doc.text(
    "HSM FIPS 140-3 CRYPTOGRAPHIC VERIFICATION FOOTER // HSM-SEC-01",
    17,
    footerTop + 5
  );

  doc.setFont("courier", "normal");
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_TEXT);
  doc.text(`DOC SHA-256 : ${docHash}`, 17, footerTop + 9.8);
  if (hsmSealOverride) {
    doc.text(`HSM SEAL    : ${hsmSealOverride}`, 17, footerTop + 14.2);
  } else {
    doc.text(
      "ARCHIMATE 3.1 VERIFIED RECORD // GENERATED BY INFINITECH ENTERPRISE DEFENSE SUITE (IEDS)",
      17,
      footerTop + 14.2
    );
  }

  // Bottom classification bar
  doc.setFillColor(...NAVY_DEEP);
  doc.rect(0, pageHeight - 9, pageWidth, 9, "F");
  doc.setFont("courier", "bold");
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  doc.text(
    "IEDS // CONTROLLED DEFENSE SIMULATION // DO NOT DISTRIBUTE OUTSIDE AUTHORIZED SIPRNET CHANNELS",
    pageWidth / 2,
    pageHeight - 3.5,
    { align: "center" }
  );
}

// ----------------------------------------------------------------------------
// BO1: Federal Defense Procurement Contract PDF
// ----------------------------------------------------------------------------

export async function exportContractPdf(
  payload: ContractPdfPayload
): Promise<string> {
  const logo = await loadInfinitechLogoDataUrl();
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const { contract, partner, blueprints } = payload;

  let y = drawDocumentChrome(doc, logo, {
    boCode: "BO1 — FEDERAL DEFENSE PROCUREMENT CONTRACT",
    title: "Defense Procurement Contract Summary",
    subtitle: `${contract.contract_number} · ${contract.title}`,
    classification: contract.classification,
    docId: contract.contract_number,
    generatedAt: payload.generated_at,
  });

  y = drawSectionHeading(doc, y, "1. Contract & Acquisition Governance");
  y = drawKeyValueGrid(doc, y, [
    ["Contract Number", contract.contract_number],
    ["Program Title", contract.title],
    ["Current Pipeline Stage", contract.stage.replaceAll("_", " ")],
    ["Total Contract Value", formatUsd(contract.contract_value_usd)],
    ["Contracted Quantity", `${contract.quantity_units.toLocaleString()} units`],
    ["Security Classification", contract.classification.replaceAll("_", " ")],
    ["USML / ITAR Controlled", contract.itar_controlled ? "YES — ITAR CONTROLLED" : "NO"],
    ["Award Timestamp (UTC)", contract.awarded_at ?? "Pending Award"],
    ["Target Delivery Date", contract.target_delivery_date],
    [
      "Contracting Director",
      `${payload.director_name} (${payload.director_badge_id})`,
    ],
  ]);

  y = drawSectionHeading(doc, y, "2. Defense Partner & DDTC Verification");
  y = drawKeyValueGrid(doc, y, [
    ["Partner Organization", partner.organization_name],
    ["DoD CAGE Code", `${partner.cage_code} (${partner.country_code})`],
    ["Partner Category", partner.partner_type.replaceAll("_", " ")],
    [
      "ITAR Standing",
      partner.itar_verified
        ? `VERIFIED (${partner.ddtc_registration_code ?? "DDTC Active"})`
        : "UNVERIFIED — BP5 EXPORT DISPATCH BLOCKED",
    ],
    [
      "Point of Contact",
      `${partner.contact_officer} <${partner.contact_email}>`,
    ],
  ]);

  y = drawSectionHeading(
    doc,
    y,
    `3. Registered Classified Blueprints (${blueprints.length})`
  );
  if (blueprints.length === 0) {
    y = drawKeyValueGrid(doc, y, [
      ["Engineering Status", "No blueprints registered in AC1 Vault yet."],
    ]);
  } else {
    const bpRows: Array<[string, string]> = blueprints
      .slice(0, 4)
      .map((bp) => [
        `${bp.blueprint_code} (${bp.revision})`,
        `${bp.title} · ${bp.caliber_mm}mm / ${bp.mass_grams}g · ${bp.verification_status} · SHA256:${bp.sha256_checksum.slice(0, 14)}`,
      ]);
    if (blueprints.length > 4) {
      bpRows.push([
        "Additional Revisions",
        `+${blueprints.length - 4} more classified blueprint(s) registered in AC1 CAD Vault.`,
      ]);
    }
    y = drawKeyValueGrid(doc, y, bpRows);
  }

  void y;
  drawVerificationFooter(
    doc,
    `BO1|${contract.id}|${contract.contract_number}|${contract.stage}|${contract.contract_value_usd}|${payload.generated_at}`
  );

  const filename = `IEDS-BO1-Contract-${contract.contract_number}.pdf`;
  doc.save(filename);
  return filename;
}

// ----------------------------------------------------------------------------
// BO4: AS9100 Ballistic Inspection Certificate PDF
// ----------------------------------------------------------------------------

export async function exportAs9100CertificatePdf(
  payload: As9100PdfPayload
): Promise<string> {
  const logo = await loadInfinitechLogoDataUrl();
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const { test, contract, partner } = payload;
  const certNum = test.certificate_number ?? "UNISSUED";

  let y = drawDocumentChrome(doc, logo, {
    boCode: "BO4 — AS9100D BALLISTIC INSPECTION CERTIFICATE",
    title: "AS9100 Live-Fire Quality Certificate",
    subtitle: `Certificate ${certNum} · Lot ${payload.batch_code}`,
    classification: contract.classification,
    docId: certNum,
    generatedAt: payload.generated_at,
  });

  // Pass / Fail Banner Strip
  const pageWidth = doc.internal.pageSize.getWidth();
  const statusColor = test.as9100_pass ? EMERALD : CRIMSON;
  doc.setFillColor(...statusColor);
  doc.roundedRect(14, y, pageWidth - 28, 10, 1.5, 1.5, "F");
  doc.setFont("courier", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    test.as9100_pass
      ? `AS9100D CONFORMANCE: PASSED — CERTIFIED FOR BP5 ITAR GATE (${certNum})`
      : "AS9100D CONFORMANCE: FAILED — DISPATCH BLOCKED",
    pageWidth / 2,
    y + 6.5,
    { align: "center" }
  );
  y += 15;

  y = drawSectionHeading(doc, y, "1. Contract, Lot & Range Provenance");
  y = drawKeyValueGrid(doc, y, [
    ["Certificate Number", certNum],
    ["Live-Fire Test Code", test.test_code],
    ["Contract Number", `${contract.contract_number} — ${contract.title}`],
    ["Defense Partner", `${partner.organization_name} (CAGE ${partner.cage_code})`],
    ["Certified Production Lot", payload.batch_code],
    ["Telemetry Sensor Rig", `${payload.rig_code} (${payload.rig_firmware})`],
    [
      "QA Inspector Sign-Off",
      `${payload.inspector_name} (${payload.inspector_badge_id})`,
    ],
    ["Live-Fire Timestamp", test.tested_at],
  ]);

  y = drawSectionHeading(doc, y, "2. Chamber Telemetry & AS9100 Tolerance Audit");
  y = drawKeyValueGrid(doc, y, [
    ["Rounds Fired (Sample Size)", `${test.rounds_fired} rounds`],
    [
      "Peak Chamber Pressure",
      `${test.peak_pressure_mpa.toFixed(1)} MPa  [Spec: <= 580.0 MPa — ${test.peak_pressure_mpa <= 580 ? "PASS" : "FAIL"}]`,
    ],
    [
      "Mean Muzzle Velocity",
      `${test.mean_velocity_mps.toFixed(1)} m/s  [Spec: 750.0 – 1850.0 m/s — ${test.mean_velocity_mps >= 750 && test.mean_velocity_mps <= 1850 ? "PASS" : "FAIL"}]`,
    ],
    [
      "Ballistic Dispersion",
      `${test.dispersion_moa.toFixed(2)} MOA  [Spec: <= 1.25 MOA — ${test.dispersion_moa <= 1.25 ? "PASS" : "FAIL"}]`,
    ],
    [
      "Waveform Telemetry Samples",
      `${test.telemetry_series_json.length} recorded SCADA RTOS intervals`,
    ],
    ["Inspector Notes", test.notes || "Nominal range acceptance verified."],
  ]);

  void y;
  drawVerificationFooter(
    doc,
    `BO4|${certNum}|${test.id}|${contract.contract_number}|${payload.batch_code}|${test.peak_pressure_mpa}|${test.dispersion_moa}`
  );

  const filename = `IEDS-BO4-AS9100-${certNum}.pdf`;
  doc.save(filename);
  return filename;
}

// ----------------------------------------------------------------------------
// BO5: ITAR Export Clearance & Chain of Custody Manifest PDF
// ----------------------------------------------------------------------------

export async function exportItarManifestPdf(
  payload: ItarManifestPdfPayload
): Promise<string> {
  const logo = await loadInfinitechLogoDataUrl();
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const { dispatch, contract, partner } = payload;

  let y = drawDocumentChrome(doc, logo, {
    boCode: "BO5 — ITAR EXPORT CLEARANCE & CHAIN OF CUSTODY",
    title: "ITAR Export Clearance & Dispatch Manifest",
    subtitle: `Dispatch ${dispatch.dispatch_code} · Manifest ${dispatch.transport_manifest_id ?? "PENDING"}`,
    classification: contract.classification,
    docId: dispatch.dispatch_code,
    generatedAt: payload.generated_at,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const isDispatched = dispatch.clearance_status === "DISPATCHED";
  const isPendingReview =
    dispatch.clearance_status === "PENDING_REVIEW" ||
    dispatch.clearance_status === "CLEARED";
  const bannerColor = isDispatched
    ? EMERALD
    : isPendingReview
      ? AMBER
      : CRIMSON;
  doc.setFillColor(...bannerColor);
  doc.roundedRect(14, y, pageWidth - 28, 10, 1.5, 1.5, "F");
  doc.setFont("courier", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    isDispatched
      ? `ITAR EXPORT CLEARED & SEALED BY ${payload.hsm_asset_code} — FINAL CUSTODY LOCKED`
      : `CLEARANCE STATUS: ${dispatch.clearance_status.replaceAll("_", " ")}`,
    pageWidth / 2,
    y + 6.5,
    { align: "center" }
  );
  y += 15;

  y = drawSectionHeading(doc, y, "1. DDTC / ITAR Regulatory Clearance");
  y = drawKeyValueGrid(doc, y, [
    ["Dispatch Code", dispatch.dispatch_code],
    ["Export License Number", dispatch.export_license_number ?? "Not Issued"],
    ["Transport Manifest ID", dispatch.transport_manifest_id ?? "Not Assigned"],
    ["Clearance Status", dispatch.clearance_status.replaceAll("_", " ")],
    ["Cleared Timestamp (UTC)", dispatch.cleared_at ?? "Pending"],
    ["Dispatched Timestamp (UTC)", dispatch.dispatched_at ?? "Pending"],
    [
      "Authorizing ITAR Officer",
      `${payload.officer_name} (${payload.officer_badge_id})`,
    ],
  ]);

  y = drawSectionHeading(doc, y, "2. Consignee & Ordnance Chain of Custody");
  y = drawKeyValueGrid(doc, y, [
    ["Recipient Organization", partner.organization_name],
    ["DoD CAGE / Country", `${partner.cage_code} / ${partner.country_code}`],
    [
      "DDTC Registration",
      partner.ddtc_registration_code ?? "UNVERIFIED",
    ],
    ["Contract Reference", `${contract.contract_number} — ${contract.title}`],
    [
      "Contract Value / Units",
      `${formatUsd(contract.contract_value_usd)} · ${contract.quantity_units.toLocaleString()} units`,
    ],
    ["Certified Production Lot", payload.batch_code ?? "N/A"],
    [
      "AS9100 Certificate Ref",
      payload.as9100_certificate_number ?? "Verified on file",
    ],
  ]);

  void y;
  drawVerificationFooter(
    doc,
    `BO5|${dispatch.dispatch_code}|${contract.contract_number}|${dispatch.export_license_number ?? ""}|${dispatch.transport_manifest_id ?? ""}`,
    dispatch.hsm_signature_hash
  );

  const filename = `IEDS-BO5-ITAR-Manifest-${dispatch.dispatch_code}.pdf`;
  doc.save(filename);
  return filename;
}
