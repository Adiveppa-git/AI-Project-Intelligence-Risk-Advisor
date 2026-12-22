# Dataset Quality & Validation Report (`2026-12_Industry_Grade_Refresh`)

- **Audit Reference Date:** `2026-12-21`
- **Validator Script:** Automated validation using the application's actual `DocumentIngestionService`, `python-docx`, `pymupdf`, Python `csv.DictReader`, `ScopeAgent`, `RiskAgent`, `BlockerAgent`, and SHA-256 preservation verification.

---

## 1. Total Projects, Documents & Format Distribution

| Dataset Scope | Projects | DOCX | PDF | TXT | CSV | Total Files |
|---|---|---|---|---|---|---|
| `2026-12_Industry_Grade_Refresh/` | 8 | 40 | 32 | 40 | 32 | **144** |
| Preserved Original ECAP Root | 1 | 1 | 1 | 2 | 1 | **5** (Unchanged) |
| Preserved `ECAP_Original/` Backup | 1 | 1 | 1 | 2 | 1 | **5** (Unchanged) |
| Preserved Initial Industry Baseline (`01_*..08_*`) | 8 | 40 | 32 | 40 | 32 | **144** (Unchanged) |

Every refreshed industry project (`01_Banking_Finance` through `08_Cybersecurity_Cloud`) contains exactly **`5 DOCX + 4 PDF + 5 TXT + 4 CSV = 18` files**.

---

## 2. Industry & Health Profile Coverage

| # | Folder | Project ID & Title | Organization (Synthetic) | INR Budget Baseline / EAC | Health Scenario |
|---|---|---|---|---|---|
| 1 | `01_Banking_Finance` | `PRJ-BF-2026-01` — Enterprise Digital Banking Modernization Platform | Narmada FinServe Bank Ltd. | INR 18.50 Cr / 21.90 Cr | **Critical** |
| 2 | `02_Healthcare_Management` | `PRJ-HC-2026-02` — Hospital Management and Patient Data Integration Platform | ArogyaSetu Care Foundation | INR 12.40 Cr / 12.95 Cr | **Needs Attention** |
| 3 | `03_Ecommerce_Retail` | `PRJ-EC-2026-03` — Omnichannel Retail Intelligence and Order Management Platform | VastraBazaar Retail Pvt. Ltd. | INR 9.60 Cr / 9.35 Cr | **Healthy** |
| 4 | `04_Supply_Chain_Logistics` | `PRJ-SC-2026-04` — Intelligent Supply Chain Visibility and Logistics Optimization Platform | BharatGati Freight & Cold-Chain Ltd. | INR 14.20 Cr / 15.85 Cr | **At Risk** |
| 5 | `05_Telecom_Network` | `PRJ-TN-2026-05` — 5G Network Operations and Service Assurance Platform | TarangSanchar Telecom Ltd. | INR 24.00 Cr / 27.60 Cr | **Critical** |
| 6 | `06_Manufacturing_Industry` | `PRJ-MF-2026-06` — Smart Manufacturing and Industrial IoT Monitoring Platform | Kaveri AutoForge Components Ltd. | INR 8.80 Cr / 8.92 Cr | **Healthy** |
| 7 | `07_HR_Enterprise_Operations` | `PRJ-HR-2026-07` — Enterprise Workforce and Human Capital Management Platform | Samriddhi TechServices India Ltd. | INR 10.50 Cr / 11.45 Cr | **At Risk** |
| 8 | `08_Cybersecurity_Cloud` | `PRJ-CS-2026-08` — Enterprise Cloud Security and Zero Trust Modernization Platform | SurakshaCloud Financial Holdings Ltd. | INR 15.60 Cr / 16.40 Cr | **Needs Attention** |

---

## 3. Issue Category & Scenario Coverage Matrix

- **Application Risk Categories Used (100% conformant in `15_risk_register.csv`):** `Schedule`, `Budget`, `Dependency`, `Resource`, `Bottleneck`, `Delivery`.
- **Enterprise Failure & Problem Scenarios Covered Across Portfolio:**
  - Schedule delays & missed milestones (`MS-02`/`MS-03` across Projects 1, 2, 4, 5, 7, 8)
  - Budget overruns & EAC forecast variance (`PRJ-BF-2026-01` +18.4%, `PRJ-TN-2026-05` +15.0%, `PRJ-SC-2026-04` +11.6%, vs under-budget `PRJ-EC-2026-03` -2.6%)
  - Scope creep & change requests (`CR-01..CR-03` registers)
  - Resource shortages & ownership gaps (`Unassigned` tasks/issues/decisions across Projects 1, 2, 4, 5, 7, 8)
  - Technical bottlenecks (`EBCDIC COMP-3`, ClickHouse OOM, LTE dead-zone drops, BLE RF noise, AD sync timeouts)
  - Dependency & external integration failures (HSM patch, Pathology Vendor B OBX encoding, Tier-1 EDI 856, Vendor-B optical YANG)
  - Security/privacy & operational continuity (SPIFFE mTLS, Dec-08 ZTNA canary rollback, break-glass consent, `k >= 10` anonymity, DR untested drills)
  - Procurement/vendor delays (Plant 4 OEM OPC-UA license, BLE sensor customs hold) & stakeholder approvals (`DEC-002`/`DEC-003`/`DEC-004`)

---

## 4. Document Completeness, Date & Cross-Document Validation Results

- **Parsing (`DocumentIngestionService`):** **`144 / 144` documents parsed cleanly (`0` failures, `0` empty files, `144` unique SHA-256 checksums).**
- **Metadata Presence:** Verified `Project ID:`, `Document ID:`, `Version:`, `Creation Date:`, `Author & Responsible Owner:`, `Document Status:`, and `Related Document IDs:` present in **`100%` (`112 / 112`)** of `.pdf`, `.docx`, and `.txt` artifacts.
- **Historical Snapshot Labelling:** Verified **`16 / 16`** historical snapshot artifacts (`05_project_proposal.txt` and `11_sprint_review_report.docx` across all 8 domains) contain explicit `HISTORICAL SNAPSHOT` headers.
- **ISO Date & Chronological Consistency:** Verified `YYYY-MM-DD` formatting across all `07_project_schedule.csv`, `13_deliverable_and_milestone_register.csv`, `15_risk_register.csv`, and `17_action_item_register.csv` files; `0` completed items marked pending; `0` elapsed (`< 2026-12-21`) uncompleted items classified as `Upcoming`.
- **Risk Scoring Math (`15_risk_register.csv`):** Verified `1 <= Probability <= 5`, `1 <= Impact <= 5`, and `Risk Score == Probability * Impact` across all rows.
- **Cross-Document Referential Integrity:** Verified every `Deliverable ID`, `Risk ID`, `Milestone ID`, and task dependency in `07_project_schedule.csv` and `17_action_item_register.csv` resolves to valid IDs in `13_deliverable_and_milestone_register.csv` and `15_risk_register.csv`.
- **Privacy & Baseline Preservation:** `0` email/PII patterns, `0` foreign legacy demo names (`Alice Chen`, `Bob Martinez`, etc.), and **`10 / 10` original ECAP & `ECAP_Original` files verified unchanged byte-for-byte via SHA-256**.

---

## 5. Intentional Cross-Document Conflict Inventory (`9` Documented Conflicts)

| Project | Conflict Topic | Source A (Earlier / Baseline) | Source B (`2026-12-21` Current) | Purpose for AI Testing |
|---|---|---|---|---|
| `01_Banking_Finance` | `DEL-02` / `MS-02` status & date | Charter `v2.0` (`2026-05-08`): planned `2026-11-30` | Monthly Report (`2026-12-21`): `Overdue / Blocked`, forecast `2027-01-25` | Overdue detection & status-conflict disclosure |
| `01_Banking_Finance` | Cost variance figure (`+1.65 Cr` vs `+3.40 Cr`) | `CR-02` (`2026-12-14`): `+INR 1.65 Cr` item cost | Budget Report (`2026-12-21`): `+INR 3.40 Cr` full EAC overrun | Finance vs CR reconciliation |
| `02_Healthcare_Management` | `DEL-03` HL7 live date (`2026-12-18` vs `2027-01-20`) | Charter (`2026-06-20`): `2026-12-18` | Monthly Report (`2026-12-21`): delayed to `2027-01-20` (`BLK-001`) | External vendor dependency slippage |
| `03_Ecommerce_Retail` | Republic Day UI code freeze (`2027-01-10` vs `2027-01-14`) | Sprint 5 Review (`2026-12-11`): freeze `2027-01-10` | Meeting Minutes (`2026-12-19`): keep banners open to `2027-01-14` | Benign healthy governance decision (`DEC-003`) |
| `04_Supply_Chain_Logistics` | Field telemetry reliability | Sprint 4 Review (`2026-12-08`): `92%` bench ping pass | Monthly Report (`2026-12-21`): NH-44 LTE drops stall `MS-02` | Lab pass vs field failure contradiction |
| `05_Telecom_Network` | Neo4j alarm compression vs interim bridge | Charter (`2026-04-22`): `82%` compression by `2026-12-10` | Monthly Report (`2026-12-21`): `52%` actual; bridge retest `2027-01-30` | Charter baseline vs actual SLA gap |
| `06_Manufacturing_Industry` | Plant 4 protocol (`OPC-UA` vs `Modbus/TCP`) | Architecture Spec (`2026-08-05`): strict OPC-UA | Meeting Minutes (`2026-12-17`): temporary Modbus/TCP adapter | Architecture standard vs tactical workaround |
| `07_HR_Enterprise_Operations` | Parallel Payroll #1 result (`95.6%` vs rejected) | Sprint Review (`2026-12-09`): `95.6%` dry-run match | Monthly Report (`2026-12-21`): Finance rejected `MS-02` on `412` rupee deltas | Metric framing vs strict Finance gate |
| `08_Cybersecurity_Cloud` | Kubernetes mTLS rollout (`12/14` shadow vs `MS-02` slip) | Sprint Review (`2026-12-10`): `12/14` shadow readiness | Monthly Report (`2026-12-21`): strict enforcement failed on 2 legacy pods | Partial shadow pass vs production gate |

---

## 6. Agent Dry-Run Summary (`ScopeAgent`, `RiskAgent`, `BlockerAgent`)

Executed in-memory across all 8 refreshed domains (read-only dry run; ChromaDB untouched):

| Domain Folder | Deliverables Extracted | Milestones Extracted | Risks Extracted | Blockers Extracted | Actions Extracted |
|---|---|---|---|---|---|
| `01_Banking_Finance` | 42 | 43 | 42 | 7 | 76 |
| `02_Healthcare_Management` | 36 | 38 | 32 | 4 | 75 |
| `03_Ecommerce_Retail` | 36 | 39 | 17 | 2 | 66 |
| `04_Supply_Chain_Logistics` | 35 | 34 | 33 | 4 | 72 |
| `05_Telecom_Network` | 34 | 34 | 37 | 5 | 72 |
| `06_Manufacturing_Industry` | 32 | 34 | 26 | 2 | 67 |
| `07_HR_Enterprise_Operations` | 35 | 34 | 26 | 4 | 69 |
| `08_Cybersecurity_Cloud` | 35 | 34 | 23 | 5 | 70 |

*(Note: Combined multi-document dry runs pass raw concatenated text across all 18 files per project, so item counts before orchestrator RAG deduplication include cross-document references; running through `AgentOrchestratorService` deduplicates cross-document findings cleanly.)*

---

## 7. Known Limitations

1. All organizations, projects, schedules, INR budgets, regulatory touchpoints, test counts, and personnel are **100% synthetic demonstration data**.
2. Narrative prose references to RBI/NPCI, ABDM, DPDP Act 2023, TRAI, CERT-In, GST e-Way Bill, or ISO frameworks indicate engineering alignment objectives only and must never be interpreted as formal compliance or legal certification.
3. Because Base14 Helvetica in PyMuPDF uses WinAnsiEncoding without embedded Unicode ₹ glyph support, PDF currency values use unambiguous `"INR "` notation while DOCX/TXT/CSV files display `"INR"` / `"₹"`.
