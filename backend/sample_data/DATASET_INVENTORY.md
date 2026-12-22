# Enterprise Sample Dataset Library — Inventory & Validation Report

- **Root Directory:** `backend/sample_data/`
- **Top-Level Active Project Folders:** `6` (`Enterprise_Cloud_Analytics_Platform_ECAP` + `5` active project folders, alongside the `5` active ECAP root files)
- **Versioned Refresh Release:** `2026-12_Industry_Grade_Refresh/` (`8` domain folders × `18` files = `144` documents + `DATASET_STANDARD.md` + `DATASET_QUALITY_REPORT.md`, preserved completely intact)
- **Validation Tooling:** Validated programmatically via `DocumentIngestionService`, `python-docx`, `pymupdf`, strict CSV parsing (`csv.reader(..., strict=True)`), UTF-8 decoding, SHA-256 uniqueness checks (`0` empty files, `0` cross-file content duplicates), and read-only `ScopeAgent`/`RiskAgent`/`BlockerAgent` dry runs.

---

## Master Inventory Table

| # | Folder | Project Name | DOCX | PDF | TXT | CSV | Total | Fictional Context & Description |
|---|---|---|---|---|---|---|---|---|
| 0 | `Enterprise_Cloud_Analytics_Platform_ECAP` *(+ root)* | Enterprise Cloud Analytics Platform (ECAP) | 1 | 1 | 2 | 1 | 5 | Preserved original ECAP telemetry/analytics baseline (`meeting_notes.txt`, `progress_report.docx`, `project_charter.pdf`, `project_proposal.txt`, `task_list.csv`). |
| 1 | `Enterprise_Digital_Banking_Modernization_Platform` | Enterprise Digital Banking Modernization Platform | 5 | 4 | 5 | 4 | 18 | Real-time Kafka/PostgreSQL ledger modernization, DB2 shadow migration, ISO-20022 APIs, HSM/PCI-DSS 4.0 governance, sprints, and payment benchmarks (*Meridian Horizon Financial Group*). |
| 2 | `Hospital_Management_and_Patient_Data_Integration_Platform` | Hospital Management and Patient Data Integration Platform | 5 | 4 | 5 | 4 | 18 | Strictly synthetic FHIR R4 clinical hub, EMPI matching, outpatient scheduling, HL7 ORU/ORM lab feeds, PACS SSO, and privacy controls (*NorthStar Regional Health Network*). |
| 3 | `Omnichannel_Retail_Intelligence_and_Order_Management_Platform` | Omnichannel Retail Intelligence and Order Management Platform | 5 | 4 | 5 | 4 | 18 | Headless ElasticSearch catalogue, Redis stock reservation, dual-PSP failover, 85-store BOPIS fulfilment, RFM analytics, and synthetic sales KPIs (*VerveCommerce Retail Holdings*). |
| 4 | `Intelligent_Supply_Chain_Visibility_and_Logistics_Optimization_Platform` | Intelligent Supply Chain Visibility and Logistics Optimization Platform | 5 | 4 | 5 | 4 | 18 | 12-DC dock scheduling, fleet ELD GPS & cold-chain telemetry, Tier-1 EDI 856/214 gateway, LightGBM safety-stock forecasting, and freight OTIF metrics (*AtlasFreight Global Logistics Inc.*). |
| 5 | `2026-12_Industry_Grade_Refresh/05_Telecom_Network` *(unselected reference)* | 5G Network Operations and Service Assurance Platform | 5 | 4 | 5 | 4 | 18 | Multi-vendor 5G gNMI/VES streaming collectors, Neo4j topology root-cause compression, ClickHouse KPIs, slice SLAs, and PRB congestion datasets (*StratosWave Telecom Networks*). Root copy backed up and removed. |
| 6 | `Smart_Manufacturing_and_Industrial_IoT_Monitoring_Platform` | Smart Manufacturing and Industrial IoT Monitoring Platform | 5 | 4 | 5 | 4 | 18 | Purdue DMZ SparkplugB MQTT gateways, shift OEE engine, spindle vibration predictive ML, CMMS work orders, and SPC quality monitoring (*PrecisionWorks Industrial Systems*). |
| 7 | `2026-12_Industry_Grade_Refresh/07_HR_Enterprise_Operations` *(unselected reference)* | Enterprise Workforce and Human Capital Management Platform | 5 | 4 | 5 | 4 | 18 | Strictly synthetic ATS hiring, SCIM 2.0 15-minute offboarding, multi-state attendance/overtime, parallel payroll reconciliation, and k-anonymity analytics (*Veridian Global Enterprises*). Root copy backed up and removed. |
| 8 | `2026-12_Industry_Grade_Refresh/08_Cybersecurity_Cloud` *(unselected reference)* | Enterprise Cloud Security and Zero Trust Modernization Platform | 5 | 4 | 5 | 4 | 18 | Defensive Zero Trust ZTNA & FIDO2 IAM, Kubernetes SPIFFE mTLS segmentation, signed SBOM/OPA gates, SIEM/SOAR drills, and SOC-2 compliance tracking (*AegisCore Financial & Cloud Holdings*). Root copy backed up and removed. |

**Grand Total Top-Level Named Folders + Active Root Files:** `90` initial-release files across `5` renamed industry folders (`18` × `5`), `5` snapshot files in `Enterprise_Cloud_Analytics_Platform_ECAP/`, and `5` active ECAP baseline files at root (`144` refreshed files remain intact in `2026-12_Industry_Grade_Refresh/`).

---

## Standard 18-Document Structure per Industry Project

Every industry folder (`01_*` through `08_*`) contains the following cross-referenced artifacts:

1. `01_project_charter.pdf` — Executive charter, problem statement, objectives, scope boundaries, milestones, budget, and team responsibilities.
2. `02_business_requirements_document.docx` — Functional & non-functional requirements matrices, acceptance rules, and stakeholder constraints.
3. `03_technical_architecture_and_api_spec.pdf` — Target architecture components, API integration table, and technical dependencies.
4. `04_<domain_specific_plan>.docx` — Detailed migration, cutover, or operational rollout plan with phased gates and handovers.
5. `05_stakeholder_priorities_and_decisions_log.txt` — Competing stakeholder views, resolved architecture/scope decisions, pending decisions, and feedback.
6. `06_sprint_01_progress_report.docx` — Early sprint baseline mobilization, completed foundation items, and emerging risks.
7. `07_sprint_02_progress_report.docx` — Mid-program decision follow-through, shifting statuses, and active blockers.
8. `08_sprint_03_pre_release_status_report.pdf` — Pre-release status, overdue milestone variance analysis, and readiness posture.
9. `09_blocker_and_dependency_escalation_report.txt` — Active blockers, unresolved issues, delayed activities, dependencies, and unassigned/pending actions.
10. `10_testing_and_deployment_plan.pdf` — Verification suites, staging pass/fail counts, cutover steps, and go/no-go criteria.
11. `11_meeting_minutes_architecture_review.txt` — Technical & security board discussions, trade-offs, decisions, and assigned follow-ups.
12. `12_compliance_security_governance_review.docx` — Domain regulatory/security controls, risks, and go-live remediation conditions.
13. `13_meeting_minutes_sprint_sync_and_handovers.txt` — Cross-team sprint sync, escalation checkpoints, and operational handovers.
14. `14_executive_domain_handoff_notes.txt` — Financial variance forecast, support readiness, and executive recommendations.
15. `15_risk_register.csv` — Categorized risk register with likelihood/impact metrics, owners, status, linked blockers, and mitigations.
16. `16_action_items_and_task_tracker.csv` — Task list spanning `Completed`, `In progress`, `Blocked`, `Pending`, and `Unassigned` items.
17. `17_budget_and_cost_tracking.csv` — Cost-center approved allocation, actual spend, projected completion, and variance reasons.
18. `18_<domain_operational_dataset>.csv` — Industry-specific synthetic telemetry/operational KPI benchmark table.

---

## Automated Quality Validation Results (`PASS`)

- **Top-Level Renamed Folder Check:** All `5` active industry top-level folders verified with exact `5 DOCX / 4 PDF / 5 TXT / 4 CSV` breakdown (`90` files) and `Enterprise_Cloud_Analytics_Platform_ECAP/` (`5` files).
- **Original ECAP Preservation:** All `5` active ECAP files at `backend/sample_data/` root verified preserved (`meeting_notes.txt`, `progress_report.docx`, `project_charter.pdf`, `project_proposal.txt`, `task_list.csv`), with baseline snapshot in `backend/sample_data/Enterprise_Cloud_Analytics_Platform_ECAP/`.
- **Extractor Compatibility (`DocumentIngestionService`):** `144/144` files parsed with `0` exceptions, `0` empty texts, and `144` unique SHA-256 hashes.
- **Format-Specific Integrity:** Every `.docx` verified with `python-docx`, every `.pdf` verified multi-character extractable with `pymupdf`, every `.csv` verified with strict uniform column widths via `csv.reader(..., strict=True)`, and every `.txt` verified valid UTF-8.
- **Agent Extraction Dry Run:** `ScopeAgent`, `RiskAgent`, and `BlockerAgent` executed in-memory across every project folder, extracting accurate project titles, deliverables, milestones, risks, blockers, and action items without mutating ChromaDB or application code.

---

## Versioned Upgrade Release: `2026-12_Industry_Grade_Refresh/`

Created alongside the preserved baseline folders above (`0` existing files modified or removed):

- **Location:** `backend/sample_data/2026-12_Industry_Grade_Refresh/`
- **Total Refreshed Projects & Files:** `8` industry projects × `18` files = **`144` documents** (`40 DOCX`, `32 PDF`, `40 TXT`, `32 CSV`).
- **Reference Timeline:** `2026-12-21` assessment baseline extending through Q1–Q2 `2027` (`2027-02` to `2027-05`), distinguishing completed historical work, active work, overdue work, blocked tasks, and upcoming 2027 milestones.
- **Documentation & QA Artifacts:**
  - [2026-12_Industry_Grade_Refresh/DATASET_STANDARD.md](2026-12_Industry_Grade_Refresh/DATASET_STANDARD.md)
  - [2026-12_Industry_Grade_Refresh/DATASET_QUALITY_REPORT.md](2026-12_Industry_Grade_Refresh/DATASET_QUALITY_REPORT.md)
- **18 Specialized Document Types per Project:** Project Charter (`01`), BRD (`02`), Technical Architecture (`03`), SRS (`04`), Project Proposal (`05`, historical snapshot), WBS (`06`), Project Schedule CSV (`07`), Monthly Progress Report (`08`), Meeting Minutes (`09`), Test & Quality Report (`10`), Sprint Review (`11`, historical snapshot), Sprint Planning (`12`), Deliverable & Milestone Register CSV (`13`), Issue & Blocker Register (`14`), 6-Category Risk Register CSV (`15`), Change Request Register (`16`), 16-Column Action Item Register CSV (`17`), and INR Budget & Resource Report (`18`).
