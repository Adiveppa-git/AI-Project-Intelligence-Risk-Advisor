import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { computeDocumentStats } from './documentUtils';

export const ALL_INDEXED_DOCS_VALUE = '__all__';

/**
 * Shared state manager for specialized agent pages supporting both
 * sample presets and already-indexed ChromaDB knowledge base documents.
 */
export function useAgentSourceSelection({
  defaultPreset,
  preloadedText = '',
  knowledgeVersion = 0,
  projectId = null,
  defaultSourceMode = 'preset',
  allowAllProjectDocs = false,
}) {
  const [sourceMode, setSourceMode] = useState(defaultSourceMode);
  const [inputText, setInputText] = useState(
    preloadedText || defaultPreset?.text || ''
  );
  const [selectedFilename, setSelectedFilename] = useState(
    defaultPreset?.filename || ''
  );
  const [indexedState, setIndexedState] = useState({
    projectKey: projectId || '__all__',
    documents: [],
  });
  const [selectedDocId, setSelectedDocId] = useState(
    allowAllProjectDocs ? ALL_INDEXED_DOCS_VALUE : null
  );
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docsError, setDocsError] = useState(null);

  const currentProjectKey = projectId || '__all__';
  const indexedDocs = useMemo(
    () =>
      indexedState.projectKey === currentProjectKey ? indexedState.documents : [],
    [indexedState, currentProjectKey]
  );
  const docsLoadedForProject = indexedState.projectKey === currentProjectKey;

  const resolveNextSelectedDocId = useCallback(
    (prev, docs) => {
      if (allowAllProjectDocs) {
        if (!docs || docs.length === 0) return null;
        if (prev === ALL_INDEXED_DOCS_VALUE) return ALL_INDEXED_DOCS_VALUE;
        if (prev && docs.some((d) => d.document_id === prev)) {
          return prev;
        }
        return ALL_INDEXED_DOCS_VALUE;
      }
      if (prev && docs.some((d) => d.document_id === prev)) {
        return prev;
      }
      return docs[0]?.document_id || null;
    },
    [allowAllProjectDocs]
  );

  const fetchIndexedDocs = useCallback(async () => {
    try {
      setLoadingDocs(true);
      const res = await api.getDocuments(projectId ? { projectId } : {});
      const stats = computeDocumentStats(res);
      setIndexedState({ projectKey: currentProjectKey, documents: stats.documents });
      setDocsError(null);
      setSelectedDocId((prev) => resolveNextSelectedDocId(prev, stats.documents));
    } catch (err) {
      setDocsError(err?.message || 'Unable to load indexed documents.');
    } finally {
      setLoadingDocs(false);
    }
  }, [projectId, currentProjectKey, resolveNextSelectedDocId]);

  useEffect(() => {
    let active = true;
    api
      .getDocuments(projectId ? { projectId } : {})
      .then((res) => {
        if (!active) return;
        const stats = computeDocumentStats(res);
        setIndexedState({ projectKey: currentProjectKey, documents: stats.documents });
        setDocsError(null);
        setSelectedDocId((prev) => resolveNextSelectedDocId(prev, stats.documents));
      })
      .catch((err) => {
        if (!active) return;
        setIndexedState({ projectKey: currentProjectKey, documents: [] });
        setDocsError(err?.message || 'Unable to load indexed documents.');
      });
    return () => {
      active = false;
    };
  }, [knowledgeVersion, projectId, currentProjectKey, resolveNextSelectedDocId]);

  const selectedIndexedDoc = useMemo(
    () => indexedDocs.find((d) => d.document_id === selectedDocId) || null,
    [indexedDocs, selectedDocId]
  );

  const selectPreset = useCallback((preset) => {
    setSourceMode('preset');
    setInputText(preset?.text || '');
    setSelectedFilename(preset?.filename || '');
  }, []);

  const isAllIndexedSelected =
    allowAllProjectDocs && sourceMode === 'indexed' && selectedDocId === ALL_INDEXED_DOCS_VALUE;

  const hasSource =
    sourceMode === 'indexed'
      ? isAllIndexedSelected
        ? indexedDocs.length > 0
        : Boolean(selectedIndexedDoc)
      : Boolean(typeof inputText === 'string' && inputText.trim());

  const buildAnalysisPayload = useCallback(() => {
    if (sourceMode === 'indexed') {
      if (allowAllProjectDocs && selectedDocId === ALL_INDEXED_DOCS_VALUE) {
        return {
          ...(projectId ? { project_id: projectId } : {}),
          top_k: 30,
        };
      }
      if (selectedIndexedDoc) {
        return {
          document_id: selectedIndexedDoc.document_id,
          ...(projectId ? { project_id: projectId } : {}),
          filename: selectedIndexedDoc.filename,
          top_k: allowAllProjectDocs ? 30 : 15,
        };
      }
    }
    return {
      text: inputText,
      filename: selectedFilename,
    };
  }, [
    sourceMode,
    allowAllProjectDocs,
    selectedDocId,
    selectedIndexedDoc,
    projectId,
    inputText,
    selectedFilename,
  ]);

  return {
    sourceMode,
    setSourceMode,
    inputText,
    setInputText,
    selectedFilename,
    setSelectedFilename,
    indexedDocs,
    docsLoadedForProject,
    selectedDocId,
    setSelectedDocId,
    selectedIndexedDoc,
    loadingDocs,
    docsError,
    fetchIndexedDocs,
    selectPreset,
    hasSource,
    buildAnalysisPayload,
  };
}
