import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../services/api.js';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Upload,
  Save,
  Plus,
  Layers,
  Lock,
  AlertCircle,
  Trash2,
  X,
} from 'lucide-react';

const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024; // 2MB (matches server Multer limit)

// Normalizes draft shape for consistent dirty-checking against the initial DB snapshot
const serializeDraft = (title, description, price, modules) =>
  JSON.stringify({
    title,
    description,
    price: String(price),
    modules: modules.map((m) => ({
      id: m.id ?? null,
      title: m.title,
      lessons: m.lessons.map((l) => ({
        id: l.id ?? null,
        title: l.title,
        content: l.content || '',
        videoUrl: l.videoUrl || '',
      })),
    })),
  });

const EditCourse = () => {
  const { id: courseId } = useParams();
  const navigate = useNavigate();

  const keyCounterRef = useRef(0);
  const nextLocalKey = (prefix) => `${prefix}-${++keyCounterRef.current}`;

  const [courseMeta, setCourseMeta] = useState(null); // Holds immutable flags: isPublished, _count, thumbnailUrl
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('0');
  const [modules, setModules] = useState([]);

  // Pending thumbnail file (uploaded only when Save Changes is clicked)
  const [thumbnailFile, setThumbnailFile] = useState(null);
  const [thumbnailPreview, setThumbnailPreview] = useState(null);

  const initialSnapshotRef = useRef('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorBanner, setErrorBanner] = useState(null);

  const loadCourse = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);

    try {
      const res = await api.get(`/courses/${courseId}`);
      const c = res.data.data.course;

      const hydratedModules = (c.modules || []).map((m) => ({
        _key: `m-${m.id}`,
        id: m.id,
        title: m.title || '',
        lessons: (m.lessons || []).map((l) => ({
          _key: `l-${l.id}`,
          id: l.id,
          title: l.title || '',
          content: l.content || '',
          videoUrl: l.videoUrl || '',
        })),
      }));

      const loadedTitle = c.title || '';
      const loadedDesc = c.description || '';
      const loadedPrice = String(c.price ?? 0);

      setCourseMeta({
        id: c.id,
        isPublished: c.isPublished,
        thumbnailUrl: c.thumbnailUrl || null,
        enrollmentCount: c._count?.enrollments || 0,
      });
      setTitle(loadedTitle);
      setDescription(loadedDesc);
      setPrice(loadedPrice);
      setModules(hydratedModules);

      initialSnapshotRef.current = serializeDraft(
        loadedTitle,
        loadedDesc,
        loadedPrice,
        hydratedModules
      );
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to load course for editing.');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  // Revoke object URL on change/unmount to avoid leaking memory
  useEffect(() => {
    return () => {
      if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview);
    };
  }, [thumbnailPreview]);

  const currentSnapshot = useMemo(
    () => serializeDraft(title, description, price, modules),
    [title, description, price, modules]
  );

  const hasContentChanges = currentSnapshot !== initialSnapshotRef.current;
	const isDirty = Boolean(thumbnailFile) || hasContentChanges;

  // Local thumbnail selection (no API call until Save Changes)
  const handleFileChange = (e) => {
    setErrorBanner(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorBanner('Only JPEG, PNG, or WEBP images are allowed.');
      return;
    }
    if (file.size > MAX_THUMBNAIL_BYTES) {
      setErrorBanner('Thumbnail image must be 2MB or smaller.');
      return;
    }

    if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview);
    setThumbnailFile(file);
    setThumbnailPreview(URL.createObjectURL(file));
  };

  const handleClearPendingThumbnail = () => {
    if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview);
    setThumbnailFile(null);
    setThumbnailPreview(null);
  };

  // ---------- Local-only Module Operations ----------
  const handleAddModule = () => {
    setModules((prev) => [
      ...prev,
      {
        _key: nextLocalKey('new-m'),
        title: '',
        lessons: [],
      },
    ]);
  };

  const handleUpdateModuleTitle = (modKey, newTitle) => {
    setModules((prev) => prev.map((m) => (m._key === modKey ? { ...m, title: newTitle } : m)));
  };

  const handleMoveModule = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= modules.length) return;
    setModules((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleDeleteModule = (modKey) => {
    setModules((prev) => prev.filter((m) => m._key !== modKey));
  };

  // ---------- Local-only Lesson Operations ----------
  const handleAddLesson = (modKey) => {
    setModules((prev) =>
      prev.map((m) =>
        m._key === modKey
          ? {
              ...m,
              lessons: [
                ...m.lessons,
                {
                  _key: nextLocalKey('new-l'),
                  title: '',
                  content: '',
                  videoUrl: '',
                },
              ],
            }
          : m
      )
    );
  };

  const handleUpdateLesson = (modKey, lessonKey, field, value) => {
    setModules((prev) =>
      prev.map((m) =>
        m._key === modKey
          ? {
              ...m,
              lessons: m.lessons.map((l) =>
                l._key === lessonKey ? { ...l, [field]: value } : l
              ),
            }
          : m
      )
    );
  };

  const handleMoveLesson = (modKey, lessonIndex, direction) => {
    setModules((prev) =>
      prev.map((m) => {
        if (m._key !== modKey) return m;
        const target = lessonIndex + direction;
        if (target < 0 || target >= m.lessons.length) return m;
        const nextLessons = [...m.lessons];
        [nextLessons[lessonIndex], nextLessons[target]] = [
          nextLessons[target],
          nextLessons[lessonIndex],
        ];
        return { ...m, lessons: nextLessons };
      })
    );
  };

  const handleDeleteLesson = (modKey, lessonKey) => {
    setModules((prev) =>
      prev.map((m) =>
        m._key === modKey
          ? { ...m, lessons: m.lessons.filter((l) => l._key !== lessonKey) }
          : m
      )
    );
  };

  // Cancel & return to course dashboard
  const handleCancel = () => {
    if (isDirty) {
      const confirmed = window.confirm('You have unsaved changes. Discard them and go back?');
      if (!confirmed) return;
    }
    navigate(`/instructor/courses/${courseId}`);
  };

  // Single atomic save for metadata, modules, lessons, and optional thumbnail
  const handleSaveAll = async (e) => {
    e.preventDefault();
    setErrorBanner(null);

    if (title.trim().length < 5) {
      setErrorBanner('Course title must be at least 5 characters long.');
      return;
    }
    if (description.trim().length < 20) {
      setErrorBanner('Course description must be at least 20 characters long.');
      return;
    }

    const numericPrice = Number(price);
    if (isNaN(numericPrice) || numericPrice < 0) {
      setErrorBanner('Price must be 0 or a positive number.');
      return;
    }

    for (const mod of modules) {
      if (mod.title.trim().length < 2) {
        setErrorBanner('Every module must have a title of at least 2 characters.');
        return;
      }
      for (const lesson of mod.lessons) {
        if (lesson.title.trim().length < 2) {
          setErrorBanner('Every lesson must have a title of at least 2 characters.');
          return;
        }
      }
    }

    const totalLessons = modules.reduce((sum, m) => sum + m.lessons.length, 0);
    if (courseMeta?.isPublished && (modules.length === 0 || totalLessons === 0)) {
      setErrorBanner(
        'Cannot leave a published course empty. Keep at least one module and one lesson.'
      );
      return;
    }

    // Strip local _key fields; omit id for brand-new items so the server creates them
    const payload = {
      title: title.trim(),
      description: description.trim(),
      price: numericPrice,
      modules: modules.map((m) => ({
        ...(m.id ? { id: m.id } : {}),
        title: m.title.trim(),
        lessons: m.lessons.map((l) => ({
          ...(l.id ? { id: l.id } : {}),
          title: l.title.trim(),
          content: l.content.trim() || null,
          videoUrl: l.videoUrl.trim() || null,
        })),
      })),
    };

    setSaving(true);
    try {
			// Only run the full content save if metadata/modules/lessons actually changed
			if (hasContentChanges) {
				await api.put(`/courses/${courseId}/full`, payload);
			}

      // Upload new thumbnail only if a new image file was selected
      let thumbWarning = null;
      if (thumbnailFile) {
        try {
          const formData = new FormData();
          formData.append('thumbnail', thumbnailFile);
          await api.patch(`/courses/${courseId}/thumbnail`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
        } catch (uploadErr) {
          thumbWarning =
            uploadErr.response?.data?.message ||
						(hasContentChanges
            	? 'Course content saved, but the new thumbnail failed to upload.'
							: 'Failed to upload the new thumbnail.');
        }
      }

      if (thumbWarning) {
        // Stay on page with updated snapshot so user sees what succeeded vs failed
        setErrorBanner(thumbWarning);
        handleClearPendingThumbnail();
				if (hasContentChanges) await loadCourse();
        return;
      }

      const successMessage = 
				hasContentChanges && courseMeta?.isPublished
					? 'All changes saved. Enrolled students have been notified.'
					: thumbnailFile && !hasContentChanges
					? 'Course thumbnail updated.'
					: 'All draft changes saved.';

      navigate(`/instructor/courses/${courseId}`, {
        replace: true,
        state: { successMessage },
      });
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl space-y-4 animate-pulse">
        <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
        <div className="h-72 bg-slate-100 dark:bg-slate-800 rounded-2xl" />
      </div>
    );
  }

  if (!courseMeta) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
        <AlertCircle className="w-8 h-8 text-rose-500 mx-auto mb-2" />
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {errorBanner || 'Course not found.'}
        </p>
        <Link
          to="/instructor/dashboard"
          className="text-indigo-600 dark:text-indigo-400 text-xs font-semibold mt-3 inline-block hover:underline"
        >
          &larr; Back to Dashboard
        </Link>
      </div>
    );
  }

  const isStructureLocked = courseMeta.enrollmentCount > 0;
  const totalLessons = modules.reduce((sum, m) => sum + m.lessons.length, 0);
  const displayThumb = thumbnailPreview || courseMeta.thumbnailUrl;

  return (
    <form onSubmit={handleSaveAll} className="max-w-4xl space-y-6 pb-24">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={handleCancel}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Course Dashboard</span>
          </button>
          <div className="flex items-center gap-2.5 pt-1">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Modify Course</h1>
            <span
              className={`text-xs px-2.5 py-0.5 rounded-md font-semibold border ${
                courseMeta.isPublished
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
              }`}
            >
              {courseMeta.isPublished ? 'Published' : 'Draft'}
            </span>
            {isDirty && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                Unsaved changes
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {errorBanner && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 rounded-xl text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button type="button" onClick={() => setErrorBanner(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Course Details & Thumbnail Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-5">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">Course Details</h2>

        <div className="flex flex-col sm:flex-row gap-6 items-start">
          {/* Thumbnail Picker */}
          <div className="w-full sm:w-56 shrink-0 space-y-2">
            <div className="relative h-36 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center">
              {displayThumb ? (
                <img src={displayThumb} alt={title} className="w-full h-full object-cover" />
              ) : (
                <span className="text-xs text-slate-400">No Thumbnail</span>
              )}
              {thumbnailFile && (
                <button
                  type="button"
                  onClick={handleClearPendingThumbnail}
                  title="Revert selected image"
                  className="absolute top-2 right-2 p-1 bg-slate-900/80 text-white rounded-md hover:bg-rose-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{thumbnailFile ? 'Change Selected Image' : 'Select New Thumbnail'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          {/* Metadata Inputs */}
          <div className="flex-1 w-full space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Course Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Description *
              </label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Price (NGN ₦)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-44 px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Curriculum Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Curriculum ({modules.length} module(s), {totalLessons} lesson(s))
          </h2>

          {!isStructureLocked && (
            <button
              type="button"
              onClick={handleAddModule}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold rounded-xl hover:opacity-90 transition cursor-pointer self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Add Module</span>
            </button>
          )}
        </div>

        {isStructureLocked && (
          <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5 leading-relaxed">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Curriculum structure is locked</strong> because {courseMeta.enrollmentCount}{' '}
              {courseMeta.enrollmentCount === 1 ? 'student is' : 'students are'} enrolled. Adding,
              removing, and reordering modules or lessons are disabled, but you can still edit
              titles, video links, and lecture notes.
            </span>
          </div>
        )}

        {modules.length === 0 ? (
          <div className="text-center py-10 bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl text-xs text-slate-500">
            No modules yet. Click <strong>Add Module</strong> to start building.
          </div>
        ) : (
          <div className="space-y-4">
            {modules.map((mod, modIndex) => {
              const isLastModuleInPublished = courseMeta.isPublished && modules.length <= 1;

              return (
                <div
                  key={mod._key}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
                >
                  {/* Module Title + Reorder/Delete Controls */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span className="text-xs font-bold text-slate-400 shrink-0">
                        M{modIndex + 1}
                      </span>
                      <input
                        type="text"
                        required
                        value={mod.title}
                        onChange={(e) => handleUpdateModuleTitle(mod._key, e.target.value)}
                        placeholder={`Module ${modIndex + 1} title *`}
                        className="flex-1 px-3 py-1.5 text-sm font-semibold bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    {!isStructureLocked && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={modIndex === 0}
                          onClick={() => handleMoveModule(modIndex, -1)}
                          title="Move module up"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={modIndex === modules.length - 1}
                          onClick={() => handleMoveModule(modIndex, 1)}
                          title="Move module down"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={isLastModuleInPublished}
                          title={
                            isLastModuleInPublished
                              ? 'Cannot remove the last module of a published course'
                              : 'Remove module'
                          }
                          onClick={() => handleDeleteModule(mod._key)}
                          className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Lessons inside Module */}
                  <div className="space-y-3 pl-4 border-l-2 border-slate-200 dark:border-slate-800">
                    {mod.lessons.map((lesson, lessonIndex) => {
                      const isLastLessonInPublished = courseMeta.isPublished && totalLessons <= 1;

                      return (
                        <div
                          key={lesson._key}
                          className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              Lesson {lessonIndex + 1} {!lesson.id && '(New)'}
                            </span>

                            {!isStructureLocked && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={lessonIndex === 0}
                                  onClick={() => handleMoveLesson(mod._key, lessonIndex, -1)}
                                  title="Move lesson up"
                                  className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={lessonIndex === mod.lessons.length - 1}
                                  onClick={() => handleMoveLesson(mod._key, lessonIndex, 1)}
                                  title="Move lesson down"
                                  className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isLastLessonInPublished}
                                  title={
                                    isLastLessonInPublished
                                      ? 'Cannot remove the last lesson of a published course'
                                      : 'Remove lesson'
                                  }
                                  onClick={() => handleDeleteLesson(mod._key, lesson._key)}
                                  className="p-1 rounded-md border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              type="text"
                              required
                              value={lesson.title}
                              onChange={(e) =>
                                handleUpdateLesson(mod._key, lesson._key, 'title', e.target.value)
                              }
                              placeholder="Lesson title *"
                              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            <input
                              type="url"
                              value={lesson.videoUrl}
                              onChange={(e) =>
                                handleUpdateLesson(
                                  mod._key,
                                  lesson._key,
                                  'videoUrl',
                                  e.target.value
                                )
                              }
                              placeholder="Video URL (optional, https://...)"
                              className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          </div>

                          <textarea
                            rows={2}
                            value={lesson.content}
                            onChange={(e) =>
                              handleUpdateLesson(mod._key, lesson._key, 'content', e.target.value)
                            }
                            placeholder="Written lecture notes (optional)"
                            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>
                      );
                    })}

                    {!isStructureLocked && (
                      <button
                        type="button"
                        onClick={() => handleAddLesson(mod._key)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold rounded-lg transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Lesson</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sticky Single Save Bar */}
      <div className="sticky bottom-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {courseMeta.isPublished
						? thumbnailFile && !hasContentChanges
							? 'Thumbnail updates do not notify enrolled students.'
							: 'Saving content changes sends one update notification to enrolled students.'
						: 'All changes are saved atomically when you click Save Changes.'}
        </p>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCancel}
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={saving || !isDirty}
            className="inline-flex items-center gap-1.5 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold rounded-xl transition cursor-pointer disabled:cursor-not-allowed"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>
    </form>
  );
};

export default EditCourse;