import { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../services/api.js';
import { formatCurrency } from '../utils/formatters.js';
import {
  ArrowLeft,
  Upload,
  Save,
  Rocket,
  Plus,
  Layers,
  FileText,
  CheckCircle,
  AlertCircle,
  Eye,
  X,
  Video,
  Lock,
  Pencil,
} from 'lucide-react';

const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024; // 2MB

const ManageCourse = () => {
  const { id: courseId } = useParams();

  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);

  // Course metadata form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('0');
  const [savingMeta, setSavingMeta] = useState(false);

  // Thumbnail upload state
  const [uploadingThumb, setUploadingThumb] = useState(false);

  // Curriculum state
  const [modules, setModules] = useState([]);
  const [newModuleTitle, setNewModuleTitle] = useState('');
  const [addingModule, setAddingModule] = useState(false);
  const [lessonForms, setLessonForms] = useState({});
  const [addingLessonModuleId, setAddingLessonModuleId] = useState(null);

  // Inline lesson edit state
  const [editingLessonId, setEditingLessonId] = useState(null);
  const [editLessonForm, setEditLessonForm] = useState({
    title: '',
    content: '',
    videoUrl: '',
  });
  const [savingLesson, setSavingLesson] = useState(false);

  // Publish / Unpublish modal state
  const [publishing, setPublishing] = useState(false);
  const [showUnpublishModal, setShowUnpublishModal] = useState(false);

  const [errorBanner, setErrorBanner] = useState(null);
  const [successBanner, setSuccessBanner] = useState(null);

  const loadCourse = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);

    try {
      const res = await api.get(`/courses/${courseId}`);
      const c = res.data.data.course;
      setCourse(c);
      setTitle(c.title || '');
      setDescription(c.description || '');
      setPrice(String(c.price ?? 0));
      setModules(c.modules || []);
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to load course details.');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  // Save metadata updates (notifies enrolled students if published)
  const handleUpdateMetadata = async (e) => {
    e.preventDefault();
    setErrorBanner(null);
    setSuccessBanner(null);

    if (title.trim().length < 5) {
      setErrorBanner('Course title must be at least 5 characters.');
      return;
    }
    if (description.trim().length < 20) {
      setErrorBanner('Course description must be at least 20 characters.');
      return;
    }

    const numericPrice = Number(price);
    if (isNaN(numericPrice) || numericPrice < 0) {
      setErrorBanner('Price must be 0 or a positive number.');
      return;
    }

    setSavingMeta(true);
    try {
      const res = await api.put(`/courses/${courseId}`, {
        title: title.trim(),
        description: description.trim(),
        price: numericPrice,
      });

      const updated = res.data.data.course;
      setCourse((prev) => ({ ...prev, ...updated }));
      setSuccessBanner(
        updated.isPublished
          ? 'Course updated. Enrolled students have been notified.'
          : 'Draft details saved.'
      );
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to update course.');
    } finally {
      setSavingMeta(false);
    }
  };

  // Upload or replace thumbnail
  const handleThumbnailUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorBanner(null);
    setSuccessBanner(null);

    if (!file.type.startsWith('image/')) {
      setErrorBanner('Only JPEG, PNG, or WEBP images are allowed.');
      return;
    }
    if (file.size > MAX_THUMBNAIL_BYTES) {
      setErrorBanner('Thumbnail image must be 2MB or smaller.');
      return;
    }

    setUploadingThumb(true);
    try {
      const formData = new FormData();
      formData.append('thumbnail', file);

      const res = await api.patch(`/courses/${courseId}/thumbnail`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setCourse((prev) => ({
        ...prev,
        thumbnailUrl: res.data.data.course.thumbnailUrl,
      }));
      setSuccessBanner('Course thumbnail updated.');
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Thumbnail upload failed.');
    } finally {
      setUploadingThumb(false);
    }
  };

  // Toggle Publish <-> Draft
  const handleTogglePublish = async () => {
    setErrorBanner(null);
    setSuccessBanner(null);
    setPublishing(true);

    try {
      const res = await api.patch(`/courses/${courseId}/publish`, {});
      const updated = res.data.data.course;
      setCourse((prev) => ({ ...prev, isPublished: updated.isPublished }));
      setSuccessBanner(
        updated.isPublished
          ? 'Course is now published and visible in the catalog.'
          : 'Course moved back to Draft. Enrolled students have been notified.'
      );
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to change publication status.');
    } finally {
      setPublishing(false);
      setShowUnpublishModal(false);
    }
  };

  // Add Module (only available when structure is unlocked)
  const handleAddModule = async (e) => {
    e.preventDefault();
    if (!newModuleTitle.trim()) return;

    setErrorBanner(null);
    setSuccessBanner(null);
    setAddingModule(true);

    try {
      const orderIndex = modules.length + 1;
      const res = await api.post(`/courses/${courseId}/modules`, {
        title: newModuleTitle.trim(),
        orderIndex,
      });

      const createdMod = { ...res.data.data.module, lessons: [] };
      setModules((prev) => [...prev, createdMod]);
      setNewModuleTitle('');
      setSuccessBanner('Module added to course.');
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to add module.');
    } finally {
      setAddingModule(false);
    }
  };

  const updateLessonForm = (moduleId, field, value) => {
    setLessonForms((prev) => ({
      ...prev,
      [moduleId]: {
        title: '',
        content: '',
        videoUrl: '',
        ...prev[moduleId],
        [field]: value,
      },
    }));
  };

  // Add Lesson to Module (only available when structure is unlocked)
  const handleAddLesson = async (e, moduleId) => {
    e.preventDefault();
    const form = lessonForms[moduleId];
    if (!form?.title?.trim()) return;

    setErrorBanner(null);
    setSuccessBanner(null);
    setAddingLessonModuleId(moduleId);

    try {
      const targetMod = modules.find((m) => m.id === moduleId);
      const orderIndex = (targetMod?.lessons?.length || 0) + 1;

      const res = await api.post(`/modules/${moduleId}/lessons`, {
        title: form.title.trim(),
        content: form.content?.trim() || undefined,
        videoUrl: form.videoUrl?.trim() || undefined,
        orderIndex,
      });

      const newLesson = res.data.data.lesson;
      setModules((prev) =>
        prev.map((m) =>
          m.id === moduleId ? { ...m, lessons: [...(m.lessons || []), newLesson] } : m
        )
      );
      setLessonForms((prev) => ({
        ...prev,
        [moduleId]: { title: '', content: '', videoUrl: '' },
      }));
      setSuccessBanner('Lesson added to module.');
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to add lesson.');
    } finally {
      setAddingLessonModuleId(null);
    }
  };

  // Open inline editor for an existing lesson
  const startEditingLesson = (lesson) => {
    setErrorBanner(null);
    setSuccessBanner(null);
    setEditingLessonId(lesson.id);
    setEditLessonForm({
      title: lesson.title || '',
      content: lesson.content || '',
      videoUrl: lesson.videoUrl || '',
    });
  };

  const cancelEditingLesson = () => {
    setEditingLessonId(null);
    setEditLessonForm({ title: '', content: '', videoUrl: '' });
  };

  // Save edited lesson content (PUT /api/v1/lessons/:lessonId)
  const handleSaveLessonEdit = async (e, moduleId, lessonId) => {
    e.preventDefault();
    setErrorBanner(null);
    setSuccessBanner(null);

    if (editLessonForm.title.trim().length < 2) {
      setErrorBanner('Lesson title must be at least 2 characters.');
      return;
    }

    setSavingLesson(true);
    try {
      const res = await api.put(`/lessons/${lessonId}`, {
        title: editLessonForm.title.trim(),
        content: editLessonForm.content.trim() || null,
        videoUrl: editLessonForm.videoUrl.trim() || null,
      });

      const updatedLesson = res.data.data.lesson;
      setModules((prev) =>
        prev.map((m) =>
          m.id === moduleId
            ? {
                ...m,
                lessons: m.lessons.map((l) => (l.id === lessonId ? updatedLesson : l)),
              }
            : m
        )
      );
      cancelEditingLesson();
      setSuccessBanner(
        course?.isPublished
          ? 'Lesson updated. Enrolled students have been notified.'
          : 'Lesson updated.'
      );
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to update lesson.');
    } finally {
      setSavingLesson(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse max-w-4xl">
        <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
        <div className="h-64 bg-slate-100 dark:bg-slate-800 rounded-2xl" />
      </div>
    );
  }

  if (!course) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">Course not found.</p>
        <Link
          to="/instructor/dashboard"
          className="text-indigo-600 dark:text-indigo-400 text-xs font-semibold mt-2 inline-block hover:underline"
        >
          &larr; Back to Dashboard
        </Link>
      </div>
    );
  }

  const enrollmentCount = course._count?.enrollments || 0;
  const isStructureLocked = enrollmentCount > 0;
  const totalLessons = modules.reduce((sum, m) => sum + (m.lessons?.length || 0), 0);
  const canPublish = modules.length > 0 && totalLessons > 0;

  return (
    <div className="max-w-4xl space-y-6">
      {/* Top Breadcrumb + Status + Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/instructor/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </Link>
          <div className="flex items-center gap-2.5 pt-1">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Manage Course
            </h1>
            <span
              className={`text-xs px-2.5 py-0.5 rounded-md font-semibold border ${
                course.isPublished
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                  : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
              }`}
            >
              {course.isPublished ? 'Published' : 'Draft'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to={`/courses/${course.id}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold rounded-xl transition"
          >
            <Eye className="w-4 h-4" />
            <span>Preview</span>
          </Link>

          <button
            type="button"
            disabled={publishing || (!course.isPublished && !canPublish)}
            onClick={() => {
              if (course.isPublished) {
                setShowUnpublishModal(true);
              } else {
                handleTogglePublish();
              }
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              course.isPublished
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            <Rocket className="w-4 h-4" />
            <span>
              {publishing
                ? 'Updating...'
                : course.isPublished
                ? 'Unpublish to Draft'
                : 'Publish Course'}
            </span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {successBanner && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 rounded-xl text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-5 h-5 shrink-0" />
            <span>{successBanner}</span>
          </div>
          <button onClick={() => setSuccessBanner(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorBanner && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 rounded-xl text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button onClick={() => setErrorBanner(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Course Details & Thumbnail Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row gap-6 items-start">
          {/* Thumbnail Box */}
          <div className="w-full sm:w-56 shrink-0 space-y-2">
            <div className="h-36 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center">
              {course.thumbnailUrl ? (
                <img
                  src={course.thumbnailUrl}
                  alt={course.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xs text-slate-400">No Thumbnail</span>
              )}
            </div>
            <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploadingThumb ? 'Uploading...' : 'Change Thumbnail'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingThumb}
                onChange={handleThumbnailUpload}
                className="hidden"
              />
            </label>
          </div>

          {/* Metadata Edit Form */}
          <form onSubmit={handleUpdateMetadata} className="flex-1 w-full space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Course Title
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
                Description
              </label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                  Price (NGN ₦) — Current: {formatCurrency(course.price, { zeroAsFree: true })}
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

              <button
                type="submit"
                disabled={savingMeta}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{savingMeta ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Curriculum Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Curriculum ({modules.length} module(s), {totalLessons} lesson(s))
          </h2>
          {!course.isPublished && !canPublish && (
            <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
              Add at least 1 module and 1 lesson to publish
            </span>
          )}
        </div>

        {/* Structural Lock Notice (shown once enrollments > 0) */}
        {isStructureLocked ? (
          <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5 leading-relaxed">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Curriculum structure is locked</strong> because {enrollmentCount}{' '}
              {enrollmentCount === 1 ? 'student is' : 'students are'} enrolled. Adding new modules or
              lessons is disabled to preserve student progress and certificates, but you can still edit
              existing course details and lesson content below.
            </span>
          </div>
        ) : (
          /* Add Module Bar (only shown when no students are enrolled) */
          <form
            onSubmit={handleAddModule}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              required
              value={newModuleTitle}
              onChange={(e) => setNewModuleTitle(e.target.value)}
              placeholder={`New Module #${modules.length + 1} title...`}
              className="flex-1 px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={addingModule}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold rounded-xl hover:opacity-90 transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{addingModule ? 'Adding...' : 'Add Module'}</span>
            </button>
          </form>
        )}

        {/* Modules List */}
        {modules.map((mod) => {
          const lForm = lessonForms[mod.id] || { title: '', content: '', videoUrl: '' };
          return (
            <div
              key={mod.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>
                  Module {mod.orderIndex}: {mod.title}
                </span>
              </div>

              {/* Existing Lessons with Inline Editing */}
              {mod.lessons?.length > 0 && (
                <div className="space-y-3 pl-4 border-l-2 border-slate-200 dark:border-slate-800">
                  {mod.lessons.map((lesson) =>
                    editingLessonId === lesson.id ? (
                      <form
                        key={lesson.id}
                        onSubmit={(e) => handleSaveLessonEdit(e, mod.id, lesson.id)}
                        className="p-4 bg-indigo-50/40 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-xl space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                            Editing Lesson {lesson.orderIndex}
                          </p>
                          <button
                            type="button"
                            onClick={cancelEditingLesson}
                            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            required
                            value={editLessonForm.title}
                            onChange={(e) =>
                              setEditLessonForm((prev) => ({ ...prev, title: e.target.value }))
                            }
                            placeholder="Lesson title *"
                            className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                          <input
                            type="url"
                            value={editLessonForm.videoUrl}
                            onChange={(e) =>
                              setEditLessonForm((prev) => ({ ...prev, videoUrl: e.target.value }))
                            }
                            placeholder="Video URL (optional, https://...)"
                            className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        <textarea
                          rows={3}
                          value={editLessonForm.content}
                          onChange={(e) =>
                            setEditLessonForm((prev) => ({ ...prev, content: e.target.value }))
                          }
                          placeholder="Written lecture notes (optional)"
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />

                        <div className="flex items-center gap-2 justify-end">
                          <button
                            type="button"
                            onClick={cancelEditingLesson}
                            disabled={savingLesson}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingLesson}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{savingLesson ? 'Saving...' : 'Save Lesson'}</span>
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div
                        key={lesson.id}
                        className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 py-1.5 gap-3"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-medium truncate">
                            Lesson {lesson.orderIndex}: {lesson.title}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          {lesson.videoUrl && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400">
                              <Video className="w-3 h-3" />
                              Video
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => startEditingLesson(lesson)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}

              {/* Add Lesson Form (hidden once students are enrolled) */}
              {!isStructureLocked && (
                <form
                  onSubmit={(e) => handleAddLesson(e, mod.id)}
                  className="p-4 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3"
                >
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Add Lesson #{(mod.lessons?.length || 0) + 1}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={lForm.title}
                      onChange={(e) => updateLessonForm(mod.id, 'title', e.target.value)}
                      placeholder="Lesson title *"
                      className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <input
                      type="url"
                      value={lForm.videoUrl}
                      onChange={(e) => updateLessonForm(mod.id, 'videoUrl', e.target.value)}
                      placeholder="Video URL (optional, https://...)"
                      className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={lForm.content}
                    onChange={(e) => updateLessonForm(mod.id, 'content', e.target.value)}
                    placeholder="Written lecture notes (optional)"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={addingLessonModuleId === mod.id}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {addingLessonModuleId === mod.id ? 'Adding Lesson...' : 'Add Lesson'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          );
        })}
      </div>

      {/* Unpublish Confirmation Modal */}
      {showUnpublishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Unpublish Course?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowUnpublishModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Are you sure you want to unpublish{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                "{course.title}"
              </span>
              ? It will be hidden from the public catalog and new students will not be able to enroll.
            </p>

            {enrollmentCount > 0 && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                <strong>Note:</strong> {enrollmentCount} enrolled{' '}
                {enrollmentCount === 1 ? 'student' : 'students'} who already purchased this course
                will still have access to its content and will be notified of this change (though new
                certificates cannot be issued while unpublished).
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowUnpublishModal(false)}
                disabled={publishing}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleTogglePublish}
                disabled={publishing}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-amber-400 text-white transition cursor-pointer"
              >
                {publishing ? 'Unpublishing...' : 'Confirm Unpublish'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ManageCourse;