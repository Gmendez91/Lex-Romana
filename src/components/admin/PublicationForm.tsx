import React, { useEffect, useState } from 'react';
import {
  Upload,
  FileText,
  Image as ImageIcon,
  Eye,
  CheckCircle2,
  AlertCircle,
  Layers,
  X,
} from 'lucide-react';
import { uploadWithProgress } from '../../lib/api';
import type { Category, PublicationSummary } from '../../types';

interface PublicationFormProps {
  categories: Category[];
  editingPublication?: PublicationSummary | null;
  onSuccess: (saved: PublicationSummary, message: string) => void;
  onCancelEdit?: () => void;
}

interface BatchItem {
  id: string;
  file: File;
  title: string;
  author: string;
  categoryId: string;
  shortDescription: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  error?: string;
}

export function PublicationForm({
  categories,
  editingPublication,
  onSuccess,
  onCancelEdit,
}: PublicationFormProps) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [publicationYear, setPublicationYear] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [fullSummary, setFullSummary] = useState('');
  const [accessLevel, setAccessLevel] = useState<'free' | 'authenticated'>('free');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isRecommended, setIsRecommended] = useState(false);

  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const [dragCover, setDragCover] = useState(false);
  const [dragPdf, setDragPdf] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Batch multi-file queue state
  const [batchItems, setBatchItems] = useState<BatchItem[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);

  useEffect(() => {
    if (editingPublication) {
      setTitle(editingPublication.title);
      setAuthor(editingPublication.author);
      setCategoryId(editingPublication.category_id);
      setPublicationYear(
        editingPublication.publication_year
          ? String(editingPublication.publication_year)
          : ''
      );
      setShortDescription(editingPublication.short_description);
      setFullSummary(editingPublication.full_summary || '');
      setAccessLevel(editingPublication.access_level);
      setIsFeatured(Boolean(editingPublication.is_featured));
      setIsRecommended(Boolean(editingPublication.is_recommended));
      setCoverPreviewUrl(editingPublication.cover_url);
      setCoverFile(null);
      setPdfFile(null);
      setError(null);
    } else if (!categoryId && categories.length > 0) {
      setCategoryId(categories[0].id);
    }
  }, [editingPublication, categories, categoryId]);

  const handleSelectCover = (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('La portada debe ser JPG, PNG o WEBP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('La portada no puede superar los 5 MB.');
      return;
    }
    setError(null);
    setCoverFile(file);
    setCoverPreviewUrl(URL.createObjectURL(file));
  };

  const handleSelectPdf = (file: File | undefined) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('El documento adjunto debe estar en formato PDF.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setError('El archivo PDF no puede superar los 50 MB.');
      return;
    }
    setError(null);
    setPdfFile(file);
  };

  const handleBatchPdfSelect = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const defaultCat = categoryId || categories[0]?.id || '';
    const added: BatchItem[] = [];
    for (const file of Array.from(fileList)) {
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        continue;
      }
      if (file.size > 50 * 1024 * 1024) continue;
      const baseTitle = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
      added.push({
        id: crypto.randomUUID(),
        file,
        title: baseTitle || 'Resumen Jurídico',
        author: 'Autor por definir',
        categoryId: defaultCat,
        shortDescription: `Resumen académico del libro "${baseTitle}".`,
        status: 'pending',
      });
    }
    if (added.length === 0) {
      setError('No se detectaron archivos PDF válidos (máximo 50 MB cada uno).');
      return;
    }
    setError(null);
    setBatchItems((prev) => [...prev, ...added]);
  };

  const handleRunBatch = async (publishImmediately: boolean) => {
    if (batchItems.length === 0 || batchRunning) return;
    setBatchRunning(true);
    let lastCreated: PublicationSummary | null = null;
    let successCount = 0;

    for (const item of batchItems) {
      if (item.status === 'done') continue;
      setBatchItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, status: 'uploading', error: undefined } : x))
      );

      try {
        const fd = new FormData();
        fd.append('title', item.title);
        fd.append('author', item.author);
        fd.append('category_id', item.categoryId);
        fd.append('short_description', item.shortDescription);
        fd.append(
          'full_summary',
          `${item.shortDescription}\n\nConsultar el documento PDF adjunto en el lector integrado.`
        );
        fd.append('access_level', accessLevel);
        fd.append('status', publishImmediately ? 'published' : 'draft');
        fd.append('pdf', item.file);

        const res = await uploadWithProgress<{ publication: PublicationSummary }>(
          '/api/admin/publications',
          'POST',
          fd,
          () => {}
        );
        lastCreated = res.publication;
        successCount++;
        setBatchItems((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, status: 'done' } : x))
        );
      } catch (err) {
        setBatchItems((prev) =>
          prev.map((x) =>
            x.id === item.id
              ? {
                  ...x,
                  status: 'error',
                  error: err instanceof Error ? err.message : 'Error de carga',
                }
              : x
          )
        );
      }
    }

    setBatchRunning(false);
    if (lastCreated && successCount > 0) {
      onSuccess(
        lastCreated,
        `Carga múltiple completada: ${successCount} resumen(es) ${
          publishImmediately ? 'publicado(s)' : 'guardado(s) como borrador'
        }.`
      );
    }
  };

  const handleSubmit = async (targetStatus: 'draft' | 'published') => {
    setError(null);
    if (!title.trim() || !author.trim() || !categoryId || !shortDescription.trim() || !fullSummary.trim()) {
      setError('Completá todos los campos obligatorios (título, autor, categoría, descripción breve y resumen completo).');
      return;
    }

    setUploading(true);
    setProgress(5);

    try {
      const fd = new FormData();
      fd.append('title', title.trim());
      fd.append('author', author.trim());
      fd.append('category_id', categoryId);
      fd.append('publication_year', publicationYear.trim());
      fd.append('short_description', shortDescription.trim());
      fd.append('full_summary', fullSummary.trim());
      fd.append('access_level', accessLevel);
      fd.append('status', targetStatus);
      fd.append('is_featured', String(isFeatured));
      fd.append('is_recommended', String(isRecommended));
      if (coverFile) fd.append('cover', coverFile);
      if (pdfFile) fd.append('pdf', pdfFile);

      const url = editingPublication
        ? `/api/admin/publications/${encodeURIComponent(editingPublication.id)}`
        : '/api/admin/publications';
      const method = editingPublication ? 'PUT' : 'POST';

      const res = await uploadWithProgress<{ publication: PublicationSummary }>(
        url,
        method,
        fd,
        (pct) => setProgress(pct)
      );

      if (!editingPublication) {
        setTitle('');
        setAuthor('');
        setPublicationYear('');
        setShortDescription('');
        setFullSummary('');
        setIsFeatured(false);
        setIsRecommended(false);
        setCoverFile(null);
        setCoverPreviewUrl(null);
        setPdfFile(null);
      }

      onSuccess(
        res.publication,
        editingPublication
          ? 'Publicación actualizada correctamente.'
          : targetStatus === 'published'
            ? 'Resumen publicado e incorporado automáticamente al catálogo.'
            : 'Borrador guardado en la base de datos.'
      );
    } catch (err) {
      // Never clear form inputs on error so user data is preserved
      setError(err instanceof Error ? err.message : 'Error al subir la publicación.');
    } finally {
      setUploading(false);
    }
  };

  const selectedCategoryName =
    categories.find((c) => c.id === categoryId)?.name || 'Categoría jurídica';

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#C1A36A]/40 pb-4">
        <div>
          <h2 className="text-2xl font-bold text-[#17251F]">
            {editingPublication ? 'Editar Publicación' : 'Sistema de Carga Rápida de Resúmenes'}
          </h2>
          <p className="text-sm text-[#524B44]">
            Cargá portadas, resúmenes completos y documentos PDF privados desde escritorio o teléfono.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 border border-[#17251F] text-xs font-bold uppercase tracking-wider hover:bg-[#17251F] hover:text-[#F5F1E8] transition-colors"
          >
            <Eye className="w-4 h-4" />
            {showPreview ? 'Ocultar Vista Previa' : 'Vista Previa'}
          </button>
          {editingPublication && onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-4 py-2 border border-[#392322] text-[#392322] text-xs font-bold uppercase tracking-wider"
            >
              Cancelar Edición
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-[#392322] text-[#F5F1E8] border border-[#C1A36A]/50 flex items-start gap-3 text-sm">
          <AlertCircle className="w-5 h-5 text-[#C1A36A] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Vista previa en vivo */}
      {showPreview && (
        <div className="p-6 bg-[#E9E0CF]/80 border border-[#C1A36A]/60 space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#392322]">
            Vista Previa de Ficha en Catálogo
          </p>
          <div className="max-w-xs bg-[#F5F1E8] border border-[#C1A36A]/45 p-4 space-y-3">
            <div className="aspect-[3/4] bg-[#17251F] overflow-hidden flex items-center justify-center">
              {coverPreviewUrl ? (
                <img
                  src={coverPreviewUrl}
                  alt="Vista previa portada"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs uppercase tracking-widest text-[#C1A36A] px-4 text-center">
                  Sin portada cargada
                </span>
              )}
            </div>
            <p className="text-xs font-bold uppercase text-[#392322]">
              {selectedCategoryName} {publicationYear ? `· ${publicationYear}` : ''} · Resumen del libro
            </p>
            <h3 className="text-lg font-bold text-[#17251F]">
              {title || 'Título del libro jurídico'}
            </h3>
            <p className="text-sm italic text-[#524B44]">{author || 'Nombre del autor'}</p>
            <p className="text-sm text-[#17251F]/85 line-clamp-3">
              {shortDescription || 'Descripción introductoria breve del resumen.'}
            </p>
          </div>
        </div>
      )}

      {/* Formulario principal */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit('published');
        }}
        className="space-y-6 bg-[#E9E0CF]/55 border border-[#C1A36A]/45 p-5 sm:p-7"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label htmlFor="pub-title" className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Título del libro *
            </label>
            <input
              id="pub-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej.: Teoría Pura del Derecho"
              className="w-full px-3.5 py-2.5 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
            />
          </div>

          <div>
            <label htmlFor="pub-author" className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Autor *
            </label>
            <input
              id="pub-author"
              type="text"
              required
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Ej.: Hans Kelsen"
              className="w-full px-3.5 py-2.5 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
            />
          </div>

          <div>
            <label htmlFor="pub-cat" className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Categoría jurídica *
            </label>
            <select
              id="pub-cat"
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pub-year" className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Año de publicación (opcional)
            </label>
            <input
              id="pub-year"
              type="number"
              min={100}
              max={2100}
              value={publicationYear}
              onChange={(e) => setPublicationYear(e.target.value)}
              placeholder="Ej.: 1960"
              className="w-full px-3.5 py-2.5 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm tabular-nums"
            />
          </div>
        </div>

        <div>
          <label htmlFor="pub-short" className="block text-xs font-bold uppercase tracking-wider mb-1.5">
            Descripción breve *
          </label>
          <textarea
            id="pub-short"
            required
            rows={2}
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
            placeholder="Síntesis introductoria que aparecerá en las tarjetas del catálogo..."
            className="w-full px-3.5 py-2.5 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
          />
        </div>

        <div>
          <label htmlFor="pub-summary" className="block text-xs font-bold uppercase tracking-wider mb-1.5">
            Resumen completo *
          </label>
          <textarea
            id="pub-summary"
            required
            rows={8}
            value={fullSummary}
            onChange={(e) => setFullSummary(e.target.value)}
            placeholder="Desarrollá aquí los capítulos, tesis principales, conceptos jurídicos y conclusiones del resumen del libro..."
            className="w-full px-3.5 py-2.5 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm leading-relaxed"
          />
        </div>

        {/* Dropzones de Portada y PDF */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Portada */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragCover(true);
            }}
            onDragLeave={() => setDragCover(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragCover(false);
              handleSelectCover(e.dataTransfer.files?.[0]);
            }}
            className={`p-5 border-2 border-dashed transition-colors ${
              dragCover
                ? 'border-[#17251F] bg-[#C1A36A]/20'
                : 'border-[#C1A36A]/65 bg-[#F5F1E8]'
            }`}
          >
            <div className="flex items-start gap-3">
              <ImageIcon className="w-5 h-5 text-[#392322] mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-[#17251F]">
                  {editingPublication ? 'Reemplazar portada del libro' : 'Portada del libro'}
                </p>
                <p className="text-xs text-[#524B44] mt-1">
                  Arrastrá y soltá JPG, PNG o WEBP (máx. 5 MB), o seleccionala desde tu dispositivo.
                </p>
                <label className="mt-3 inline-flex items-center gap-2 px-3.5 py-2 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider cursor-pointer hover:bg-[#392322]">
                  <Upload className="w-3.5 h-3.5" />
                  Seleccionar Portada
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handleSelectCover(e.target.files?.[0])}
                    className="hidden"
                  />
                </label>
                {coverFile && (
                  <p className="mt-2 text-xs text-[#17251F] font-bold truncate">
                    Archivo seleccionado: {coverFile.name}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Archivo PDF */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragPdf(true);
            }}
            onDragLeave={() => setDragPdf(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragPdf(false);
              handleSelectPdf(e.dataTransfer.files?.[0]);
            }}
            className={`p-5 border-2 border-dashed transition-colors ${
              dragPdf
                ? 'border-[#17251F] bg-[#C1A36A]/20'
                : 'border-[#C1A36A]/65 bg-[#F5F1E8]'
            }`}
          >
            <div className="flex items-start gap-3">
              <FileText className="w-5 h-5 text-[#392322] mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-[#17251F]">
                  {editingPublication ? 'Reemplazar PDF del resumen' : 'Archivo PDF del resumen'}
                </p>
                <p className="text-xs text-[#524B44] mt-1">
                  Arrastrá y soltá el PDF privado (máx. 50 MB). Se almacenará de forma privada.
                </p>
                <label className="mt-3 inline-flex items-center gap-2 px-3.5 py-2 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider cursor-pointer hover:bg-[#392322]">
                  <Upload className="w-3.5 h-3.5" />
                  Seleccionar PDF
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => handleSelectPdf(e.target.files?.[0])}
                    className="hidden"
                  />
                </label>
                {pdfFile ? (
                  <p className="mt-2 text-xs text-[#17251F] font-bold truncate">
                    PDF listo: {pdfFile.name} ({(pdfFile.size / 1024 / 1024).toFixed(2)} MB)
                  </p>
                ) : editingPublication?.has_pdf ? (
                  <p className="mt-2 text-xs text-[#524B44] truncate">
                    PDF actual adjunto: {editingPublication.pdf_original_name || 'resumen.pdf'}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {/* Opciones de visibilidad y acceso */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#C1A36A]/30">
          <div>
            <label htmlFor="pub-access" className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Control de acceso
            </label>
            <select
              id="pub-access"
              value={accessLevel}
              onChange={(e) =>
                setAccessLevel(e.target.value === 'authenticated' ? 'authenticated' : 'free')
              }
              className="w-full px-3 py-2 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
            >
              <option value="free">Acceso libre (público)</option>
              <option value="authenticated">Requiere iniciar sesión</option>
            </select>
          </div>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer pt-5">
            <input
              type="checkbox"
              checked={isFeatured}
              onChange={(e) => setIsFeatured(e.target.checked)}
              className="w-4 h-4 accent-[#17251F]"
            />
            <span>Marcar en “Libros destacados”</span>
          </label>

          <label className="flex items-center gap-2.5 text-sm cursor-pointer pt-5">
            <input
              type="checkbox"
              checked={isRecommended}
              onChange={(e) => setIsRecommended(e.target.checked)}
              className="w-4 h-4 accent-[#17251F]"
            />
            <span>Incluir en “Recomendaciones”</span>
          </label>
        </div>

        {/* Barra de progreso */}
        {uploading && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold tabular-nums">
              <span>Subiendo archivos y procesando publicación...</span>
              <span>{progress}%</span>
            </div>
            <div className="w-full h-2.5 bg-[#F5F1E8] border border-[#C1A36A]/50 overflow-hidden">
              <div
                className="h-full bg-[#17251F] transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            disabled={uploading}
            onClick={() => void handleSubmit('draft')}
            className="px-6 py-3 border border-[#17251F] text-[#17251F] text-xs font-bold uppercase tracking-wider hover:bg-[#17251F] hover:text-[#F5F1E8] transition-colors disabled:opacity-50"
          >
            Guardar Borrador
          </button>
          <button
            type="submit"
            disabled={uploading}
            className="px-6 py-3 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider hover:bg-[#392322] transition-colors disabled:opacity-50"
          >
            {editingPublication ? 'Guardar y Publicar' : 'Publicar Inmediatamente'}
          </button>
        </div>
      </form>

      {/* Carga múltiple de PDFs */}
      {!editingPublication && (
        <section className="p-6 bg-[#E9E0CF]/55 border border-[#C1A36A]/45 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Layers className="w-5 h-5 text-[#392322]" />
              <div>
                <h3 className="text-lg font-bold text-[#17251F]">
                  Carga Múltiple de Resúmenes PDF
                </h3>
                <p className="text-xs text-[#524B44]">
                  Seleccioná varios archivos PDF simultáneamente para incorporarlos en lote como borradores o publicaciones.
                </p>
              </div>
            </div>
            <label className="px-4 py-2 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider cursor-pointer hover:bg-[#392322]">
              Seleccionar Múltiples PDFs
              <input
                type="file"
                multiple
                accept="application/pdf"
                onChange={(e) => handleBatchPdfSelect(e.target.files)}
                className="hidden"
              />
            </label>
          </div>

          {batchItems.length > 0 && (
            <div className="space-y-3">
              {batchItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 bg-[#F5F1E8] border border-[#C1A36A]/45 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                >
                  <input
                    type="text"
                    value={item.title}
                    onChange={(e) =>
                      setBatchItems((prev) =>
                        prev.map((x) =>
                          x.id === item.id ? { ...x, title: e.target.value } : x
                        )
                      )
                    }
                    aria-label="Título en lote"
                    className="md:col-span-4 px-2.5 py-1.5 border border-[#C1A36A]/60 text-xs"
                  />
                  <input
                    type="text"
                    value={item.author}
                    onChange={(e) =>
                      setBatchItems((prev) =>
                        prev.map((x) =>
                          x.id === item.id ? { ...x, author: e.target.value } : x
                        )
                      )
                    }
                    aria-label="Autor en lote"
                    className="md:col-span-3 px-2.5 py-1.5 border border-[#C1A36A]/60 text-xs"
                  />
                  <select
                    value={item.categoryId}
                    onChange={(e) =>
                      setBatchItems((prev) =>
                        prev.map((x) =>
                          x.id === item.id ? { ...x, categoryId: e.target.value } : x
                        )
                      )
                    }
                    aria-label="Categoría en lote"
                    className="md:col-span-3 px-2.5 py-1.5 border border-[#C1A36A]/60 text-xs"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                  <div className="md:col-span-2 flex items-center justify-end gap-2">
                    {item.status === 'done' && (
                      <CheckCircle2 className="w-4 h-4 text-[#17251F]" />
                    )}
                    {item.status === 'error' && (
                      <span className="text-[11px] text-[#392322] font-bold">
                        {item.error}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setBatchItems((prev) => prev.filter((x) => x.id !== item.id))
                      }
                      aria-label="Quitar de la cola"
                      className="p-1 text-[#524B44] hover:text-[#392322]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  disabled={batchRunning}
                  onClick={() => void handleRunBatch(false)}
                  className="px-4 py-2 border border-[#17251F] text-xs font-bold uppercase tracking-wider"
                >
                  Subir Lote como Borradores
                </button>
                <button
                  type="button"
                  disabled={batchRunning}
                  onClick={() => void handleRunBatch(true)}
                  className="px-4 py-2 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider"
                >
                  {batchRunning ? 'Procesando lote...' : 'Subir y Publicar Lote'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
