import { useState, useEffect, useMemo, useCallback } from "react";
import {
  useLoaderData,
  useActionData,
  useSubmit,
  useNavigation,
} from "react-router";
import {
  Page,
  Layout,
  Card,
  Tabs,
  BlockStack,
  InlineStack,
  InlineGrid,
  Text,
  TextField,
  Select,
  Checkbox,
  Banner,
  Divider,
  Box,
  Badge,
  Button,
  ButtonGroup,
  ProgressBar,
  DataTable,
  Link,
  Collapsible,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";

// =====================================================================
// TrustBadge EU — Lightweight EU Compliance (GPSR + Legal Guarantee + GARAN)
// Scope: read_products | Storage: currentAppInstallation metafield (json)
// External requests: ZERO | Buyer PII: ZERO | Business DB tables: ZERO
// =====================================================================

const MAX_OPERATORS = 30;
const MAX_RULES = 40;
const MAX_GARAN = 40;
const SAFE_MAX_BYTES = 100000;
const WARN_BYTES = 80000;

const EC_OFFICIAL_DOCS_URL =
  "https://commission.europa.eu/publications/practical-guidelines-and-high-resolution-vector-files-eu-notice-and-label-product-guarantees_en";
const EU_GUARANTEES_LINK = "https://europa.eu/youreurope/guarantees";
const EU_DURABILITY_LINK =
  "https://europa.eu/youreurope/commercial-guarantee-durability/index.htm";

const EU_LANG_OPTIONS = [
  { label: "EN — English", value: "en" },
  { label: "DE — Deutsch", value: "de" },
  { label: "FR — Français", value: "fr" },
  { label: "ES — Español", value: "es" },
  { label: "IT — Italiano", value: "it" },
  { label: "NL — Nederlands", value: "nl" },
  { label: "PL — Polski", value: "pl" },
  { label: "PT — Português", value: "pt" },
  { label: "SV — Svenska", value: "sv" },
  { label: "DA — Dansk", value: "da" },
  { label: "FI — Suomi", value: "fi" },
  { label: "CS — Čeština", value: "cs" },
  { label: "SK — Slovenčina", value: "sk" },
  { label: "HU — Magyar", value: "hu" },
  { label: "RO — Română", value: "ro" },
  { label: "BG — Български", value: "bg" },
  { label: "EL — Ελληνικά", value: "el" },
  { label: "HR — Hrvatski", value: "hr" },
  { label: "SL — Slovenščina", value: "sl" },
  { label: "ET — Eesti", value: "et" },
  { label: "LV — Latviešu", value: "lv" },
  { label: "LT — Lietuvių", value: "lt" },
  { label: "GA — Gaeilge", value: "ga" },
  { label: "MT — Malti", value: "mt" },
];
const VALID_LANGS = new Set(EU_LANG_OPTIONS.map((o) => o.value));

const MATCH_TYPE_OPTIONS = [
  { label: "All products (Default fallback)", value: "default" },
  { label: "Product handle (exact)", value: "handle" },
  { label: "Collection handle", value: "collection" },
  { label: "Product tag", value: "tag" },
  { label: "Product type", value: "product_type" },
];

const MATCH_PRIORITY = ["handle", "collection", "tag", "product_type", "default"];

const OPERATOR_ROLE_OPTIONS = [
  { label: "Manufacturer", value: "manufacturer" },
  { label: "EU Responsible Person (RP) / Importer", value: "rp" },
];

const DEFAULT_CONFIG = {
  version: 1,
  gpsr: {
    enabled: true,
    showProductId: true,
    heading: "Product Safety Information (GPSR)",
    operators: [
      {
        id: "op_mfr_demo",
        role: "manufacturer",
        label: "Sample Manufacturer (Replace before live)",
        name: "Example Manufacturer GmbH",
        postalAddress: "Musterstraße 12, 10115 Berlin, Germany",
        electronicAddress: "safety@example.com",
        isEU: true,
      },
      {
        id: "op_rp_demo",
        role: "rp",
        label: "Sample EU Responsible Person (Optional)",
        name: "Example EU Rep Ltd",
        postalAddress: "14 Example Street, Dublin D02, Ireland",
        electronicAddress: "eu-rep@example.com",
        isEU: true,
      },
    ],
    rules: [
      {
        id: "rule_default",
        name: "Storewide Default Rule",
        matchType: "default",
        matchValue: "",
        manufacturerId: "op_mfr_demo",
        rpId: "",
        warnings: {
          en: "Keep away from small children unless labeled otherwise. Follow care and usage instructions provided with the product.",
        },
        safetyNotes: { en: "" },
      },
    ],
  },
  warranty: {
    noticeEnabled: true,
    noticeHeading: "EU Legal Guarantee (2 Years)",
    noticeLinkText: "Learn about your legal guarantee rights",
    noticeSummary:
      "Goods sold to consumers in the EU are generally covered by a minimum 2-year legal guarantee of conformity against defects at no extra cost (national rules may vary).",
    noticeUrls: { en: "" },
    garanEnabled: true,
    garanDisplayMode: "nested",
    garanHeading: "Commercial Guarantee of Durability (GARAN)",
    garanLinkText: "Official EU durability guarantee info",
    garanItems: [],
  },
  display: {
    euOnly: false,
    layoutStyle: "accordion",
    bgColor: "#ffffff",
    textColor: "#0f172a",
    mutedColor: "#475569",
    borderColor: "#e2e8f0",
    accentColor: "#003399",
    borderRadius: 10,
  },
};

const uid = (prefix = "id") =>
  `${prefix}_${Math.random().toString(36).slice(2, 7)}${Date.now().toString(36).slice(-3)}`;

function utf8Bytes(str) {
  try {
    return new TextEncoder().encode(str).length;
  } catch {
    return str.length;
  }
}

function expandHex(hex) {
  if (typeof hex !== "string") return "#000000";
  const v = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(v)) return v;
  if (/^#[0-9a-fA-F]{3}$/.test(v)) {
    return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  }
  return "#000000";
}

function sanitizeColor(val, fallback) {
  if (typeof val === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(val.trim())) {
    return expandHex(val.trim());
  }
  return fallback;
}

function sanitizeId(val, fallback) {
  if (typeof val === "string" && /^[a-zA-Z0-9_-]{1,36}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function sanitizeUrl(val, allowRelative = true) {
  if (typeof val !== "string") return "";
  const v = val.trim();
  if (!v || v.length > 400) return "";
  if (v.startsWith("https://") || v.startsWith("http://") || v.startsWith("//")) return v;
  if (allowRelative && v.startsWith("/")) return v;
  return "";
}

function sanitizeElectronicContact(val) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, 200);
}

function isValidElectronicAddress(val) {
  const v = String(val || "").trim();
  if (!v) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return true;
  if (/^https?:\/\/\S+\.\S+/i.test(v)) return true;
  return false;
}

function isSamplePlaceholder(op) {
  if (!op) return true;
  const hay = `${op.label || ""} ${op.name || ""} ${op.electronicAddress || ""}`.toLowerCase();
  return (
    hay.includes("example.com") ||
    hay.includes("sample ") ||
    hay.includes("replace before live") ||
    hay.includes("musterstraße")
  );
}

function normalizeGaranDuration(raw) {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(".", ",")
    .replace(/[^0-9,]/g, "");
  return cleaned.slice(0, 6);
}

function checkGaranDuration(val) {
  const s = String(val || "").trim();
  if (!s) return { valid: false, reason: "Required (e.g. 3, 5, or 2,5)" };
  if (!/^\d+(,5)?$/.test(s)) {
    return { valid: false, reason: "Use whole years (3, 5) or half years with comma (2,5)." };
  }
  const num = parseFloat(s.replace(",", "."));
  if (Number.isNaN(num) || num <= 2) {
    return { valid: false, reason: "Must exceed 2 years (e.g. 2,5 or 3)." };
  }
  if (num > 99) {
    return { valid: false, reason: "Enter a realistic duration under 100 years." };
  }
  return { valid: true, numeric: num };
}

function sanitizeLangMap(raw, maxLen = 500, dropEmpty = false) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  Object.entries(raw).forEach(([k, v]) => {
    const code = String(k || "").toLowerCase().trim();
    if (VALID_LANGS.has(code) && typeof v === "string") {
      const trimmed = v.slice(0, maxLen);
      if (!dropEmpty || trimmed.trim().length > 0) out[code] = trimmed;
    }
  });
  return out;
}

function sanitizeUrlLangMap(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  Object.entries(raw).forEach(([k, v]) => {
    const code = String(k || "").toLowerCase().trim();
    if (VALID_LANGS.has(code)) {
      const url = sanitizeUrl(v, true);
      if (url) out[code] = url;
    }
  });
  return out;
}

function sanitizeConfig(raw, { dropEmptyLang = false } = {}) {
  const g = raw?.gpsr || {};
  const w = raw?.warranty || {};
  const d = raw?.display || {};

  const operators = Array.isArray(g.operators)
    ? g.operators.slice(0, MAX_OPERATORS).map((op, i) => ({
        id: sanitizeId(op?.id, `op_${i + 1}`),
        role: op?.role === "rp" ? "rp" : "manufacturer",
        label: String(op?.label ?? "").slice(0, 60),
        name: String(op?.name ?? "").slice(0, 120),
        postalAddress: String(op?.postalAddress ?? "").slice(0, 220),
        electronicAddress: sanitizeElectronicContact(op?.electronicAddress),
        isEU: op?.isEU !== false,
      }))
    : DEFAULT_CONFIG.gpsr.operators;

  const opIds = new Set(operators.map((o) => o.id));

  const rules =
    Array.isArray(g.rules) && g.rules.length > 0
      ? g.rules.slice(0, MAX_RULES).map((r, i) => {
          const mt = MATCH_PRIORITY.includes(r?.matchType) ? r.matchType : "default";
          return {
            id: sanitizeId(r?.id, `rule_${i + 1}`),
            name: String(r?.name ?? `Rule ${i + 1}`).slice(0, 60),
            matchType: mt,
            matchValue: mt === "default" ? "" : String(r?.matchValue ?? "").trim().slice(0, 120),
            manufacturerId: opIds.has(r?.manufacturerId) ? r.manufacturerId : "",
            rpId: opIds.has(r?.rpId) ? r.rpId : "",
            warnings: sanitizeLangMap(r?.warnings, 480, dropEmptyLang),
            safetyNotes: sanitizeLangMap(r?.safetyNotes, 320, dropEmptyLang),
          };
        })
      : DEFAULT_CONFIG.gpsr.rules;

  const garanItems = Array.isArray(w.garanItems)
    ? w.garanItems.slice(0, MAX_GARAN).map((gi, i) => {
        const mt = MATCH_PRIORITY.includes(gi?.matchType) ? gi.matchType : "handle";
        return {
          id: sanitizeId(gi?.id, `garan_${i + 1}`),
          matchType: mt,
          matchValue: mt === "default" ? "" : String(gi?.matchValue ?? "").trim().slice(0, 120),
          years: normalizeGaranDuration(gi?.years),
          brand: String(gi?.brand ?? "").slice(0, 64),
          model: String(gi?.model ?? "").slice(0, 64),
          officialLabelUrl: sanitizeUrl(gi?.officialLabelUrl, true),
          eligibilityConfirmed: gi?.eligibilityConfirmed === true,
          enabled: gi?.enabled !== false,
        };
      })
    : [];

  return {
    version: 1,
    gpsr: {
      enabled: g.enabled !== false,
      showProductId: g.showProductId !== false,
      heading: String(g.heading ?? DEFAULT_CONFIG.gpsr.heading).slice(0, 80),
      operators,
      rules,
    },
    warranty: {
      noticeEnabled: w.noticeEnabled !== false,
      noticeHeading: String(w.noticeHeading ?? DEFAULT_CONFIG.warranty.noticeHeading).slice(0, 80),
      noticeLinkText: String(
        w.noticeLinkText ?? DEFAULT_CONFIG.warranty.noticeLinkText
      ).slice(0, 80),
      noticeSummary: String(
        w.noticeSummary ?? DEFAULT_CONFIG.warranty.noticeSummary
      ).slice(0, 320),
      noticeUrls: sanitizeUrlLangMap(w.noticeUrls),
      garanEnabled: w.garanEnabled !== false,
      garanDisplayMode: w.garanDisplayMode === "full" ? "full" : "nested",
      garanHeading: String(w.garanHeading ?? DEFAULT_CONFIG.warranty.garanHeading).slice(0, 80),
      garanLinkText: String(
        w.garanLinkText ?? DEFAULT_CONFIG.warranty.garanLinkText
      ).slice(0, 80),
      garanItems,
    },
    display: {
      euOnly: d.euOnly === true,
      layoutStyle: ["accordion", "card", "compact"].includes(d.layoutStyle)
        ? d.layoutStyle
        : "accordion",
      bgColor: sanitizeColor(d.bgColor, DEFAULT_CONFIG.display.bgColor),
      textColor: sanitizeColor(d.textColor, DEFAULT_CONFIG.display.textColor),
      mutedColor: sanitizeColor(d.mutedColor, DEFAULT_CONFIG.display.mutedColor),
      borderColor: sanitizeColor(d.borderColor, DEFAULT_CONFIG.display.borderColor),
      accentColor: sanitizeColor(d.accentColor, DEFAULT_CONFIG.display.accentColor),
      borderRadius: Math.max(0, Math.min(20, parseInt(d.borderRadius ?? 10, 10) || 0)),
    },
  };
}

function matchProductAgainstRule(product, rules) {
  if (!Array.isArray(rules) || rules.length === 0) return null;
  const pHandle = (product.handle || "").toLowerCase();
  const pType = (product.productType || "").toLowerCase();
  const pTags = (product.tags || []).map((t) => t.toLowerCase());
  const pCols = (product.collectionHandles || []).map((c) => c.toLowerCase());

  for (const mt of MATCH_PRIORITY) {
    for (const r of rules) {
      if (r.matchType !== mt) continue;
      if (mt === "default") return r;
      const val = (r.matchValue || "").toLowerCase().trim();
      if (!val) continue;
      if (mt === "handle" && pHandle === val) return r;
      if (mt === "collection" && pCols.includes(val)) return r;
      if (mt === "tag" && pTags.includes(val)) return r;
      if (mt === "product_type" && pType === val) return r;
    }
  }
  return null;
}

function evaluateProductReadiness(product, config, requiredLangs) {
  const issues = [];
  const rule = matchProductAgainstRule(product, config.gpsr.rules);
  const opById = new Map(config.gpsr.operators.map((o) => [o.id, o]));

  if (!config.gpsr.enabled) {
    issues.push("GPSR block disabled");
  } else if (!rule) {
    issues.push("No matching GPSR rule");
  } else {
    const mfr = opById.get(rule.manufacturerId);
    const rp = opById.get(rule.rpId);

    if (!mfr) {
      issues.push("Missing manufacturer");
    } else {
      if (!mfr.name?.trim() || !mfr.postalAddress?.trim()) {
        issues.push("Incomplete manufacturer address");
      }
      if (!isValidElectronicAddress(mfr.electronicAddress)) {
        issues.push("Invalid manufacturer email/URL");
      }
      if (isSamplePlaceholder(mfr)) issues.push("Replace sample manufacturer");
      if (mfr.isEU === false && !rp) issues.push("Non-EU manufacturer needs EU RP");
    }

    if (rp) {
      if (!rp.name?.trim() || !rp.postalAddress?.trim()) {
        issues.push("Incomplete EU RP address");
      }
      if (!isValidElectronicAddress(rp.electronicAddress)) {
        issues.push("Invalid EU RP email/URL");
      }
      if (isSamplePlaceholder(rp)) issues.push("Replace sample EU RP");
    }

    const langsToCheck = requiredLangs.length > 0 ? requiredLangs : ["en"];
    langsToCheck.forEach((lg) => {
      if (!rule.warnings?.[lg]?.trim()) {
        issues.push(`Missing ${lg.toUpperCase()} warning`);
      }
    });
  }

  const matchedGaran = config.warranty.garanItems.find((gi) => {
    if (!gi.enabled) return false;
    return matchProductAgainstRule(product, [gi]) !== null;
  });

  if (matchedGaran) {
    const durCheck = checkGaranDuration(matchedGaran.years);
    if (!durCheck.valid) issues.push(`GARAN duration: ${durCheck.reason}`);
    if (!matchedGaran.brand?.trim() || !matchedGaran.model?.trim()) {
      issues.push("GARAN missing brand/model");
    }
    if (!matchedGaran.eligibilityConfirmed) issues.push("GARAN eligibility unchecked");
  }

  return { rule, matchedGaran, issues, ready: issues.length === 0 };
}

function arrayMove(arr, from, to) {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr;
  const copy = arr.slice();
  const [moved] = copy.splice(from, 1);
  copy.splice(to, 0, moved);
  return copy;
}

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  const metaRes = await admin.graphql(`#graphql
    query LoadEuTrustConfig {
      currentAppInstallation {
        id
        metafield(namespace: "eu_trust", key: "config_v1") {
          value
        }
      }
      shop {
        name
        myshopifyDomain
      }
    }
  `);
  const metaJson = await metaRes.json();
  if (metaJson?.errors?.length) {
    console.error("LoadEuTrustConfig GraphQL errors:", metaJson.errors);
  }
  const installation = metaJson?.data?.currentAppInstallation;

  let stored = null;
  if (installation?.metafield?.value) {
    try {
      stored = JSON.parse(installation.metafield.value);
    } catch {
      stored = null;
    }
  }

  let products = [];
  let collections = [];
  try {
    const catRes = await admin.graphql(`#graphql
      query LoadCatalogForEuTrust {
        products(first: 50) {
          nodes {
            id
            title
            handle
            productType
            vendor
            tags
            collections(first: 10) {
              nodes {
                handle
              }
            }
          }
        }
        collections(first: 50) {
          nodes {
            id
            title
            handle
          }
        }
      }
    `);
    const catJson = await catRes.json();
    products = (catJson?.data?.products?.nodes || []).map((p) => ({
      id: p.id,
      title: p.title,
      handle: p.handle,
      productType: p.productType || "",
      vendor: p.vendor || "",
      tags: p.tags || [],
      collectionHandles: (p.collections?.nodes || []).map((c) => c.handle),
    }));
    collections = (catJson?.data?.collections?.nodes || []).map((c) => ({
      title: c.title,
      handle: c.handle,
    }));
  } catch (err) {
    console.error("EU Trust catalog scan skipped:", err);
  }

  return {
    ownerId: installation?.id || "",
    shopName: metaJson?.data?.shop?.name || "Your Store",
    shopDomain: metaJson?.data?.shop?.myshopifyDomain || "",
    data: stored ? sanitizeConfig(stored) : DEFAULT_CONFIG,
    catalog: { products, collections },
  };
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const ownerId = String(formData.get("ownerId") || "");
  const rawJson = String(formData.get("payload") || "{}");

  if (!ownerId) {
    return { saved: false, message: "Missing app installation identifier." };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { saved: false, message: "Invalid JSON payload." };
  }

  const clean = sanitizeConfig(parsed, { dropEmptyLang: true });
  const serialized = JSON.stringify(clean);
  const bytes = utf8Bytes(serialized);
  if (bytes > SAFE_MAX_BYTES) {
    return {
      saved: false,
      message: `Configuration is ${(bytes / 1024).toFixed(1)} KB, exceeding the safe 100 KB budget (Shopify JSON metafield cap is 128 KB).`,
    };
  }

  try {
    const res = await admin.graphql(
      `#graphql
      mutation SaveEuTrustConfig($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          metafields { id }
          userErrors { field message }
        }
      }`,
      {
        variables: {
          metafields: [
            {
              ownerId,
              namespace: "eu_trust",
              key: "config_v1",
              type: "json",
              value: serialized,
            },
          ],
        },
      }
    );
    const out = await res.json();
    if (out?.errors?.length) {
      return { saved: false, message: out.errors[0].message || "GraphQL error while saving." };
    }
    const errs = out?.data?.metafieldsSet?.userErrors || [];
    if (errs.length > 0) return { saved: false, message: errs[0].message };

    return {
      saved: true,
      message: "Published! Refresh your storefront product page to see the updated block.",
      savedPayload: clean,
    };
  } catch (err) {
    console.error("EU Trust save failed:", err);
    return { saved: false, message: "Could not save settings. Please try again." };
  }
};

function ColorField({ label, value, onChange }) {
  return (
    <TextField
      label={label}
      value={value}
      onChange={onChange}
      autoComplete="off"
      prefix={
        <input
          type="color"
          aria-label={`Pick ${label}`}
          value={expandHex(value)}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: "18px",
            height: "18px",
            padding: 0,
            border: "1px solid rgba(15,23,42,0.2)",
            borderRadius: "4px",
            cursor: "pointer",
            background: "transparent",
          }}
        />
      }
    />
  );
}

function StorefrontLivePreview({ cfg }) {
  const d = cfg.display;
  const sampleMfr = cfg.gpsr.operators.find((o) => o.role === "manufacturer");
  const sampleWarning =
    cfg.gpsr.rules[0]?.warnings?.en ||
    "Follow care and usage instructions provided with the product.";

  return (
    <div
      style={{
        background: d.bgColor,
        color: d.textColor,
        border: `1px solid ${d.borderColor}`,
        borderRadius: `${d.borderRadius}px`,
        overflow: "hidden",
        fontSize: "13px",
        lineHeight: 1.5,
      }}
    >
      {d.layoutStyle === "accordion" && (
        <div
          style={{
            padding: "11px 14px",
            fontWeight: 600,
            borderBottom: `1px solid ${d.borderColor}`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{cfg.gpsr.heading || "Product Safety Information (GPSR)"}</span>
          <span style={{ color: d.accentColor, fontSize: "16px", lineHeight: 1 }}>−</span>
        </div>
      )}
      <div
        style={{
          padding: d.layoutStyle === "compact" ? "10px 12px" : "12px 14px",
          display: "grid",
          gap: "10px",
        }}
      >
        {cfg.gpsr.enabled && (
          <div>
            <div style={{ fontWeight: 600, marginBottom: "4px" }}>
              {cfg.gpsr.heading || "Product Safety Information (GPSR)"}
            </div>
            <div
              style={{
                padding: "8px 10px",
                border: `1px solid ${d.borderColor}`,
                borderRadius: `${Math.max(0, Math.round(d.borderRadius * 0.6))}px`,
              }}
            >
              <div
                style={{
                  fontSize: "10px",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  color: d.accentColor,
                  letterSpacing: "0.04em",
                }}
              >
                Manufacturer
              </div>
              <div style={{ fontWeight: 600 }}>
                {sampleMfr?.name || "Example Manufacturer GmbH"}
              </div>
              <div style={{ color: d.mutedColor, fontSize: "12px" }}>
                {sampleMfr?.postalAddress || "Berlin, Germany"}
              </div>
              <div style={{ color: d.accentColor, textDecoration: "underline", fontSize: "12px" }}>
                {sampleMfr?.electronicAddress || "safety@example.com"}
              </div>
            </div>
            <div style={{ color: d.mutedColor, fontSize: "12px", marginTop: "6px" }}>
              <strong>Safety warning:</strong> {sampleWarning}
            </div>
          </div>
        )}
        {cfg.warranty.noticeEnabled && (
          <div style={{ borderTop: `1px solid ${d.borderColor}`, paddingTop: "8px" }}>
            <div style={{ fontWeight: 600 }}>
              {cfg.warranty.noticeHeading || "EU Legal Guarantee (2 Years)"}
            </div>
            <div style={{ color: d.mutedColor, fontSize: "12px" }}>
              {cfg.warranty.noticeSummary}
            </div>
            <span style={{ color: d.accentColor, textDecoration: "underline", fontSize: "12px" }}>
              {cfg.warranty.noticeLinkText || "Learn about your legal guarantee rights"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function EuComplianceConsole() {
  const { ownerId, shopName, data: initialData, catalog } = useLoaderData();
  const actionResult = useActionData();
  const submit = useSubmit();
  const nav = useNavigation();

  const saving = nav.state === "submitting";
  const [baseline, setBaseline] = useState(initialData);
  const [cfg, setCfg] = useState(initialData);
  const [tab, setTab] = useState(0);
  const [noticeOpen, setNoticeOpen] = useState(false);

  const [scanFilter, setScanFilter] = useState("all");
  const [scanQuery, setScanQuery] = useState("");
  const [expandedRuleId, setExpandedRuleId] = useState(initialData.gpsr.rules[0]?.id || "");
  const [langPick, setLangPick] = useState("en");
  const [copyTargetLang, setCopyTargetLang] = useState("de");
  const [noticeLangPick, setNoticeLangPick] = useState("en");
  const [importText, setImportText] = useState("");
  const [backupMsg, setBackupMsg] = useState(null);

  useEffect(() => {
    if (actionResult) {
      setNoticeOpen(true);
      if (actionResult.savedPayload) {
        setCfg(actionResult.savedPayload);
        setBaseline(actionResult.savedPayload);
      }
    }
  }, [actionResult]);

  const serialized = useMemo(() => JSON.stringify(cfg), [cfg]);
  const bytes = useMemo(() => utf8Bytes(serialized), [serialized]);
  const isDirty = useMemo(() => serialized !== JSON.stringify(baseline), [serialized, baseline]);

  const handleSave = useCallback(() => {
    setNoticeOpen(false);
    submit({ ownerId, payload: serialized }, { method: "post" });
  }, [ownerId, serialized, submit]);

  const activeLangs = useMemo(() => {
    const s = new Set(["en"]);
    cfg.gpsr.rules.forEach((r) => {
      Object.entries(r.warnings || {}).forEach(([k, v]) => {
        if (VALID_LANGS.has(k) && v?.trim()) s.add(k);
      });
    });
    return Array.from(s);
  }, [cfg.gpsr.rules]);

  const configuredNoticeLangs = useMemo(
    () =>
      Object.keys(cfg.warranty.noticeUrls || {}).filter((k) => cfg.warranty.noticeUrls[k]?.trim()),
    [cfg.warranty.noticeUrls]
  );

  const scanResults = useMemo(
    () =>
      catalog.products.map((p) => ({
        product: p,
        ...evaluateProductReadiness(p, cfg, activeLangs),
      })),
    [catalog.products, cfg, activeLangs]
  );

  const readyCount = scanResults.filter((r) => r.ready).length;
  const issueCount = scanResults.length - readyCount;
  const score =
    scanResults.length > 0 ? Math.round((readyCount / scanResults.length) * 100) : 100;

  const filteredScan = useMemo(() => {
    const q = scanQuery.trim().toLowerCase();
    return scanResults.filter((r) => {
      if (scanFilter === "issues" && r.ready) return false;
      if (!q) return true;
      return (
        r.product.title.toLowerCase().includes(q) ||
        r.product.handle.toLowerCase().includes(q) ||
        (r.rule?.name || "").toLowerCase().includes(q)
      );
    });
  }, [scanResults, scanFilter, scanQuery]);

  const handleExportAuditCsv = () => {
    const header = [
      "Product Title",
      "Handle",
      "Status",
      "Matched GPSR Rule",
      "GARAN Match",
      "Issues",
    ];
    const esc = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const rows = scanResults.map((r) => [
      r.product.title,
      r.product.handle,
      r.ready ? "Ready" : "Needs attention",
      r.rule?.name || "",
      r.matchedGaran ? `${r.matchedGaran.years}y (${r.matchedGaran.brand})` : "",
      r.issues.join("; "),
    ]);
    const csv = [header, ...rows].map((row) => row.map(esc).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "eu-compliance-audit.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const updateGpsr = (patch) => setCfg((c) => ({ ...c, gpsr: { ...c.gpsr, ...patch } }));
  const updateWarranty = (patch) =>
    setCfg((c) => ({ ...c, warranty: { ...c.warranty, ...patch } }));
  const updateDisplay = (patch) =>
    setCfg((c) => ({ ...c, display: { ...c.display, ...patch } }));

  const addOperator = (role) => {
    if (cfg.gpsr.operators.length >= MAX_OPERATORS) return;
    const next = {
      id: uid(role === "rp" ? "rp" : "mfr"),
      role,
      label: role === "rp" ? "New EU Responsible Person" : "New Manufacturer",
      name: "",
      postalAddress: "",
      electronicAddress: "",
      isEU: role === "rp",
    };
    updateGpsr({ operators: [...cfg.gpsr.operators, next] });
  };

  const updateOperator = (id, patch) => {
    updateGpsr({
      operators: cfg.gpsr.operators.map((op) => (op.id === id ? { ...op, ...patch } : op)),
    });
  };

  const deleteOperator = (id) => {
    updateGpsr({
      operators: cfg.gpsr.operators.filter((op) => op.id !== id),
      rules: cfg.gpsr.rules.map((r) => ({
        ...r,
        manufacturerId: r.manufacturerId === id ? "" : r.manufacturerId,
        rpId: r.rpId === id ? "" : r.rpId,
      })),
    });
  };

  const addRule = () => {
    if (cfg.gpsr.rules.length >= MAX_RULES) return;
    const firstMfr = cfg.gpsr.operators.find((o) => o.role === "manufacturer")?.id || "";
    const firstRp = cfg.gpsr.operators.find((o) => o.role === "rp")?.id || "";
    const newId = uid("rule");
    const next = {
      id: newId,
      name: `Rule ${cfg.gpsr.rules.length + 1}`,
      matchType: "collection",
      matchValue: catalog.collections[0]?.handle || "",
      manufacturerId: firstMfr,
      rpId: firstRp,
      warnings: { en: "" },
      safetyNotes: { en: "" },
    };
    updateGpsr({ rules: [next, ...cfg.gpsr.rules] });
    setExpandedRuleId(newId);
  };

  const updateRule = (id, updater) => {
    updateGpsr({
      rules: cfg.gpsr.rules.map((r) =>
        r.id === id ? (typeof updater === "function" ? updater(r) : { ...r, ...updater }) : r
      ),
    });
  };

  const copyRuleLangToTarget = (ruleId) => {
    const target = copyTargetLang === langPick ? "de" : copyTargetLang;
    updateRule(ruleId, (cur) => ({
      ...cur,
      warnings: { ...(cur.warnings || {}), [target]: cur.warnings?.[langPick] || "" },
      safetyNotes: { ...(cur.safetyNotes || {}), [target]: cur.safetyNotes?.[langPick] || "" },
    }));
  };

  const addGaranItem = () => {
    if (cfg.warranty.garanItems.length >= MAX_GARAN) return;
    const next = {
      id: uid("garan"),
      matchType: "handle",
      matchValue: catalog.products[0]?.handle || "",
      years: "3",
      brand: shopName.slice(0, 64),
      model: "",
      officialLabelUrl: "",
      eligibilityConfirmed: false,
      enabled: true,
    };
    updateWarranty({ garanItems: [...cfg.warranty.garanItems, next] });
  };

  const updateGaranItem = (id, patch) => {
    updateWarranty({
      garanItems: cfg.warranty.garanItems.map((gi) => (gi.id === id ? { ...gi, ...patch } : gi)),
    });
  };

  const manufacturerOptions = [
    { label: "— Select manufacturer —", value: "" },
    ...cfg.gpsr.operators
      .filter((o) => o.role === "manufacturer")
      .map((o) => ({ label: o.label || o.name || o.id, value: o.id })),
  ];
  const rpOptions = [
    { label: "— None (if manufacturer is in EU) —", value: "" },
    ...cfg.gpsr.operators
      .filter((o) => o.role === "rp")
      .map((o) => ({ label: o.label || o.name || o.id, value: o.id })),
  ];

  const tabs = [
    { id: "overview", content: `Overview (${score}%)`, panelID: "tab-overview" },
    { id: "gpsr", content: `GPSR Safety (${cfg.gpsr.rules.length})`, panelID: "tab-gpsr" },
    {
      id: "warranty",
      content: `Warranty & GARAN (${cfg.warranty.garanItems.length})`,
      panelID: "tab-warranty",
    },
    { id: "display", content: "Display & Preview", panelID: "tab-display" },
  ];

  const tableRows = filteredScan.slice(0, 50).map((r) => [
    <BlockStack key={`${r.product.id}_t`} gap="050">
      <Text as="span" variant="bodyMd" fontWeight="semibold">
        {r.product.title}
      </Text>
      <Text as="span" variant="bodySm" tone="subdued">
        /{r.product.handle}
      </Text>
    </BlockStack>,
    r.rule ? <Badge key={`${r.product.id}_r`}>{r.rule.name}</Badge> : "—",
    r.matchedGaran ? (
      <Badge key={`${r.product.id}_g`} tone="info">
        {`${r.matchedGaran.years}y`}
      </Badge>
    ) : (
      "—"
    ),
    r.ready ? (
      <Badge key={`${r.product.id}_ok`} tone="success">Ready</Badge>
    ) : (
      <Badge key={`${r.product.id}_warn`} tone="attention">
        {`${r.issues.length} issue${r.issues.length > 1 ? "s" : ""}`}
      </Badge>
    ),
    r.issues.length > 0 ? r.issues.join(" · ") : "All configured fields present",
  ]);

  return (
    <Page
      title="TrustBadge EU: EU GPSR & Warranty"
      titleMetadata={
        <InlineStack gap="150">
          {isDirty ? (
            <Badge tone="attention">Unsaved changes</Badge>
          ) : (
            <Badge tone="success">Published</Badge>
          )}
          <Badge tone={cfg.display.euOnly ? "info" : undefined}>
            {cfg.display.euOnly ? "EU-27 Only" : "Global View"}
          </Badge>
        </InlineStack>
      }
      subtitle="Lightweight GPSR (EU 2023/988), Legal Guarantee Notice & GARAN label (EU 2025/1960). Zero customer PII."
      primaryAction={{
        content: saving ? "Publishing..." : "Save & Publish",
        onAction: handleSave,
        loading: saving,
      }}
      secondaryActions={[
        ...(isDirty ? [{ content: "Discard", onAction: () => setCfg(baseline) }] : []),
        { content: "Export Audit CSV", onAction: handleExportAuditCsv },
      ]}
    >
      <BlockStack gap="400">
        {noticeOpen && actionResult && (
          <Banner
            tone={actionResult.saved ? "success" : "critical"}
            title={actionResult.message}
            onDismiss={() => setNoticeOpen(false)}
          />
        )}

        {bytes > WARN_BYTES && bytes <= SAFE_MAX_BYTES && (
          <Banner tone="warning" title="Approaching metafield size budget">
            <Text as="p" variant="bodySm">
              Current config is {(bytes / 1024).toFixed(1)} KB of the 100 KB safe budget (128 KB Shopify cap).
            </Text>
          </Banner>
        )}

        <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
          <Card>
            <BlockStack gap="200">
              <InlineStack align="space-between" blockAlign="center">
                <Text as="h3" variant="headingSm" tone="subdued">Catalog Readiness</Text>
                <Badge tone={score === 100 ? "success" : "attention"}>{`${score}%`}</Badge>
              </InlineStack>
              <Text as="p" variant="headingXl">{`${readyCount} / ${scanResults.length}`}</Text>
              <ProgressBar progress={score} tone={score === 100 ? "success" : "primary"} size="small" />
              <Text as="p" variant="bodySm" tone="subdued">
                First 50 products · {issueCount} need attention
              </Text>
            </BlockStack>
          </Card>

          <Card>
            <BlockStack gap="200">
              <Text as="h3" variant="headingSm" tone="subdued">Active Compliance Modules</Text>
              <InlineStack gap="150" wrap>
                <Badge tone={cfg.gpsr.enabled ? "success" : undefined}>
                  {cfg.gpsr.enabled ? "GPSR On" : "GPSR Off"}
                </Badge>
                <Badge tone={cfg.warranty.noticeEnabled ? "success" : undefined}>
                  {cfg.warranty.noticeEnabled ? "2Y Notice On" : "2Y Notice Off"}
                </Badge>
                <Badge tone={cfg.warranty.garanEnabled ? "info" : undefined}>
                  {`GARAN (${cfg.warranty.garanItems.filter((g) => g.enabled).length})`}
                </Badge>
              </InlineStack>
              <Text as="p" variant="bodySm" tone="subdued">
                Active languages: {activeLangs.map((l) => l.toUpperCase()).join(", ")}
              </Text>
            </BlockStack>
          </Card>

          <Card>
            <BlockStack gap="200">
              <InlineStack align="space-between" blockAlign="center">
                <Text as="h3" variant="headingSm" tone="subdued">Storage Budget</Text>
                <Badge tone={bytes > SAFE_MAX_BYTES * 0.85 ? "critical" : "info"}>
                  {`${(bytes / 1024).toFixed(1)} KB`}
                </Badge>
              </InlineStack>
              <Text as="p" variant="headingXl">
                {`${Math.min(100, Math.round((bytes / SAFE_MAX_BYTES) * 100))}%`}
              </Text>
              <ProgressBar
                progress={Math.min(100, Math.round((bytes / SAFE_MAX_BYTES) * 100))}
                size="small"
                tone={bytes > SAFE_MAX_BYTES * 0.85 ? "critical" : "primary"}
              />
              <Text as="p" variant="bodySm" tone="subdued">
                App metafield (safe limit 100 / 128 KB max)
              </Text>
            </BlockStack>
          </Card>
        </InlineGrid>

        <Card padding="0">
          <Tabs tabs={tabs} selected={tab} onSelect={setTab} fitted>
            <Box padding="400">
              {tab === 0 && (
                <BlockStack gap="400">
                  <InlineStack align="space-between" blockAlign="center" wrap gap="200">
                    <div style={{ minWidth: "260px", flex: 1 }}>
                      <TextField
                        label="Search products or rules"
                        labelHidden
                        placeholder="Search by product title, handle, or rule name..."
                        value={scanQuery}
                        onChange={setScanQuery}
                        clearButton
                        onClearButtonClick={() => setScanQuery("")}
                        autoComplete="off"
                      />
                    </div>
                    <ButtonGroup variant="segmented">
                      <Button
                        size="slim"
                        pressed={scanFilter === "all"}
                        onClick={() => setScanFilter("all")}
                      >
                        All ({scanResults.length})
                      </Button>
                      <Button
                        size="slim"
                        pressed={scanFilter === "issues"}
                        onClick={() => setScanFilter("issues")}
                      >
                        Needs attention ({issueCount})
                      </Button>
                    </ButtonGroup>
                  </InlineStack>

                  {tableRows.length === 0 ? (
                    <Banner tone="success" title="No matching products found" />
                  ) : (
                    <DataTable
                      columnContentTypes={["text", "text", "text", "text", "text"]}
                      headings={["Product", "GPSR Rule", "GARAN", "Status", "Missing / Notes"]}
                      rows={tableRows}
                    />
                  )}
                </BlockStack>
              )}

              {tab === 1 && (
                <BlockStack gap="400">
                  <Box padding="300" background="bg-surface-secondary" borderRadius="200">
                    <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
                      <TextField
                        label="Storefront GPSR section heading"
                        value={cfg.gpsr.heading}
                        onChange={(v) => updateGpsr({ heading: v })}
                        autoComplete="off"
                      />
                      <Box paddingBlockStart="600">
                        <InlineStack gap="400" wrap>
                          <Checkbox
                            label="Enable GPSR block"
                            checked={cfg.gpsr.enabled}
                            onChange={(v) => updateGpsr({ enabled: v })}
                          />
                          <Checkbox
                            label="Auto-show SKU, barcode & type"
                            checked={cfg.gpsr.showProductId}
                            onChange={(v) => updateGpsr({ showProductId: v })}
                          />
                        </InlineStack>
                      </Box>
                    </InlineGrid>
                  </Box>

                  <Divider />

                  <InlineStack align="space-between" blockAlign="center" wrap>
                    <Text as="h2" variant="headingMd">
                      Manufacturers &amp; EU Responsible Persons ({cfg.gpsr.operators.length}/{MAX_OPERATORS})
                    </Text>
                    <InlineStack gap="150">
                      <Button
                        size="slim"
                        onClick={() => addOperator("manufacturer")}
                        disabled={cfg.gpsr.operators.length >= MAX_OPERATORS}
                      >
                        + Manufacturer
                      </Button>
                      <Button
                        size="slim"
                        onClick={() => addOperator("rp")}
                        disabled={cfg.gpsr.operators.length >= MAX_OPERATORS}
                      >
                        + EU Responsible Person
                      </Button>
                    </InlineStack>
                  </InlineStack>

                  <InlineGrid columns={{ xs: 1, lg: 2 }} gap="300">
                    {cfg.gpsr.operators.map((op) => {
                      const emailOk = isValidElectronicAddress(op.electronicAddress);
                      const isSample = isSamplePlaceholder(op);
                      return (
                        <Box
                          key={op.id}
                          padding="300"
                          borderWidth="025"
                          borderColor="border"
                          borderRadius="200"
                        >
                          <BlockStack gap="200">
                            <InlineStack align="space-between" blockAlign="center" wrap>
                              <InlineStack gap="150" blockAlign="center">
                                <Badge tone={op.role === "rp" ? "info" : "success"}>
                                  {op.role === "rp" ? "EU RP / Importer" : "Manufacturer"}
                                </Badge>
                                {isSample && <Badge tone="warning">Sample</Badge>}
                              </InlineStack>
                              <Button
                                size="slim"
                                variant="plain"
                                tone="critical"
                                onClick={() => deleteOperator(op.id)}
                              >
                                Delete
                              </Button>
                            </InlineStack>
                            <InlineGrid columns={{ xs: 1, sm: 2 }} gap="200">
                              <Select
                                label="Role"
                                options={OPERATOR_ROLE_OPTIONS}
                                value={op.role}
                                onChange={(v) => updateOperator(op.id, { role: v })}
                              />
                              <TextField
                                label="Internal nickname"
                                value={op.label}
                                onChange={(v) => updateOperator(op.id, { label: v })}
                                autoComplete="off"
                              />
                            </InlineGrid>
                            <TextField
                              label="Legal name / trademark"
                              value={op.name}
                              onChange={(v) => updateOperator(op.id, { name: v })}
                              autoComplete="off"
                            />
                            <TextField
                              label="Postal address"
                              placeholder="Street, postal code, city, country"
                              value={op.postalAddress}
                              onChange={(v) => updateOperator(op.id, { postalAddress: v })}
                              autoComplete="off"
                            />
                            <TextField
                              label="Electronic address (email or contact URL)"
                              placeholder="safety@yourdomain.com"
                              value={op.electronicAddress}
                              error={
                                op.electronicAddress && !emailOk
                                  ? "Enter a valid email or http(s) URL."
                                  : undefined
                              }
                              onChange={(v) => updateOperator(op.id, { electronicAddress: v })}
                              autoComplete="off"
                            />
                            {op.role === "manufacturer" && (
                              <Checkbox
                                label="Established inside the EU"
                                checked={op.isEU !== false}
                                onChange={(v) => updateOperator(op.id, { isEU: v })}
                              />
                            )}
                          </BlockStack>
                        </Box>
                      );
                    })}
                  </InlineGrid>

                  <Divider />

                  <InlineStack align="space-between" blockAlign="center" wrap gap="200">
                    <BlockStack gap="050">
                      <Text as="h2" variant="headingMd">
                        Matching Rules ({cfg.gpsr.rules.length}/{MAX_RULES})
                      </Text>
                      <Text as="p" variant="bodySm" tone="subdued">
                        Priority order: handle → collection → tag → product_type → default
                      </Text>
                    </BlockStack>
                    <Button
                      size="slim"
                      variant="primary"
                      onClick={addRule}
                      disabled={cfg.gpsr.rules.length >= MAX_RULES}
                    >
                      + Add rule
                    </Button>
                  </InlineStack>

                  <Box padding="200" background="bg-surface-secondary" borderRadius="200">
                    <InlineStack gap="300" blockAlign="center" wrap>
                      <InlineStack gap="150" blockAlign="center">
                        <Text as="span" variant="bodySm" fontWeight="semibold">
                          Editing language:
                        </Text>
                        <div style={{ minWidth: "180px" }}>
                          <Select
                            label="Warning language"
                            labelHidden
                            options={EU_LANG_OPTIONS}
                            value={langPick}
                            onChange={setLangPick}
                          />
                        </div>
                      </InlineStack>
                      <InlineStack gap="150" blockAlign="center">
                        <Text as="span" variant="bodySm" tone="subdued">
                          Quick copy target:
                        </Text>
                        <div style={{ minWidth: "160px" }}>
                          <Select
                            label="Target language"
                            labelHidden
                            options={EU_LANG_OPTIONS.filter((o) => o.value !== langPick)}
                            value={copyTargetLang === langPick ? "de" : copyTargetLang}
                            onChange={setCopyTargetLang}
                          />
                        </div>
                      </InlineStack>
                    </InlineStack>
                  </Box>

                  <BlockStack gap="200">
                    {cfg.gpsr.rules.map((r, ri) => {
                      const isOpen = expandedRuleId === r.id;
                      const filledLangCount = Object.values(r.warnings || {}).filter(
                        (v) => v && v.trim()
                      ).length;
                      return (
                        <Box
                          key={r.id}
                          padding="300"
                          borderWidth="025"
                          borderColor={isOpen ? "border-brand" : "border"}
                          borderRadius="200"
                        >
                          <BlockStack gap="200">
                            <InlineStack align="space-between" blockAlign="center" wrap gap="200">
                              <InlineStack gap="150" blockAlign="center" wrap>
                                <Badge>{`#${ri + 1}`}</Badge>
                                <Text as="span" variant="headingSm">{r.name}</Text>
                                <Badge tone={r.matchType === "default" ? "info" : undefined}>
                                  {r.matchType === "default"
                                    ? "Fallback"
                                    : `${r.matchType}: ${r.matchValue || "—"}`}
                                </Badge>
                                <Badge tone="success">{`${filledLangCount} lang`}</Badge>
                              </InlineStack>

                              <InlineStack gap="150" blockAlign="center">
                                <Button
                                  size="slim"
                                  onClick={() => setExpandedRuleId(isOpen ? "" : r.id)}
                                >
                                  {isOpen ? "Collapse" : "Edit"}
                                </Button>
                                <ButtonGroup>
                                  <Button
                                    size="slim"
                                    disabled={ri === 0}
                                    onClick={() =>
                                      updateGpsr({ rules: arrayMove(cfg.gpsr.rules, ri, ri - 1) })
                                    }
                                  >
                                    ↑
                                  </Button>
                                  <Button
                                    size="slim"
                                    disabled={ri === cfg.gpsr.rules.length - 1}
                                    onClick={() =>
                                      updateGpsr({ rules: arrayMove(cfg.gpsr.rules, ri, ri + 1) })
                                    }
                                  >
                                    ↓
                                  </Button>
                                </ButtonGroup>
                                <Button
                                  size="slim"
                                  variant="plain"
                                  tone="critical"
                                  disabled={cfg.gpsr.rules.length <= 1}
                                  onClick={() =>
                                    updateGpsr({
                                      rules: cfg.gpsr.rules.filter((x) => x.id !== r.id),
                                    })
                                  }
                                >
                                  Delete
                                </Button>
                              </InlineStack>
                            </InlineStack>

                            <Collapsible
                              open={isOpen}
                              id={`rule-collapse-${r.id}`}
                              transition={{ duration: "150ms", timingFunction: "ease-in-out" }}
                            >
                              <Box paddingBlockStart="200">
                                <BlockStack gap="200">
                                  <Divider />
                                  <InlineGrid columns={{ xs: 1, sm: 3 }} gap="200">
                                    <TextField
                                      label="Rule name"
                                      value={r.name}
                                      onChange={(v) => updateRule(r.id, { name: v })}
                                      autoComplete="off"
                                    />
                                    <Select
                                      label="Match condition"
                                      options={MATCH_TYPE_OPTIONS}
                                      value={r.matchType}
                                      onChange={(v) =>
                                        updateRule(r.id, {
                                          matchType: v,
                                          matchValue: v === "default" ? "" : r.matchValue,
                                        })
                                      }
                                    />
                                    {r.matchType !== "default" ? (
                                      <TextField
                                        label={
                                          r.matchType === "collection"
                                            ? "Collection handle"
                                            : r.matchType === "handle"
                                            ? "Product handle"
                                            : r.matchType === "tag"
                                            ? "Tag"
                                            : "Product type"
                                        }
                                        value={r.matchValue}
                                        onChange={(v) => updateRule(r.id, { matchValue: v })}
                                        autoComplete="off"
                                      />
                                    ) : (
                                      <Box paddingBlockStart="600">
                                        <Text as="span" variant="bodySm" tone="subdued">
                                          Applies to unmatched products
                                        </Text>
                                      </Box>
                                    )}
                                  </InlineGrid>

                                  <InlineGrid columns={{ xs: 1, sm: 2 }} gap="200">
                                    <Select
                                      label="Manufacturer"
                                      options={manufacturerOptions}
                                      value={r.manufacturerId}
                                      onChange={(v) => updateRule(r.id, { manufacturerId: v })}
                                    />
                                    <Select
                                      label="EU Responsible Person (if non-EU)"
                                      options={rpOptions}
                                      value={r.rpId}
                                      onChange={(v) => updateRule(r.id, { rpId: v })}
                                    />
                                  </InlineGrid>

                                  <TextField
                                    label={`Safety warnings (${langPick.toUpperCase()})`}
                                    multiline={2}
                                    placeholder="e.g. Choking hazard — small parts."
                                    value={r.warnings?.[langPick] || ""}
                                    onChange={(v) =>
                                      updateRule(r.id, (cur) => ({
                                        ...cur,
                                        warnings: { ...(cur.warnings || {}), [langPick]: v },
                                      }))
                                    }
                                    autoComplete="off"
                                  />
                                  <TextField
                                    label={`Age / usage / compliance note (${langPick.toUpperCase()}, optional)`}
                                    placeholder="e.g. CE marked · Wash cold before first use"
                                    value={r.safetyNotes?.[langPick] || ""}
                                    onChange={(v) =>
                                      updateRule(r.id, (cur) => ({
                                        ...cur,
                                        safetyNotes: { ...(cur.safetyNotes || {}), [langPick]: v },
                                      }))
                                    }
                                    autoComplete="off"
                                  />
                                  <InlineStack align="end">
                                    <Button size="slim" onClick={() => copyRuleLangToTarget(r.id)}>
                                      {`Copy ${langPick.toUpperCase()} text → ${(copyTargetLang === langPick ? "de" : copyTargetLang).toUpperCase()}`}
                                    </Button>
                                  </InlineStack>
                                </BlockStack>
                              </Box>
                            </Collapsible>
                          </BlockStack>
                        </Box>
                      );
                    })}
                  </BlockStack>
                </BlockStack>
              )}

              {tab === 2 && (
                <BlockStack gap="400">
                  <Box padding="300" borderWidth="025" borderColor="border" borderRadius="200">
                    <BlockStack gap="300">
                      <InlineStack align="space-between" blockAlign="center" wrap>
                        <Text as="h2" variant="headingMd">
                          1. Harmonised Legal Guarantee Notice
                        </Text>
                        <Checkbox
                          label="Show on storefront"
                          checked={cfg.warranty.noticeEnabled}
                          onChange={(v) => updateWarranty({ noticeEnabled: v })}
                        />
                      </InlineStack>

                      <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
                        <TextField
                          label="Heading"
                          value={cfg.warranty.noticeHeading}
                          onChange={(v) => updateWarranty({ noticeHeading: v })}
                          autoComplete="off"
                        />
                        <TextField
                          label="Official link text"
                          value={cfg.warranty.noticeLinkText}
                          onChange={(v) => updateWarranty({ noticeLinkText: v })}
                          autoComplete="off"
                        />
                      </InlineGrid>

                      <TextField
                        label="Fallback text reminder (when no official image URL is set)"
                        multiline={2}
                        value={cfg.warranty.noticeSummary}
                        onChange={(v) => updateWarranty({ noticeSummary: v })}
                        autoComplete="off"
                      />

                      <InlineGrid columns={{ xs: 1, sm: 3 }} gap="200">
                        <Select
                          label="Notice language"
                          options={EU_LANG_OPTIONS}
                          value={noticeLangPick}
                          onChange={setNoticeLangPick}
                        />
                        <div style={{ gridColumn: "span 2" }}>
                          <TextField
                            label={`Official colour image URL (${noticeLangPick.toUpperCase()})`}
                            placeholder="https://cdn.shopify.com/s/files/.../eu-legal-notice-en.svg"
                            value={cfg.warranty.noticeUrls?.[noticeLangPick] || ""}
                            onChange={(v) =>
                              updateWarranty({
                                noticeUrls: {
                                  ...(cfg.warranty.noticeUrls || {}),
                                  [noticeLangPick]: v,
                                },
                              })
                            }
                            autoComplete="off"
                          />
                        </div>
                      </InlineGrid>

                      <InlineStack gap="150" wrap blockAlign="center">
                        <Text as="span" variant="bodySm" tone="subdued">
                          Configured notice URLs:
                        </Text>
                        {configuredNoticeLangs.length === 0 ? (
                          <Badge>None yet (using text fallback)</Badge>
                        ) : (
                          configuredNoticeLangs.map((lg) => (
                            <Badge key={lg} tone="success">
                              {lg.toUpperCase()}
                            </Badge>
                          ))
                        )}
                      </InlineStack>
                    </BlockStack>
                  </Box>

                  <Box padding="300" borderWidth="025" borderColor="border" borderRadius="200">
                    <BlockStack gap="300">
                      <InlineStack align="space-between" blockAlign="center" wrap>
                        <BlockStack gap="050">
                          <Text as="h2" variant="headingMd">
                            2. GARAN Commercial Durability Label
                          </Text>
                          <Text as="p" variant="bodySm" tone="subdued">
                            Only for free, whole-product producer guarantees exceeding 2 years.
                          </Text>
                        </BlockStack>
                        <Button
                          size="slim"
                          variant="primary"
                          onClick={addGaranItem}
                          disabled={cfg.warranty.garanItems.length >= MAX_GARAN}
                        >
                          + Add GARAN rule
                        </Button>
                      </InlineStack>

                      <InlineGrid columns={{ xs: 1, sm: 3 }} gap="200">
                        <Box paddingBlockStart="600">
                          <Checkbox
                            label="Enable GARAN display"
                            checked={cfg.warranty.garanEnabled}
                            onChange={(v) => updateWarranty({ garanEnabled: v })}
                          />
                        </Box>
                        <Select
                          label="Online display mode"
                          options={[
                            { label: "Nested expandable", value: "nested" },
                            { label: "Always show full inline", value: "full" },
                          ]}
                          value={cfg.warranty.garanDisplayMode}
                          onChange={(v) => updateWarranty({ garanDisplayMode: v })}
                        />
                        <TextField
                          label="GARAN link text"
                          value={cfg.warranty.garanLinkText}
                          onChange={(v) => updateWarranty({ garanLinkText: v })}
                          autoComplete="off"
                        />
                      </InlineGrid>

                      {cfg.warranty.garanItems.length === 0 ? (
                        <Box padding="300" background="bg-surface-secondary" borderRadius="200">
                          <Text as="p" variant="bodySm" tone="subdued">
                            No GARAN labels configured yet.
                          </Text>
                        </Box>
                      ) : (
                        cfg.warranty.garanItems.map((gi) => {
                          const durCheck = checkGaranDuration(gi.years);
                          return (
                            <Box
                              key={gi.id}
                              padding="300"
                              background="bg-surface-secondary"
                              borderRadius="200"
                            >
                              <BlockStack gap="200">
                                <InlineStack align="space-between" blockAlign="center" wrap>
                                  <InlineStack gap="150" blockAlign="center">
                                    <Badge
                                      tone={
                                        durCheck.valid && gi.eligibilityConfirmed
                                          ? "success"
                                          : "attention"
                                      }
                                    >
                                      {durCheck.valid ? `${gi.years} Years` : "Check duration"}
                                    </Badge>
                                    <Text as="span" variant="headingSm">
                                      {gi.brand || "Untitled"} {gi.model ? `· ${gi.model}` : ""}
                                    </Text>
                                  </InlineStack>
                                  <InlineStack gap="200" blockAlign="center">
                                    <Checkbox
                                      label="Enabled"
                                      checked={gi.enabled}
                                      onChange={(v) => updateGaranItem(gi.id, { enabled: v })}
                                    />
                                    <Button
                                      size="slim"
                                      variant="plain"
                                      tone="critical"
                                      onClick={() =>
                                        updateWarranty({
                                          garanItems: cfg.warranty.garanItems.filter(
                                            (x) => x.id !== gi.id
                                          ),
                                        })
                                      }
                                    >
                                      Delete
                                    </Button>
                                  </InlineStack>
                                </InlineStack>

                                <InlineGrid columns={{ xs: 1, sm: 3 }} gap="200">
                                  <Select
                                    label="Applies to"
                                    options={MATCH_TYPE_OPTIONS}
                                    value={gi.matchType}
                                    onChange={(v) =>
                                      updateGaranItem(gi.id, {
                                        matchType: v,
                                        matchValue: v === "default" ? "" : gi.matchValue,
                                      })
                                    }
                                  />
                                  {gi.matchType !== "default" ? (
                                    <TextField
                                      label="Match value"
                                      value={gi.matchValue}
                                      onChange={(v) => updateGaranItem(gi.id, { matchValue: v })}
                                      autoComplete="off"
                                    />
                                  ) : (
                                    <Box paddingBlockStart="600">
                                      <Text as="span" variant="bodySm" tone="subdued">
                                        All products
                                      </Text>
                                    </Box>
                                  )}
                                  <TextField
                                    label="Duration (years)"
                                    placeholder="3, 5, or 2,5"
                                    value={gi.years}
                                    error={!durCheck.valid ? durCheck.reason : undefined}
                                    onChange={(v) =>
                                      updateGaranItem(gi.id, { years: normalizeGaranDuration(v) })
                                    }
                                    autoComplete="off"
                                  />
                                </InlineGrid>

                                <InlineGrid columns={{ xs: 1, sm: 3 }} gap="200">
                                  <TextField
                                    label="Brand / trademark"
                                    value={gi.brand}
                                    onChange={(v) => updateGaranItem(gi.id, { brand: v })}
                                    autoComplete="off"
                                  />
                                  <TextField
                                    label="Model identifier"
                                    value={gi.model}
                                    onChange={(v) => updateGaranItem(gi.id, { model: v })}
                                    autoComplete="off"
                                  />
                                  <TextField
                                    label="Official GARAN image URL"
                                    value={gi.officialLabelUrl}
                                    onChange={(v) =>
                                      updateGaranItem(gi.id, { officialLabelUrl: v })
                                    }
                                    autoComplete="off"
                                  />
                                </InlineGrid>

                                <Checkbox
                                  label="I confirm this guarantee is free of charge, covers the entire product, and exceeds 2 years."
                                  checked={gi.eligibilityConfirmed}
                                  onChange={(v) =>
                                    updateGaranItem(gi.id, { eligibilityConfirmed: v })
                                  }
                                />
                              </BlockStack>
                            </Box>
                          );
                        })
                      )}
                    </BlockStack>
                  </Box>
                </BlockStack>
              )}

              {tab === 3 && (
                <Layout>
                  <Layout.Section>
                    <BlockStack gap="400">
                      <Text as="h2" variant="headingMd">Storefront Display Settings</Text>
                      <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
                        <Select
                          label="Layout style"
                          options={[
                            { label: "Collapsible accordion (cleanest)", value: "accordion" },
                            { label: "Always-open bordered card", value: "card" },
                            { label: "Compact inline strip", value: "compact" },
                          ]}
                          value={cfg.display.layoutStyle}
                          onChange={(v) => updateDisplay({ layoutStyle: v })}
                        />
                        <Select
                          label="Corner radius"
                          options={[
                            { label: "Sharp (0px)", value: "0" },
                            { label: "Subtle (4px)", value: "4" },
                            { label: "Modern (10px)", value: "10" },
                            { label: "Rounded (16px)", value: "16" },
                          ]}
                          value={String(cfg.display.borderRadius)}
                          onChange={(v) => updateDisplay({ borderRadius: parseInt(v, 10) })}
                        />
                      </InlineGrid>

                      <Checkbox
                        label="Restrict display to EU-27 storefronts only"
                        helpText="Keep unchecked during testing/review so visitors outside the EU can inspect the block."
                        checked={cfg.display.euOnly}
                        onChange={(v) => updateDisplay({ euOnly: v })}
                      />

                      <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
                        <ColorField
                          label="Background"
                          value={cfg.display.bgColor}
                          onChange={(v) => updateDisplay({ bgColor: v })}
                        />
                        <ColorField
                          label="Text"
                          value={cfg.display.textColor}
                          onChange={(v) => updateDisplay({ textColor: v })}
                        />
                        <ColorField
                          label="Muted text"
                          value={cfg.display.mutedColor}
                          onChange={(v) => updateDisplay({ mutedColor: v })}
                        />
                        <ColorField
                          label="Border"
                          value={cfg.display.borderColor}
                          onChange={(v) => updateDisplay({ borderColor: v })}
                        />
                        <ColorField
                          label="Accent"
                          value={cfg.display.accentColor}
                          onChange={(v) => updateDisplay({ accentColor: v })}
                        />
                      </InlineGrid>

                      <Divider />

                      <InlineStack align="space-between" blockAlign="center" wrap>
                        <Text as="h2" variant="headingMd">JSON Backup &amp; Restore</Text>
                        <Button
                          size="slim"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(JSON.stringify(cfg, null, 2));
                              setBackupMsg({ tone: "success", text: "JSON backup copied." });
                            } catch {
                              setImportText(JSON.stringify(cfg, null, 2));
                              setBackupMsg({
                                tone: "warning",
                                text: "Copy manually from the box below.",
                              });
                            }
                          }}
                        >
                          Copy JSON backup
                        </Button>
                      </InlineStack>
                      {backupMsg && (
                        <Banner tone={backupMsg.tone} onDismiss={() => setBackupMsg(null)}>
                          {backupMsg.text}
                        </Banner>
                      )}
                      <TextField
                        label="Paste backup JSON"
                        multiline={3}
                        monospaced
                        value={importText}
                        onChange={setImportText}
                        autoComplete="off"
                      />
                      <InlineStack>
                        <Button
                          disabled={!importText.trim()}
                          onClick={() => {
                            try {
                              setCfg(sanitizeConfig(JSON.parse(importText)));
                              setBackupMsg({
                                tone: "success",
                                text: "Imported! Click Save & Publish to apply.",
                              });
                            } catch {
                              setBackupMsg({ tone: "critical", text: "Invalid JSON format." });
                            }
                          }}
                        >
                          Validate &amp; Load
                        </Button>
                      </InlineStack>
                    </BlockStack>
                  </Layout.Section>

                  <Layout.Section variant="oneThird">
                    <BlockStack gap="300">
                      <Card>
                        <BlockStack gap="200">
                          <Text as="h2" variant="headingMd">Live Storefront Preview</Text>
                          <StorefrontLivePreview cfg={cfg} />
                        </BlockStack>
                      </Card>
                      <Card>
                        <BlockStack gap="150">
                          <Text as="h2" variant="headingMd">Theme Setup</Text>
                          <Text as="p" variant="bodySm">
                            1. Open <strong>Online Store → Themes → Customize</strong> on a Product template.
                          </Text>
                          <Text as="p" variant="bodySm">
                            2. Click <strong>Add block → Apps → TrustBadge EU Block</strong> and save.
                          </Text>
                          <Text as="p" variant="bodySm">
                            Reference:{" "}
                            <Link url={EC_OFFICIAL_DOCS_URL} target="_blank">
                              EC Guidelines
                            </Link>
                            {" · "}
                            <Link url={EU_GUARANTEES_LINK} target="_blank">
                              Guarantees
                            </Link>
                            {" · "}
                            <Link url={EU_DURABILITY_LINK} target="_blank">
                              Durability
                            </Link>
                          </Text>
                        </BlockStack>
                      </Card>
                    </BlockStack>
                  </Layout.Section>
                </Layout>
              )}
            </Box>
          </Tabs>
        </Card>
      </BlockStack>
    </Page>
  );
}
