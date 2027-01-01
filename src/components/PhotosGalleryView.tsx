import React, { useMemo, useRef, useState } from 'react';
import { Upload, Camera, Trash2, X } from 'lucide-react';
import { Outlet, PhotoEvidence, PhotoType, UserProfile } from '../types';
import { createPhotoEvidence, deletePhotoEvidence } from '../services/firestoreService';
import { deleteEvidenceFile, uploadEvidencePhoto } from '../lib/imageUpload';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { useToast } from '../contexts/ToastContext';

interface PhotosGalleryViewProps {
  photos: PhotoEvidence[];
  outlets: Outlet[];
  actor: UserProfile;
  canManageOps: boolean;
  onRefresh: () => Promise<void>;
}

export function PhotosGalleryView({
  photos,
  outlets,
  actor,
  canManageOps,
  onRefresh,
}: PhotosGalleryViewProps) {
  const { showToast } = useToast();
  const [outletFilter, setOutletFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [lightbox, setLightbox] = useState<PhotoEvidence | null>(null);

  const [uploadOutletId, setUploadOutletId] = useState(outlets[0]?.id || '');
  const [uploadType, setUploadType] = useState<PhotoType>('inspection');
  const [uploadDesc, setUploadDesc] = useState('');
  const [uploading, setUploading] = useState(false);

  const galleryInput = useRef<HTMLInputElement | null>(null);
  const cameraInput = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    return photos.filter((p) => {
      if (outletFilter !== 'all' && p.outletId !== outletFilter) return false;
      if (typeFilter !== 'all' && p.photoType !== typeFilter) return false;
      return true;
    });
  }, [photos, outletFilter, typeFilter]);

  const outletNameById = useMemo(() => {
    const map = new Map<string, string>();
    outlets.forEach((o) => map.set(o.id, `${o.outletCode} — ${o.outletName}`));
    return map;
  }, [outlets]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetOutlet = uploadOutletId || outlets[0]?.id;
    if (!file || !targetOutlet) {
      showToast('Select an outlet before uploading photos.', 'error');
      return;
    }
    setUploading(true);
    try {
      const up = await uploadEvidencePhoto(file, `${targetOutlet}/gallery`);
      await createPhotoEvidence(
        {
          outletId: targetOutlet,
          photoType: uploadType,
          description: uploadDesc.trim() || `${uploadType} photo evidence`,
          storagePath: up.storagePath,
          downloadUrl: up.downloadUrl,
          fileName: up.fileName,
          contentType: up.contentType,
          sizeBytes: up.sizeBytes,
        },
        actor
      );
      setUploadDesc('');
      showToast('Photo uploaded to Firebase Storage.');
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (p: PhotoEvidence) => {
    try {
      await deletePhotoEvidence(p.id);
      await deleteEvidenceFile(p.storagePath);
      setLightbox(null);
      showToast('Deleted photo evidence.');
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
          Photo Evidence Library
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          All inspection, before-and-after, and corrective action completion photos stored in cloud storage.
        </p>
      </div>

      {/* Upload Bar */}
      {outlets.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">Outlet</label>
            <select
              value={uploadOutletId || outlets[0]?.id}
              onChange={(e) => setUploadOutletId(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-md bg-white"
            >
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>{o.outletCode} — {o.outletName}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Photo Type</label>
            <select
              value={uploadType}
              onChange={(e) => setUploadType(e.target.value as PhotoType)}
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="inspection">Inspection</option>
              <option value="before">Before</option>
              <option value="after">After</option>
              <option value="completion">Completion</option>
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <input
              value={uploadDesc}
              onChange={(e) => setUploadDesc(e.target.value)}
              placeholder="e.g., Rear emergency exit cleared"
              className="w-full h-9 px-3 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div className="md:col-span-3 flex items-center gap-2">
            <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
            <input ref={galleryInput} type="file" accept="image/*" className="hidden" onChange={handleFile} />
            <button
              type="button"
              disabled={uploading}
              onClick={() => cameraInput.current?.click()}
              className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5" />
              Camera
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => galleryInput.current?.click()}
              className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Uploading…' : 'Upload'}
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <select
          value={outletFilter}
          onChange={(e) => setOutletFilter(e.target.value)}
          className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-md"
        >
          <option value="all">All Outlets</option>
          {outlets.map((o) => <option key={o.id} value={o.id}>{o.outletName}</option>)}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-md"
        >
          <option value="all">All Types</option>
          <option value="inspection">Inspection</option>
          <option value="before">Before</option>
          <option value="after">After</option>
          <option value="completion">Completion</option>
        </select>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
          No photos uploaded yet. Capture photos directly during an outlet inspection or upload one above.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {filtered.map((p) => (
            <div
              key={p.id}
              onClick={() => setLightbox(p)}
              className="bg-white border border-slate-200 rounded-lg overflow-hidden cursor-pointer hover:border-[#0D9488] transition-colors"
            >
              <div className="aspect-[4/3] bg-slate-100">
                <img
                  src={p.downloadUrl}
                  alt={p.description || 'Photo evidence'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-3">
                <p className="text-xs font-medium text-[#0D9488] capitalize">{p.photoType}</p>
                <p className="text-sm font-medium text-slate-900 truncate mt-0.5">
                  {outletNameById.get(p.outletId) || 'Outlet'}
                </p>
                <p className="text-xs text-slate-500 truncate mt-0.5">{p.description || p.fileName}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4" onClick={() => setLightbox(null)}>
          <div className="max-w-3xl w-full bg-white rounded-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <div className="text-sm">
                <span className="font-semibold text-slate-900">{outletNameById.get(lightbox.outletId)}</span>
                <span className="text-slate-400 mx-2">·</span>
                <span className="capitalize text-teal-700">{lightbox.photoType}</span>
              </div>
              <div className="flex items-center gap-2">
                {(canManageOps || lightbox.uploadedBy === actor.uid) && (
                  <button
                    onClick={() => handleDelete(lightbox)}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    title="Delete photo"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button onClick={() => setLightbox(null)} className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <img src={lightbox.downloadUrl} alt={lightbox.description || 'Evidence'} referrerPolicy="no-referrer" className="w-full max-h-[70vh] object-contain bg-slate-950" />
            <div className="px-4 py-3 text-xs text-slate-600">
              {lightbox.description} · Uploaded by {lightbox.uploadedByName || 'Inspector'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
