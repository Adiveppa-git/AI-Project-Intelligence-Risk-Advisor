# Industry-Grade Refresh Dataset Standard (`2026-12_Industry_Grade_Refresh`)

- **Reference Assessment Date:** `2026-12-21`
- **Timeline Horizon:** Historical baselines (`2026-04` to `2026-12`) extending into active Q1–Q2 `2027` execution & cutover milestones (`2027-01` to `2027-05`).
- **Scope:** `8` independent synthetic Indian enterprise projects × `18` documents each = `144` documents.

---

## 1. Standard 18-Document Portfolio & Format Allocation

Every industry folder uses a strict `4 PDF / 5 DOCX / 5 TXT / 4 CSV` distribution across distinct, document-specific templates:

| # | Filename | Document Type | Format | Primary Audience & Purpose |
|---|---|---|---|---|
| 01 | `01_project_charter.pdf` | Project Charter | PDF | Executive authorization, scope, governance, INR baseline, milestones & criteria |
| 02 | `02_business_requirements_document.docx` | Business Requirements Document | DOCX | Business rules, regulatory alignment & objective traceability |
| 03 | `03_technical_architecture_specification.pdf` | Technical Architecture Specification | PDF | System topology, NFR posture, technical dependencies & bottlenecks |
| 04 | `04_software_requirements_specification.docx` | Software Requirements Specification | DOCX | Functional specs (`FR-*`), NFRs, acceptance criteria & dependencies |
| 05 | `05_project_proposal.txt` | Project Proposal | TXT | Pre-charter business case & INR investment envelope (**Historical Snapshot**) |
| 06 | `06_work_breakdown_structure.docx` | Work Breakdown Structure | DOCX | Hierarchical WBS work packages & task decomposition |
| 07 | `07_project_schedule.csv` | Project Schedule | CSV | Activities, dates, variance status & timeline classification (`ISO YYYY-MM-DD`) |
| 08 | `08_monthly_progress_report.pdf` | Monthly Progress Report | PDF | Reporting window ending `2026-12-21`, planned vs actual, EAC & management decisions |
| 09 | `09_meeting_minutes.txt` | Meeting Minutes | TXT | Meeting ID, attendees, blockers, risks raised, decisions & action items |
| 10 | `10_test_and_quality_report.pdf` | Test and Quality Report | PDF | Automated/UAT counts, failed/blocked suites & open quality defects |
| 11 | `11_sprint_review_report.docx` | Sprint Review Report | DOCX | Accepted historical work & sprint carryovers (**Historical Snapshot**) |
| 12 | `12_sprint_planning_notes.txt` | Sprint Planning Notes | TXT | Upcoming `2026-12-22` to `2027-01` remediation sprint backlog |
| 13 | `13_deliverable_and_milestone_register.csv` | Deliverable & Milestone Register | CSV | Structured planned/forecast/actual dates & timeline classifications |
| 14 | `14_issue_and_blocker_register.txt` | Issue and Blocker Register | TXT | Active/overdue blockers, open issues, pending decisions & explicit missing owners |
| 15 | `15_risk_register.csv` | Risk Register | CSV | Six-category risk taxonomy with numeric Probability (1–5) & Impact (1–5) |
| 16 | `16_change_request_register.txt` | Change Request Register | TXT | Scope/budget CRs & cross-document variance notes |
| 17 | `17_action_item_register.csv` | Action Item Register | CSV | 16-column structured task & action matrix linked to `DEL-*` & `RSK-*` |
| 18 | `18_budget_and_resource_report.docx` | Budget and Resource Report | DOCX | INR budget burn, EAC variance, staffing ownership & vendor delays |

---

## 2. Mandatory Metadata Block

Every narrative `.pdf`, `.docx`, and `.txt` file carries a structured **Document Control & Metadata** header identifying:
- `Project ID`, `Project Title`, `Organization (Synthetic)`
- `Document ID`, `Document Type`, `Version`, `Revision History`
- `Creation Date`, `Last Updated Date`, `Reporting Period / Effective Date` (`YYYY-MM-DD`)
- `Snapshot Classification` (explicit `HISTORICAL SNAPSHOT` tag on `05_project_proposal.txt` and `11_sprint_review_report.docx`)
- `Author & Responsible Owner`, `Reviewer & Approver`, `Document Status`
- `Purpose & Scope`, `Supporting Evidence`, `Related Document IDs`

---

## 3. Date, Scoring & Data Integrity Conventions

1. **ISO Dates (`YYYY-MM-DD`):** Completed tasks record explicit `Actual Completion Date` and `100%` progress; overdue targets (`< 2026-12-21`) never classify as `Upcoming` or infer completion.
2. **Risk Categories:** Structured risks in `15_risk_register.csv` strictly use the platform's supported six categories: `Schedule`, `Budget`, `Dependency`, `Resource`, `Bottleneck`, `Delivery`.
3. **Numeric Risk Matrix (`1–5`):** `Risk Score = Probability * Impact` (`Critical >= 20`, `High 12–19`, `Medium 6–11`, `Low <= 5`).
4. **16-Column Action Item CSV:** `Task ID`, `Task Title`, `Description`, `Deliverable ID`, `Owner`, `Priority`, `Status`, `Planned Start`, `Due Date`, `Actual Completion Date`, `Progress Percentage`, `Dependencies`, `Risk ID`, `Acceptance Criteria`, `Evidence`, `Mitigation or Next Action`.
5. **Indian Synthetic Context & Anti-Fabrication:** All names, fictional companies, INR budgets (`Crore`/`Lakhs`), working-day assumptions, and regulatory references (RBI/NPCI, ABDM, DPDP Act 2023, TRAI, CERT-In, GST e-Way Bill, ISO standards) are strictly synthetic without claiming external legal compliance or certification. Missing owners remain explicitly `Unassigned` or `Not specified`.
