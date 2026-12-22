"""Canonical multi-project registry and project-identity resolution helpers."""

from dataclasses import dataclass
import re


@dataclass(frozen=True)
class PortfolioProjectSpec:
    project_id: str
    project_name: str
    domain: str
    organization: str
    sample_dir: str
    description: str


ECAP_PROJECT_ID = "prj-ecap-2026-00"
ECAP_PROJECT_NAME = "Enterprise Cloud Analytics Platform (ECAP)"
ECAP_BASELINE_FILENAMES = (
    "project_charter.pdf",
    "progress_report.docx",
    "task_list.csv",
    "project_proposal.txt",
    "meeting_notes.txt",
)

PORTFOLIO_PROJECTS: tuple[PortfolioProjectSpec, ...] = (
    PortfolioProjectSpec(
        project_id=ECAP_PROJECT_ID,
        project_name=ECAP_PROJECT_NAME,
        domain="Cloud Analytics",
        organization="Enterprise Architecture Review Board",
        sample_dir="",
        description="Real-time telemetry ingestion, RBAC security gateway, executive dashboards, and Snowflake sync.",
    ),
    PortfolioProjectSpec(
        project_id="prj-bf-2026-01",
        project_name="Enterprise Digital Banking Modernization Platform",
        domain="Banking & FinTech",
        organization="Narmada FinServe Bank Ltd.",
        sample_dir="2026-12_Industry_Grade_Refresh/01_Banking_Finance",
        description="Real-time Kafka/PostgreSQL ledger modernization, DB2 shadow migration, and ISO-20022 APIs.",
    ),
    PortfolioProjectSpec(
        project_id="prj-hc-2026-02",
        project_name="Hospital Management and Patient Data Integration Platform",
        domain="Healthcare",
        organization="ArogyaSetu Care Foundation",
        sample_dir="2026-12_Industry_Grade_Refresh/02_Healthcare_Management",
        description="Synthetic FHIR R4 clinical hub, EMPI matching, outpatient scheduling, and HL7 lab feeds.",
    ),
    PortfolioProjectSpec(
        project_id="prj-sc-2026-04",
        project_name="Intelligent Supply Chain Visibility and Logistics Optimization Platform",
        domain="Supply Chain & Logistics",
        organization="BharatGati Freight & Cold-Chain Ltd.",
        sample_dir="2026-12_Industry_Grade_Refresh/04_Supply_Chain_Logistics",
        description="Multi-DC dock scheduling, fleet ELD GPS & cold-chain telemetry, EDI 856/214, and safety-stock ML.",
    ),
    PortfolioProjectSpec(
        project_id="prj-mf-2026-06",
        project_name="Smart Manufacturing and Industrial IoT Monitoring Platform",
        domain="Smart Manufacturing",
        organization="Kaveri AutoForge Components Ltd.",
        sample_dir="2026-12_Industry_Grade_Refresh/06_Manufacturing_Industry",
        description="Purdue DMZ SparkplugB MQTT gateways, shift OEE engine, predictive maintenance, and SPC quality.",
    ),
    PortfolioProjectSpec(
        project_id="prj-ec-2026-03",
        project_name="Omnichannel Retail Intelligence and Order Management Platform",
        domain="Retail & E-Commerce",
        organization="VastraBazaar Retail Pvt. Ltd.",
        sample_dir="2026-12_Industry_Grade_Refresh/03_Ecommerce_Retail",
        description="Headless catalogue search, Redis stock reservation, dual-PSP failover, and 85-store BOPIS fulfillment.",
    ),
)

EXTRA_KNOWN_PROJECTS: tuple[PortfolioProjectSpec, ...] = (
    PortfolioProjectSpec(
        project_id="prj-tn-2026-05",
        project_name="5G Network Operations and Service Assurance Platform",
        domain="Telecom & Network",
        organization="StratosWave Telecom Networks",
        sample_dir="2026-12_Industry_Grade_Refresh/05_Telecom_Network",
        description="Multi-vendor 5G gNMI/VES collectors, Neo4j root-cause compression, and slice SLAs.",
    ),
    PortfolioProjectSpec(
        project_id="prj-hr-2026-07",
        project_name="Enterprise Workforce and Human Capital Management Platform",
        domain="HR & Enterprise Operations",
        organization="Samriddhi TechServices India Ltd.",
        sample_dir="2026-12_Industry_Grade_Refresh/07_HR_Enterprise_Operations",
        description="Synthetic ATS hiring, SCIM 2.0 offboarding, attendance/overtime, and parallel payroll reconciliation.",
    ),
    PortfolioProjectSpec(
        project_id="prj-cs-2026-08",
        project_name="Enterprise Cloud Security and Zero Trust Modernization Platform",
        domain="Cybersecurity & Cloud",
        organization="SurakshaCloud Financial Holdings Ltd.",
        sample_dir="2026-12_Industry_Grade_Refresh/08_Cybersecurity_Cloud",
        description="Zero Trust ZTNA & FIDO2 IAM, Kubernetes SPIFFE mTLS segmentation, and signed SBOM/OPA gates.",
    ),
)

ALL_REGISTERED_SPECS: dict[str, PortfolioProjectSpec] = {
    spec.project_id: spec for spec in (*PORTFOLIO_PROJECTS, *EXTRA_KNOWN_PROJECTS)
}


def canonical_project_title_slug(title: str | None) -> str | None:
    if not title or not isinstance(title, str):
        return None
    cleaned = re.sub(r"\s*\([A-Z0-9-]{2,12}\)\s*$", "", title.strip())
    slug = re.sub(r"[^a-z0-9]+", "_", cleaned.lower()).strip("_")
    if len(slug) < 4 or slug in {"unknown", "none", "project", "not_specified"}:
        return None
    return slug


_TITLE_SLUG_TO_SPEC: dict[str, PortfolioProjectSpec] = {}
for _spec in (*PORTFOLIO_PROJECTS, *EXTRA_KNOWN_PROJECTS):
    _slug = canonical_project_title_slug(_spec.project_name)
    if _slug:
        _TITLE_SLUG_TO_SPEC[_slug] = _spec
_TITLE_SLUG_TO_SPEC["enterprise_cloud_analytics_platform"] = ALL_REGISTERED_SPECS[ECAP_PROJECT_ID]
_TITLE_SLUG_TO_SPEC["ecap"] = ALL_REGISTERED_SPECS[ECAP_PROJECT_ID]


def normalize_project_id(raw_project_id: str | None) -> str | None:
    """Normalize a project identifier or known project title to a lowercase canonical ID."""
    if not raw_project_id or not isinstance(raw_project_id, str):
        return None
    slug = canonical_project_title_slug(raw_project_id)
    if slug and slug in _TITLE_SLUG_TO_SPEC:
        return _TITLE_SLUG_TO_SPEC[slug].project_id
    cleaned = re.sub(r"[^a-z0-9_-]+", "", raw_project_id.strip().lower())
    if not cleaned or cleaned in {"unknown", "none", "null", "all", "portfolio", "tbd"}:
        return None
    if cleaned in {"ecap", "enterprise_cloud_analytics_platform", "ecap-2026"}:
        return ECAP_PROJECT_ID
    if cleaned in _TITLE_SLUG_TO_SPEC:
        return _TITLE_SLUG_TO_SPEC[cleaned].project_id
    return cleaned


def get_project_spec(project_id: str | None) -> PortfolioProjectSpec | None:
    norm = normalize_project_id(project_id)
    if not norm:
        return None
    return ALL_REGISTERED_SPECS.get(norm)


def get_project_display_name(
    project_id: str | None = None,
    fallback_title: str | None = None,
) -> str | None:
    spec = get_project_spec(project_id)
    if spec:
        return spec.project_name
    if fallback_title and isinstance(fallback_title, str):
        stripped = fallback_title.strip()
        if stripped and stripped.lower() not in {"unknown", "none", "not specified"}:
            return stripped
    return None


def resolve_project_identity(
    *,
    explicit_project_id: str | None = None,
    explicit_project_name: str | None = None,
    extracted_project_id: str | None = None,
    extracted_title_slug: str | None = None,
) -> tuple[str | None, str | None, str | None]:
    """Resolve canonical (project_id, title_slug, display_name) without fabricating missing metadata."""
    norm_explicit_id = normalize_project_id(explicit_project_id)
    norm_extracted_id = normalize_project_id(extracted_project_id)
    explicit_slug = canonical_project_title_slug(explicit_project_name)
    extracted_slug = canonical_project_title_slug(extracted_title_slug)

    resolved_slug = explicit_slug or extracted_slug

    if norm_explicit_id:
        spec = get_project_spec(norm_explicit_id)
        display_name = (
            (explicit_project_name.strip() if explicit_project_name and explicit_project_name.strip() else None)
            or (spec.project_name if spec else None)
        )
        final_slug = resolved_slug or (canonical_project_title_slug(display_name) if display_name else None)
        return norm_explicit_id, final_slug, display_name

    if explicit_slug and explicit_slug in _TITLE_SLUG_TO_SPEC:
        spec = _TITLE_SLUG_TO_SPEC[explicit_slug]
        return spec.project_id, explicit_slug, spec.project_name

    if explicit_slug:
        derived_id = f"prj-{explicit_slug[:36].replace('_', '-')}"
        display_name = explicit_project_name.strip() if explicit_project_name else None
        return derived_id, explicit_slug, display_name

    if norm_extracted_id:
        spec = get_project_spec(norm_extracted_id)
        display_name = spec.project_name if spec else None
        final_slug = resolved_slug or (canonical_project_title_slug(display_name) if display_name else None)
        return norm_extracted_id, final_slug, display_name

    if extracted_slug and extracted_slug in _TITLE_SLUG_TO_SPEC:
        spec = _TITLE_SLUG_TO_SPEC[extracted_slug]
        return spec.project_id, extracted_slug, spec.project_name

    if extracted_slug:
        return None, extracted_slug, None

    return None, None, None
