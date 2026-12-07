import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface PdfReaderProps {
  publicationId: string;
  publicationTitle: string;
  initialPage?: number;
  isAuthenticatedUser: boolean;
}

export function PdfReader({
  publicationId,
  publicationTitle,
  initialPage = 1,
  isAuthenticatedUser,
}: PdfReaderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(Math.max(1, initialPage));
  const [totalPages, setTotalPages] = useState(0);
  const [scale, setScale] = useState(1.1);
  const [fitWidth, setFitWidth] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load authorized temporary PDF document
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;

    async function loadDocument() {
      setLoading(true);
      setError(null);
      try {
        const tokenRes = await apiFetch<{ url: string; expiresInSeconds: number }>(
          `/api/publications/${encodeURIComponent(publicationId)}/pdf-token`,
          { method: 'POST' }
        );
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({
          url: tokenRes.url,
          withCredentials: true,
        });
        loadedDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        setPdfDoc(loadedDoc);
        setTotalPages(loadedDoc.numPages);
        setCurrentPage((prev) => Math.min(Math.max(1, prev), loadedDoc!.numPages));
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar el documento PDF autorizado.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadDocument();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
      if (loadedDoc) {
        void loadedDoc.cleanup();
      }
    };
  }, [publicationId]);

  // Render active page on canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || !containerRef.current) return;
    let cancelled = false;

    async function renderPage() {
      setRendering(true);
      try {
        const page = await pdfDoc!.getPage(currentPage);
        if (cancelled) return;

        const unscaledViewport = page.getViewport({ scale: 1 });
        let effectiveScale = scale;

        if (fitWidth && containerRef.current) {
          const availableWidth = Math.max(260, containerRef.current.clientWidth - 32);
          effectiveScale = Math.min(2.2, availableWidth / unscaledViewport.width);
        }

        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: effectiveScale });
        const canvas = canvasRef.current!;
        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.width = Math.floor(viewport.width * pixelRatio);
        canvas.height = Math.floor(viewport.height * pixelRatio);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }

        const task = page.render({
          canvasContext: context,
          canvas,
          viewport,
          transform: pixelRatio !== 1 ? [pixelRatio, 0, 0, pixelRatio, 0, 0] : undefined,
        });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          (err as { name: string }).name === 'RenderingCancelledException'
        ) {
          return;
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }

    void renderPage();

    const handleResize = () => {
      if (fitWidth) void renderPage();
    };
    window.addEventListener('resize', handleResize);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', handleResize);
    };
  }, [pdfDoc, currentPage, scale, fitWidth]);

  // Persist reading page progress for signed-in users
  useEffect(() => {
    if (!isAuthenticatedUser || !totalPages) return;
    const timer = setTimeout(() => {
      apiFetch(`/api/publications/${encodeURIComponent(publicationId)}/reading-progress`, {
        method: 'POST',
        body: JSON.stringify({ lastPage: currentPage }),
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [publicationId, currentPage, totalPages, isAuthenticatedUser]);

  // Deter keyboard save/print shortcuts while reader is focused
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'u'].includes(e.key.toLowerCase())) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      className={`protected-reader-surface select-none border border-[#C1A36A]/60 bg-[#17251F] text-[#F5F1E8] flex flex-col ${
        isFullscreen ? 'fixed inset-0 z-50 h-screen' : 'w-full'
      }`}
    >
      {/* Barra superior del lector integrado (sin descarga ni impresión) */}
      <div className="px-3 sm:px-5 py-3 bg-[#17251F] border-b border-[#C1A36A]/40 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#C1A36A]">
            Lector PDF Integrado · Resumen del Libro
          </p>
          <p className="text-sm font-bold text-[#F5F1E8] truncate max-w-xs sm:max-w-md">
            {publicationTitle}
          </p>
        </div>

        {/* Controles de página, zoom y ajuste */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center border border-[#C1A36A]/45 bg-[#F5F1E8]/5">
            <button
              type="button"
              disabled={currentPage <= 1 || loading}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              aria-label="Página anterior"
              className="p-2 text-[#F5F1E8] hover:bg-[#C1A36A]/20 disabled:opacity-35 min-w-[38px] min-h-[38px] flex items-center justify-center"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs tabular-nums whitespace-nowrap">
              Página {totalPages ? currentPage : 0} de {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages || loading}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Página siguiente"
              className="p-2 text-[#F5F1E8] hover:bg-[#C1A36A]/20 disabled:opacity-35 min-w-[38px] min-h-[38px] flex items-center justify-center"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center border border-[#C1A36A]/45 bg-[#F5F1E8]/5">
            <button
              type="button"
              onClick={() => {
                setFitWidth(false);
                setScale((s) => Math.max(0.6, Number((s - 0.15).toFixed(2))));
              }}
              aria-label="Alejar zoom"
              className="p-2 text-[#F5F1E8] hover:bg-[#C1A36A]/20 min-w-[38px] min-h-[38px] flex items-center justify-center"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setFitWidth((v) => !v)}
              className={`px-3 py-2 text-xs font-bold uppercase tracking-wider whitespace-nowrap ${
                fitWidth ? 'bg-[#C1A36A] text-[#17251F]' : 'text-[#E9E0CF]'
              }`}
            >
              {fitWidth ? 'Ajustado' : `${Math.round(scale * 100)}%`}
            </button>
            <button
              type="button"
              onClick={() => {
                setFitWidth(false);
                setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))));
              }}
              aria-label="Acercar zoom"
              className="p-2 text-[#F5F1E8] hover:bg-[#C1A36A]/20 min-w-[38px] min-h-[38px] flex items-center justify-center"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            className="p-2 border border-[#C1A36A]/45 text-[#F5F1E8] hover:bg-[#C1A36A]/20 min-w-[38px] min-h-[38px] flex items-center justify-center"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Área de lectura */}
      <div className="flex-1 overflow-auto bg-[#23322B] p-4 flex flex-col items-center justify-start min-h-[420px] max-h-[82vh]">
        {loading ? (
          <div className="my-auto py-16 flex flex-col items-center gap-3 text-[#E9E0CF]">
            <Loader2 className="w-7 h-7 animate-spin text-[#C1A36A]" />
            <p className="text-sm">Validando autorización temporal y cargando resumen PDF...</p>
          </div>
        ) : error ? (
          <div className="my-auto max-w-md p-6 bg-[#392322] border border-[#C1A36A]/50 text-center space-y-3">
            <ShieldAlert className="w-7 h-7 text-[#C1A36A] mx-auto" />
            <p className="text-sm leading-relaxed text-[#F5F1E8]">{error}</p>
          </div>
        ) : (
          <div className="relative shadow-2xl border border-[#C1A36A]/35 bg-white">
            {rendering && (
              <div className="absolute top-3 right-3 z-10 px-2.5 py-1 bg-[#17251F]/85 text-[#C1A36A] text-xs">
                Renderizando...
              </div>
            )}
            <canvas ref={canvasRef} className="block max-w-full" />
          </div>
        )}
      </div>

      {/* Nota honesta de lectura protegida */}
      <div className="px-4 py-2.5 bg-[#17251F] border-t border-[#C1A36A]/30 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#E9E0CF]/75">
        <span>
          Lectura exclusiva dentro de la plataforma mediante autorización temporal privada.
        </span>
        <span>
          Controles técnicos activos contra descarga directa e impresión; no impiden capturas
          externas de pantalla.
        </span>
      </div>
    </div>
  );
}
