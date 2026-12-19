# Industry-Level Enterprise Document Dataset Library

This directory contains synthetic, explicitly fictional enterprise project documentation datasets created for demonstrating the **AI-Driven Enterprise Project Intelligence & Risk Management Platform** across multiple industries, technical domains, and multi-contributor project teams.

All organizations, personal names, patient cohorts, employee figures, operational telemetry, financial budgets, and security metrics in these datasets are **100% synthetic demonstration data**. No real personal, medical, financial, or confidential organizational records are included.

---

## Folder Structure

The original **Enterprise Cloud Analytics Platform (ECAP)** five-document baseline remains preserved untouched at the root of `backend/sample_data/` and mirrored inside `ECAP_Original/`, alongside **eight independent industry projects**:

```text
backend/sample_data/
├── meeting_notes.txt                 # Preserved original ECAP baseline
├── progress_report.docx              # Preserved original ECAP baseline
├── project_charter.pdf               # Preserved original ECAP baseline
├── project_proposal.txt              # Preserved original ECAP baseline
├── task_list.csv                     # Preserved original ECAP baseline
├── ECAP_Original/                    # Byte-for-byte backup copy of the 5 original ECAP files
├── 01_Banking_Finance/               # 18 documents (5 DOCX, 4 PDF, 5 TXT, 4 CSV)
├── 02_Healthcare_Management/         # 18 documents (5 DOCX, 4 PDF, 5 TXT, 4 CSV)
├── 03_Ecommerce_Retail/              # 18 documents (5 DOCX, 4 PDF, 5 TXT, 4 CSV)
├── 04_Supply_Chain_Logistics/        # 18 documents (5 DOCX, 4 PDF, 5 TXT, 4 CSV)
├── 05_Telecom_Network/               # 18 documents (5 DOCX, 4 PDF, 5 TXT, 4 CSV)
├── 06_Manufacturing_Industry/        # 18 documents (5 DOCX, 4 PDF, 5 TXT, 4 CSV)
├── 07_HR_Enterprise_Operations/      # 18 documents (5 DOCX, 4 PDF, 5 TXT, 4 CSV)
├── 08_Cybersecurity_Cloud/           # 18 documents (5 DOCX, 4 PDF, 5 TXT, 4 CSV)
├── README.md
└── DATASET_INVENTORY.md
```

---

## Dataset Summary & File Distribution

- **Total Industry Projects:** `8` (`144` generated documents total; `18` documents per project)
- **Format Distribution per Project:** `5 DOCX` + `4 PDF` + `5 TXT` + `4 CSV` = `18` files
- **Cross-Document Provenance:** Every project uses consistent project titles, fictional contributor names/roles, deliverables (`DEL-1..DEL-5`), milestones (`MS-1..MS-4`), risks (`RSK-001..`), blockers (`BLK-001..`), decisions (`DEC-001..`), action items (`ACT-001..`), and sprint-over-sprint status transitions (`Pending -> In progress -> Completed` alongside genuine delayed milestones and `Unassigned` action gaps).

### Contributor Roles Represented
Across each project, documents originate from collaborating specialists including **Project Manager**, **Business Analyst**, **Technical / Integration / Edge Architect**, **Backend Developer**, **Frontend / UX Developer**, **AI / ML / Data Engineer**, **Database Administrator**, **Cloud / DevOps / SRE Lead**, **Security / Privacy Engineer**, **Compliance Officer**, **QA Lead**, **IT Finance Analyst**, **Operations Manager**, and **Executive Sponsors / Stakeholders**.

---

## Industry Project Overview & Suggested RAG Questions

### 1. `01_Banking_Finance` — Enterprise Digital Banking Modernization Platform
- **Fictional Org:** Meridian Horizon Financial Group
- **Summary:** Replaces legacy overnight DB2 batch settlement with real-time Kafka/PostgreSQL event-driven core ledgers, zero-downtime dual-write database migration (`4.2M` synthetic accounts), ISO-20022 payment APIs, HSM PCI-DSS 4.0 controls, and retail portal UX.
- **Suggested Questions:**
  - *"Why is Staging Database Dual-Write Parity (MS-2) delayed, and what is BLK-002?"*
  - *"Which blockers affect HSM tokenization and PCI-DSS QSA sign-off?"*
  - *"What was decided in DEC-001 regarding DB2 rounding parity?"*

### 2. `02_Healthcare_Management` — Hospital Management and Patient Data Integration Platform
- **Fictional Org:** NorthStar Regional Health Network *(Synthetic Data Only)*
- **Summary:** Unifies outpatient clinics and inpatient encounters on FHIR R4 with an Enterprise Master Patient Index (EMPI), clinic appointment scheduling, HL7 ORU/ORM lab analyzer feeds, PACS imaging SSO, and HIPAA-aligned consent controls.
- **Suggested Questions:**
  - *"Why is the HL7 Laboratory Integration (DEL-3) blocked, and how does it affect clinical safety?"*
  - *"What threshold was established in DEC-001 for EMPI auto-merging?"*
  - *"Which action items remain unassigned for clinic offline caching?"*

### 3. `03_Ecommerce_Retail` — Omnichannel Retail Intelligence and Order Management Platform
- **Fictional Org:** VerveCommerce Retail Holdings
- **Summary:** Connects headless storefront product search (ElasticSearch) with real-time Redis stock reservations, dual-PSP payment failover, 85-store BOPIS fulfilment, and clickstream RFM customer analytics ahead of pre-holiday traffic spikes.
- **Suggested Questions:**
  - *"How does BLK-001 impact real-time store BOPIS inventory synchronization?"*
  - *"What fallback plan is proposed under DEC-003 for pre-holiday cutover?"*
  - *"What did DEC-001 and DEC-002 resolve for clearance promos and safety buffers?"*

### 4. `04_Supply_Chain_Logistics` — Intelligent Supply Chain Visibility and Logistics Optimization Platform
- **Fictional Org:** AtlasFreight Global Logistics Inc.
- **Summary:** Links 12 regional distribution center dock schedules, 650 fleet ELD GPS and cold-chain sensors, Tier-1 supplier EDI 856/214 ASN integrations, LightGBM inventory demand forecasting, and carrier OTIF Control Tower analytics.
- **Suggested Questions:**
  - *"Which EDI compliance gap triggers BLK-001 across Tier-1 suppliers?"*
  - *"What weather routing API risk is tracked under BLK-002 and DEC-003?"*
  - *"What demand forecast accuracy (MAPE) was achieved in Sprint 3?"*

### 5. `05_Telecom_Network` — 5G Network Operations and Service Assurance Platform
- **Fictional Org:** StratosWave Telecom Networks
- **Summary:** Streams 15-second OpenConfig gNMI/VES RAN telemetry and SNMPv3 backhaul metrics into Flink/Neo4j topology fault correlation and ClickHouse KPI stores for B2B 5G network slice SLAs and PRB capacity planning.
- **Suggested Questions:**
  - *"Why does Neo4j alarm compression remain capped at 52% under BLK-001?"*
  - *"What workaround did Raghavendra Rao propose for Vendor-B optical topology?"*
  - *"Which 5G cell sectors show PRB congestion above 85%?"*

### 6. `06_Manufacturing_Industry` — Smart Manufacturing and Industrial IoT Monitoring Platform
- **Fictional Org:** PrecisionWorks Industrial Systems
- **Summary:** Connects 120 CNC machines and stamping presses across 4 plants via Purdue Level 3.5 DMZ SparkplugB MQTT edge gateways for live shift OEE monitoring, spindle vibration predictive maintenance, CMMS alerts, and digital SPC quality tracking.
- **Suggested Questions:**
  - *"Why is predictive maintenance calibration blocked on Plant 3 stamping presses?"*
  - *"What threshold was agreed in DEC-001 for operator micro-stop popups?"*
  - *"Which action items remain pending for CMMS licensing and SPC Bench 4 calipers?"*

### 7. `07_HR_Enterprise_Operations` — Enterprise Workforce and Human Capital Management Platform
- **Fictional Org:** Veridian Global Enterprises *(Synthetic Employee Data Only)*
- **Summary:** Consolidates recruitment ATS workflows, 15-minute SCIM 2.0 offboarding, multi-state overtime & PTO engines, penny-exact parallel payroll verification prior to Jan-1 cutover, and k-anonymity checked workforce analytics.
- **Suggested Questions:**
  - *"What municipal tax variance blocks MS-2 Parallel Payroll #1 sign-off?"*
  - *"How does DEC-001 protect employee cohort privacy in analytics?"*
  - *"Which daylight-saving issue affects Manufacturing attendance overtime?"*

### 8. `08_Cybersecurity_Cloud` — Enterprise Cloud Security and Zero Trust Modernization Platform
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
4. Click **Browse Files**, navigate into one industry folder (for example, `backend/sample_data/01_Banking_Finance/`), select all `18` files (`Ctrl+A`), and click **Open**.
5. Click **Direct Index into RAG** — all selected `.pdf`, `.docx`, `.csv`, and `.txt` files will index sequentially into ChromaDB with duplicate protection and progress feedback.
6. Navigate to **Multi-Agent Analysis -> Run Complete AI Analysis**, then explore **Overview Dashboard**, **Project Health Intelligence**, **Documentation Workspace**, and **Project Q&A Assistant**.
