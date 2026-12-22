import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { computeDocumentStats } from './documentUtils';

/**
 * Shared state manager for specialized agent pages supporting both
 * sample presets and already-indexed ChromaDB knowledge base documents.
 */
export function useAgentSourceSelection({
  defaultPreset,
  preloadedText = '',
  knowledgeVersion = 0,
  projectId = null,
}) {
  const [sourceMode, setSourceMode] = useState('preset');
  const [inputText, setInputText] = useState(
    preloadedText || defaultPreset?.text || ''
  );
  const [selectedFilename, setSelectedFilename] = useState(
    defaultPreset?.filename || ''
  );
  const [indexedDocs, setIndexedDocs] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState(null);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [docsError, setDocsError] = useState(null);

  const fetchIndexedDocs = useCallback(async () => {
    try {
      setLoadingDocs(true);
      const res = await api.getDocuments(projectId ? { projectId } : {});
      const stats = computeDocumentStats(res);
      setIndexedDocs(stats.documents);
      setDocsError(null);
      setSelectedDocId((prev) => {
        if (prev && stats.documents.some((d) => d.document_id === prev)) {
          return prev;
        }
        return stats.documents[0]?.document_id || null;
      });
    } catch (err) {
      setDocsError(err?.message || 'Unable to load indexed documents.');
    } finally {
      setLoadingDocs(false);
    }
  }, [projectId]);

  useEffect(() => {
    let active = true;
    api
      .getDocuments(projectId ? { projectId } : {})
      .then((res) => {
        if (!active) return;
        const stats = computeDocumentStats(res);
        setIndexedDocs(stats.documents);
        setDocsError(null);
        setSelectedDocId((prev) => {
          if (prev && stats.documents.some((d) => d.document_id === prev)) {
            return prev;
          }
          return stats.documents[0]?.document_id || null;
        });
      })
      .catch((err) => {
        if (!active) return;
        setDocsError(err?.message || 'Unable to load indexed documents.');
      });
    return () => {
      active = false;
    };
  }, [knowledgeVersion, projectId]);

  const selectedIndexedDoc = useMemo(
    () => indexedDocs.find((d) => d.document_id === selectedDocId) || null,
    [indexedDocs, selectedDocId]
  );

  const selectPreset = useCallback((preset) => {
    setSourceMode('preset');
    setInputText(preset?.text || '');
    setSelectedFilename(preset?.filename || '');
  }, []);

  const hasSource =
    sourceMode === 'indexed'
      ? Boolean(selectedIndexedDoc)
      : Boolean(typeof inputText === 'string' && inputText.trim());

  const buildAnalysisPayload = useCallback(() => {
    if (sourceMode === 'indexed' && selectedIndexedDoc) {
      return {
        document_id: selectedIndexedDoc.document_id,
        ...(projectId ? { project_id: projectId } : {}),
        filename: selectedIndexedDoc.filename,
        top_k: 15,
      };
    }
    return {
      text: inputText,
      filename: selectedFilename,
    };
  }, [sourceMode, selectedIndexedDoc, projectId, inputText, selectedFilename]);

  return {
    sourceMode,
    setSourceMode,
    inputText,
    setInputText,
    selectedFilename,
    setSelectedFilename,
    indexedDocs,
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
