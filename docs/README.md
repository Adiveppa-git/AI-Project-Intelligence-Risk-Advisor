# Documentation Index — AI-Driven Enterprise Project Intelligence & Risk Management Platform

This directory contains the complete technical, architectural, validation, and user documentation for the six-project enterprise intelligence platform.

---

## Core Architecture & Engineering Reference

- [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md) — End-to-end 4-layer architecture, RAG chunking/embedding pipeline, and multi-agent orchestration design.
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md) — FastAPI REST endpoints for ingestion, RAG search, multi-agent analysis, documentation generation, portfolio metrics, and conversational Q&A.
- [DATA_MODEL_DESIGN.md](DATA_MODEL_DESIGN.md) — Pydantic schemas for ingested documents, RAG results, Scope/Risk/Blocker outputs, explainable health scoring, and documentation bundles.
- [TECHNICAL_DOCUMENTATION.md](TECHNICAL_DOCUMENTATION.md) — Implementation details across backend services, deduplication, evidence provenance, and frontend state management.
- [diagrams/](diagrams/) — Mermaid architecture diagrams (`system_architecture.mmd`, `rag_pipeline.mmd`, `multi_agent_workflow.mmd`).

## User, Demo & Quality Reports

- [../README.md](../README.md) — Repository overview, setup instructions, environment configuration, and module guide.
- [../DEMO_GUIDE.md](../DEMO_GUIDE.md) — Step-by-step live demonstration script.
- [USER_GUIDE.md](USER_GUIDE.md) — End-user guide for Document Ingestion, Agents, Health Intelligence, Documentation Workspace, and Q&A Assistant.
- [TESTING_REPORT.md](TESTING_REPORT.md) — Backend and frontend automated test coverage and verification methodology.
- [FINAL_PROJECT_REPORT.md](FINAL_PROJECT_REPORT.md) / [FINAL_PROJECT_REPORT.docx](FINAL_PROJECT_REPORT.docx) — Consolidated project report.
- [FINAL_VERIFICATION_REPORT.md](FINAL_VERIFICATION_REPORT.md) — Verification summary across ingestion, agents, and UI.
- [screenshots/](screenshots/) — Application reference screenshots.

## Dataset Inventory & Standards

- [../backend/sample_data/README.md](../backend/sample_data/README.md) — Clear breakdown of the 6 active indexed portfolio projects vs. unselected reference datasets.
- [../backend/sample_data/DATASET_INVENTORY.md](../backend/sample_data/DATASET_INVENTORY.md) — Complete file inventory across ECAP and industry domains.
- [../backend/sample_data/2026-12_Industry_Grade_Refresh/DATASET_STANDARD.md](../backend/sample_data/2026-12_Industry_Grade_Refresh/DATASET_STANDARD.md) — Metadata header, ISO date, 6-category risk taxonomy, and 18-document standard.
- [../backend/sample_data/2026-12_Industry_Grade_Refresh/DATASET_QUALITY_REPORT.md](../backend/sample_data/2026-12_Industry_Grade_Refresh/DATASET_QUALITY_REPORT.md) — Automated QA validation, cross-document conflict inventory, and baseline preservation checks.

## Milestone History & Audit Trail

- [COMPLETE_MILESTONE_AUDIT.md](COMPLETE_MILESTONE_AUDIT.md) & [FINAL_MILESTONE_1_2_COMPLETION_REPORT.md](FINAL_MILESTONE_1_2_COMPLETION_REPORT.md)
- [MILESTONE_1_AUDIT.md](MILESTONE_1_AUDIT.md), [MILESTONE_2_ARCHITECTURE.md](MILESTONE_2_ARCHITECTURE.md), [MILESTONE_2_IMPLEMENTATION.md](MILESTONE_2_IMPLEMENTATION.md), [MILESTONE_2_VALIDATION.md](MILESTONE_2_VALIDATION.md)
- Historical build notes: [STEP1_LEARNING_NOTES.md](STEP1_LEARNING_NOTES.md), [STEP2_SYSTEM_ARCHITECTURE.md](STEP2_SYSTEM_ARCHITECTURE.md), [STEP3_DOCUMENT_INGESTION.md](STEP3_DOCUMENT_INGESTION.md), [STEP4_RAG_PIPELINE.md](STEP4_RAG_PIPELINE.md)
