# Industry-Level Enterprise Document Dataset Library

This directory contains synthetic, explicitly fictional enterprise project documentation datasets created for demonstrating the **AI-Driven Enterprise Project Intelligence & Risk Management Platform** across multiple industries, technical domains, and multi-contributor project teams.

All organizations, personal names, patient cohorts, employee figures, operational telemetry, financial budgets, and security metrics in these datasets are **100% synthetic demonstration data**. No real personal, medical, financial, or confidential organizational records are included.

---

## Folder Structure

The active **Enterprise Cloud Analytics Platform (ECAP)** five-document baseline remains preserved at the root of `backend/sample_data/` with its baseline snapshot inside `Enterprise_Cloud_Analytics_Platform_ECAP/`, alongside the five active project-named reference folders and the **`2026-12_Industry_Grade_Refresh/`** enterprise portfolio (`8` domains × `18` document-specific files = `144` refreshed files anchored to `2026-12-21` extending into `2027`):

```text
backend/sample_data/
├── meeting_notes.txt                                                          # Active ECAP baseline
├── progress_report.docx                                                       # Active ECAP baseline
├── project_charter.pdf                                                        # Active ECAP baseline
├── project_proposal.txt                                                       # Active ECAP baseline
├── task_list.csv                                                              # Active ECAP baseline
├── Enterprise_Cloud_Analytics_Platform_ECAP/                                  # Preserved original ECAP baseline snapshot (5 files)
├── Enterprise_Digital_Banking_Modernization_Platform/                         # Initial Banking dataset (18 files)
├── Hospital_Management_and_Patient_Data_Integration_Platform/                 # Initial Healthcare dataset (18 files)
├── Omnichannel_Retail_Intelligence_and_Order_Management_Platform/             # Initial E-Commerce dataset (18 files)
├── Intelligent_Supply_Chain_Visibility_and_Logistics_Optimization_Platform/   # Initial Supply Chain dataset (18 files)
├── Smart_Manufacturing_and_Industrial_IoT_Monitoring_Platform/                # Initial Manufacturing dataset (18 files)
├── 2026-12_Industry_Grade_Refresh/                                            # Active refreshed 2026-12-21 -> 2027 portfolio (144 files + 2 specs)
│   ├── 01_Banking_Finance/ .. 08_Cybersecurity_Cloud/                         # 18 specialized doc types each (5 DOCX, 4 PDF, 5 TXT, 4 CSV)
│   ├── DATASET_STANDARD.md                                                    # Metadata, schema, timeline & naming specification
│   └── DATASET_QUALITY_REPORT.md                                              # Automated QA, conflict inventory & baseline preservation checks
├── README.md
└── DATASET_INVENTORY.md
```

---

## Active Six-Project Portfolio vs. Unselected Reference Datasets

The platform indexes **six active projects** (`95` documents, `447` ChromaDB chunks) with strict `project_id` isolation while keeping `2026-12_Industry_Grade_Refresh/` intact on disk:

### A. Active Six-Project Demonstration Portfolio (Indexed)
1. **Enterprise Cloud Analytics Platform (ECAP) (`prj-ecap-2026-00`)** — `backend/sample_data/` root files (`meeting_notes.txt`, `progress_report.docx`, `project_charter.pdf`, `project_proposal.txt`, `task_list.csv`; snapshot preserved in `Enterprise_Cloud_Analytics_Platform_ECAP/`) — **5 documents, 28 chunks**.
2. **Banking & FinTech (`prj-bf-2026-01`)** — `2026-12_Industry_Grade_Refresh/01_Banking_Finance/` (*Enterprise Digital Banking Modernization Platform*, *Narmada FinServe Bank Ltd.*, initial baseline copy at `Enterprise_Digital_Banking_Modernization_Platform/`) — **18 documents, 102 chunks**.
3. **Healthcare (`prj-hc-2026-02`)** — `2026-12_Industry_Grade_Refresh/02_Healthcare_Management/` (*Hospital Management and Patient Data Integration Platform*, *ArogyaSetu Care Foundation*, initial baseline copy at `Hospital_Management_and_Patient_Data_Integration_Platform/`) — **18 documents, 84 chunks**.
4. **Retail & E-Commerce (`prj-ec-2026-03`)** — `2026-12_Industry_Grade_Refresh/03_Ecommerce_Retail/` (*Omnichannel Retail Intelligence and Order Management Platform*, *VastraBazaar Retail Pvt. Ltd.*, initial baseline copy at `Omnichannel_Retail_Intelligence_and_Order_Management_Platform/`) — **18 documents, 77 chunks**.
5. **Supply Chain & Logistics (`prj-sc-2026-04`)** — `2026-12_Industry_Grade_Refresh/04_Supply_Chain_Logistics/` (*Intelligent Supply Chain Visibility and Logistics Optimization Platform*, *BharatGati Freight & Cold-Chain Ltd.*, initial baseline copy at `Intelligent_Supply_Chain_Visibility_and_Logistics_Optimization_Platform/`) — **18 documents, 81 chunks**.
6. **Smart Manufacturing (`prj-mf-2026-06`)** — `2026-12_Industry_Grade_Refresh/06_Manufacturing_Industry/` (*Smart Manufacturing and Industrial IoT Monitoring Platform*, *Kaveri AutoForge Components Ltd.*, initial baseline copy at `Smart_Manufacturing_and_Industrial_IoT_Monitoring_Platform/`) — **18 documents, 75 chunks**.

### B. Unselected Reference Datasets (Preserved Inside `2026-12_Industry_Grade_Refresh/`)
- `2026-12_Industry_Grade_Refresh/05_Telecom_Network/` (`prj-tn-2026-05`, 18 documents)
- `2026-12_Industry_Grade_Refresh/07_HR_Enterprise_Operations/` (`prj-hr-2026-07`, 18 documents)
- `2026-12_Industry_Grade_Refresh/08_Cybersecurity_Cloud/` (`prj-cs-2026-08`, 18 documents)
*(Top-level duplicate initial copies `05_Telecom_Network`, `07_HR_Enterprise_Operations`, and `08_Cybersecurity_Cloud` were backed up and removed from `backend/sample_data/` root.)*

---

## Dataset Summary & File Distribution

- **Top-Level Active Project Folders:** `6` renamed folders (`Enterprise_Cloud_Analytics_Platform_ECAP/` with `5` files + `5` active project folders with `18` files each = `95` files, alongside the `5` active ECAP root files)
- **Versioned Refresh Release (`2026-12_Industry_Grade_Refresh/`):** `8` industry domains × `18` files = `144` files (`5 DOCX` + `4 PDF` + `5 TXT` + `4 CSV` per project) + `DATASET_STANDARD.md` + `DATASET_QUALITY_REPORT.md`
- **Format Distribution per Project:** `5 DOCX` + `4 PDF` + `5 TXT` + `4 CSV` = `18` files
- **Refreshed Enterprise Documentation (`2026-12_Industry_Grade_Refresh/`):** Uses `2026-12-21` reference reporting date extending into Q1–Q2 `2027`, document-specific templates (Charter, Proposal, BRD, SRS, Architecture, WBS, Schedule CSV, Monthly Report, Meeting Minutes, Test & Quality Report, Sprint Review, Sprint Planning, Deliverable/Milestone CSV, Blocker/Issue Register, 6-category Risk Register CSV, Change Requests, 16-column Action Item CSV, and Budget/Resource Report), Indian INR budgets & working-day conventions, mixed Healthy/At-Risk/Critical portfolios, and documented cross-document conflicts. See [DATASET_STANDARD.md](2026-12_Industry_Grade_Refresh/DATASET_STANDARD.md) and [DATASET_QUALITY_REPORT.md](2026-12_Industry_Grade_Refresh/DATASET_QUALITY_REPORT.md).
- **Cross-Document Provenance:** Every project uses consistent project titles, fictional contributor names/roles, deliverables (`DEL-1..DEL-5`), milestones (`MS-1..MS-4`), risks (`RSK-001..`), blockers (`BLK-001..`), decisions (`DEC-001..`), action items (`ACT-001..`), and sprint-over-sprint status transitions (`Pending -> In progress -> Completed` alongside genuine delayed milestones and `Unassigned` action gaps).

### Contributor Roles Represented
Across each project, documents originate from collaborating specialists including **Project Manager**, **Business Analyst**, **Technical / Integration / Edge Architect**, **Backend Developer**, **Frontend / UX Developer**, **AI / ML / Data Engineer**, **Database Administrator**, **Cloud / DevOps / SRE Lead**, **Security / Privacy Engineer**, **Compliance Officer**, **QA Lead**, **IT Finance Analyst**, **Operations Manager**, and **Executive Sponsors / Stakeholders**.

---

## Industry Project Overview & Suggested RAG Questions

### 1. `Enterprise_Digital_Banking_Modernization_Platform` — Enterprise Digital Banking Modernization Platform
- **Fictional Org:** Meridian Horizon Financial Group
- **Summary:** Replaces legacy overnight DB2 batch settlement with real-time Kafka/PostgreSQL event-driven core ledgers, zero-downtime dual-write database migration (`4.2M` synthetic accounts), ISO-20022 payment APIs, HSM PCI-DSS 4.0 controls, and retail portal UX.
- **Suggested Questions:**
  - *"Why is Staging Database Dual-Write Parity (MS-2) delayed, and what is BLK-002?"*
  - *"Which blockers affect HSM tokenization and PCI-DSS QSA sign-off?"*
  - *"What was decided in DEC-001 regarding DB2 rounding parity?"*

### 2. `Hospital_Management_and_Patient_Data_Integration_Platform` — Hospital Management and Patient Data Integration Platform
- **Fictional Org:** NorthStar Regional Health Network *(Synthetic Data Only)*
- **Summary:** Unifies outpatient clinics and inpatient encounters on FHIR R4 with an Enterprise Master Patient Index (EMPI), clinic appointment scheduling, HL7 ORU/ORM lab analyzer feeds, PACS imaging SSO, and HIPAA-aligned consent controls.
- **Suggested Questions:**
  - *"Why is the HL7 Laboratory Integration (DEL-3) blocked, and how does it affect clinical safety?"*
  - *"What threshold was established in DEC-001 for EMPI auto-merging?"*
  - *"Which action items remain unassigned for clinic offline caching?"*

### 3. `Omnichannel_Retail_Intelligence_and_Order_Management_Platform` — Omnichannel Retail Intelligence and Order Management Platform
- **Fictional Org:** VerveCommerce Retail Holdings
- **Summary:** Connects headless storefront product search (ElasticSearch) with real-time Redis stock reservations, dual-PSP payment failover, 85-store BOPIS fulfilment, and clickstream RFM customer analytics ahead of pre-holiday traffic spikes.
- **Suggested Questions:**
  - *"How does BLK-001 impact real-time store BOPIS inventory synchronization?"*
  - *"What fallback plan is proposed under DEC-003 for pre-holiday cutover?"*
  - *"What did DEC-001 and DEC-002 resolve for clearance promos and safety buffers?"*

### 4. `Intelligent_Supply_Chain_Visibility_and_Logistics_Optimization_Platform` — Intelligent Supply Chain Visibility and Logistics Optimization Platform
- **Fictional Org:** AtlasFreight Global Logistics Inc.
- **Summary:** Links 12 regional distribution center dock schedules, 650 fleet ELD GPS and cold-chain sensors, Tier-1 supplier EDI 856/214 ASN integrations, LightGBM inventory demand forecasting, and carrier OTIF Control Tower analytics.
- **Suggested Questions:**
  - *"Which EDI compliance gap triggers BLK-001 across Tier-1 suppliers?"*
  - *"What weather routing API risk is tracked under BLK-002 and DEC-003?"*
  - *"What demand forecast accuracy (MAPE) was achieved in Sprint 3?"*

### 5. `05_Telecom_Network` *(inside `2026-12_Industry_Grade_Refresh/`)* — 5G Network Operations and Service Assurance Platform
- **Fictional Org:** StratosWave Telecom Networks
- **Summary:** Streams 15-second OpenConfig gNMI/VES RAN telemetry and SNMPv3 backhaul metrics into Flink/Neo4j topology fault correlation and ClickHouse KPI stores for B2B 5G network slice SLAs and PRB capacity planning.
- **Suggested Questions:**
  - *"Why does Neo4j alarm compression remain capped at 52% under BLK-001?"*
  - *"What workaround did Raghavendra Rao propose for Vendor-B optical topology?"*
  - *"Which 5G cell sectors show PRB congestion above 85%?"*

### 6. `Smart_Manufacturing_and_Industrial_IoT_Monitoring_Platform` — Smart Manufacturing and Industrial IoT Monitoring Platform
- **Fictional Org:** PrecisionWorks Industrial Systems
- **Summary:** Connects 120 CNC machines and stamping presses across 4 plants via Purdue Level 3.5 DMZ SparkplugB MQTT edge gateways for live shift OEE monitoring, spindle vibration predictive maintenance, CMMS alerts, and digital SPC quality tracking.
- **Suggested Questions:**
  - *"Why is predictive maintenance calibration blocked on Plant 3 stamping presses?"*
  - *"What threshold was agreed in DEC-001 for operator micro-stop popups?"*
  - *"Which action items remain pending for CMMS licensing and SPC Bench 4 calipers?"*

### 7. `07_HR_Enterprise_Operations` *(inside `2026-12_Industry_Grade_Refresh/`)* — Enterprise Workforce and Human Capital Management Platform
- **Fictional Org:** Veridian Global Enterprises *(Synthetic Employee Data Only)*
- **Summary:** Consolidates recruitment ATS workflows, 15-minute SCIM 2.0 offboarding, multi-state overtime & PTO engines, penny-exact parallel payroll verification prior to Jan-1 cutover, and k-anonymity checked workforce analytics.
- **Suggested Questions:**
  - *"What municipal tax variance blocks MS-2 Parallel Payroll #1 sign-off?"*
  - *"How does DEC-001 protect employee cohort privacy in analytics?"*
  - *"Which daylight-saving issue affects Manufacturing attendance overtime?"*

### 8. `08_Cybersecurity_Cloud` *(inside `2026-12_Industry_Grade_Refresh/`)* — Enterprise Cloud Security and Zero Trust Modernization Platform
- **Fictional Org:** AegisCore Financial & Cloud Holdings *(Defensive Security Only)*
- **Summary:** Migrates perimeter VPN access to FIDO2 ZTNA, enforces SPIFFE mTLS east-west Kubernetes micro-segmentation, gates CI/CD with signed SBOM / Critical CVE checks, and automates defensive SIEM/SOAR containment playbooks for SOC-2 readiness.
- **Suggested Questions:**
  - *"Which legacy workloads trigger BLK-001 under strict Kubernetes mTLS enforcement?"*
  - *"What dual-confirmation safeguard was mandated in DEC-001 for Tier-0 SOAR containment?"*
  - *"How does ACT-004 resolve EDR posture timeout lockouts during 09:00 login peaks?"*

---

## How to Upload an Industry Project into the Application

To keep project intelligence, health scores, and conversational Q&A focused and clean, **upload one industry folder at a time**:

1. Start the FastAPI backend (`http://127.0.0.1:8000`) and Vite frontend (`http://127.0.0.1:5173`).
2. Open **Document Ingestion** in the sidebar.
3. *(Optional, to switch from an earlier corpus cleanly)* Click **Delete All** to clear previously indexed documents before uploading a different industry folder.
4. Click **Browse Files**, navigate into one project folder (for example, `backend/sample_data/Enterprise_Digital_Banking_Modernization_Platform/` or `backend/sample_data/2026-12_Industry_Grade_Refresh/01_Banking_Finance/`), select all `18` files (`Ctrl+A`), and click **Open**.
5. Click **Direct Index into RAG** — all selected `.pdf`, `.docx`, `.csv`, and `.txt` files will index sequentially into ChromaDB with duplicate protection and progress feedback.
6. Navigate to **Multi-Agent Analysis -> Run Complete AI Analysis**, then explore **Overview Dashboard**, **Project Health Intelligence**, **Documentation Workspace**, and **Project Q&A Assistant**.
