import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api.js';
import { formatCurrency } from '../utils/formatters.js';
import {
  Upload,
  Plus,
  CheckCircle,
  AlertCircle,
  Layers,
  FileText,
  Rocket,
  Save,
  X,
} from 'lucide-react';

const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024; // 2MB (matches Multer limit on server)

const CreateCourse = () => {
  const navigate = useNavigate();

  // Stage 1: Course Metadata & Thumbnail State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('0');
  const [thumbnailFile, setThumbnailFile] = useState(null);
  const [thumbnailPreview, setThumbnailPreview] = useState(null);
  const [creatingCourse, setCreatingCourse] = useState(false);

  // Stage 2: Created Draft + Modules/Lessons State
  const [createdCourse, setCreatedCourse] = useState(null);
  const [modules, setModules] = useState([]);
  const [newModuleTitle, setNewModuleTitle] = useState('');
  const [addingModule, setAddingModule] = useState(false);

  // Track inline lesson form state keyed by moduleId
  const [lessonForms, setLessonForms] = useState({});
  const [addingLessonModuleId, setAddingLessonModuleId] = useState(null);
  const [publishing, setPublishing] = useState(false);

  const [errorBanner, setErrorBanner] = useState(null);
  const [successBanner, setSuccessBanner] = useState(null);

  // Handle thumbnail selection with client-side Multer boundary checks
  const handleFileChange = (e) => {
    setErrorBanner(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorBanner('Invalid file type. Only JPEG, PNG, or WEBP images are allowed.');
      return;
    }

    if (file.size > MAX_THUMBNAIL_BYTES) {
      setErrorBanner('Thumbnail image must be 2MB or smaller.');
      return;
    }

    setThumbnailFile(file);
    setThumbnailPreview(URL.createObjectURL(file));
  };

  const clearThumbnail = () => {
    setThumbnailFile(null);
    if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview);
    setThumbnailPreview(null);
  };

  // Stage 1 Submit: Create Draft + Upload Thumbnail
  const handleCreateCourse = async (e) => {
    e.preventDefault();
    setErrorBanner(null);
    setSuccessBanner(null);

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
      setErrorBanner('Course price must be 0 or a positive amount.');
      return;
    }

    setCreatingCourse(true);

    try {
      // 1. Create the course draft
      const courseRes = await api.post('/courses', {
        title: title.trim(),
        description: description.trim(),
        price: numericPrice,
      });

      let course = courseRes.data.data.course;

      // 2. Upload thumbnail if selected (preserve draft even if upload fails)
      if (thumbnailFile) {
        try {
          const formData = new FormData();
          formData.append('thumbnail', thumbnailFile);

          const thumbRes = await api.patch(`/courses/${course.id}/thumbnail`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
          course = { ...course, thumbnailUrl: thumbRes.data.data.course.thumbnailUrl };
        } catch (uploadErr) {
          setErrorBanner(
            uploadErr.response?.data?.message ||
              'Draft created, but thumbnail upload failed. You can still build modules below.'
          );
        }
      }

      setCreatedCourse(course);
      setSuccessBanner('Course draft created! Add at least 1 module and 1 lesson to publish.');
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to create course.');
    } finally {
      setCreatingCourse(false);
    }
  };

  // Stage 2: Add Module
  const handleAddModule = async (e) => {
    e.preventDefault();
    if (!newModuleTitle.trim() || !createdCourse) return;

    setErrorBanner(null);
    setAddingModule(true);

    try {
      const orderIndex = modules.length + 1;
      const res = await api.post(`/courses/${createdCourse.id}/modules`, {
        title: newModuleTitle.trim(),
        orderIndex,
      });

      const createdMod = { ...res.data.data.module, lessons: [] };
      setModules((prev) => [...prev, createdMod]);
      setNewModuleTitle('');
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to add module.');
    } finally {
      setAddingModule(false);
    }
  };

  // Update inline lesson input for a specific module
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

  // Stage 2: Add Lesson to a Module
  const handleAddLesson = async (e, moduleId) => {
    e.preventDefault();
    const form = lessonForms[moduleId];
    if (!form?.title?.trim()) return;

    setErrorBanner(null);
    setAddingLessonModuleId(moduleId);

    try {
      const targetModule = modules.find((m) => m.id === moduleId);
      const orderIndex = (targetModule?.lessons?.length || 0) + 1;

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

      // Reset inline form for that module
      setLessonForms((prev) => ({
        ...prev,
        [moduleId]: { title: '', content: '', videoUrl: '' },
      }));
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to add lesson.');
    } finally {
      setAddingLessonModuleId(null);
    }
  };

  // Stage 2: Publish Course
  const handlePublishCourse = async () => {
    if (!createdCourse) return;
    setErrorBanner(null);
    setPublishing(true);

    try {
      await api.patch(`/courses/${createdCourse.id}/publish`, {});
      navigate('/instructor/dashboard');
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to publish course.');
    } finally {
      setPublishing(false);
    }
  };

  const totalLessons = modules.reduce((sum, m) => sum + (m.lessons?.length || 0), 0);
  const canPublish = modules.length > 0 && totalLessons > 0;

  return (
    <div className="max-w-3xl space-y-6">
      {/* Header & Step Indicator */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Create New Course
        </h1>
        <div className="flex items-center gap-3 mt-3 text-xs font-semibold">
          <span
            className={`px-3 py-1 rounded-full ${
              !createdCourse
                ? 'bg-indigo-600 text-white'
                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
            }`}
          >
            1. Course Details
          </span>
          <span className="text-slate-400">&rarr;</span>
          <span
            className={`px-3 py-1 rounded-full ${
              createdCourse
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            2. Curriculum & Publish
          </span>
        </div>
      </div>

      {/* Banners */}
      {successBanner && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 rounded-xl text-sm flex items-center gap-2">
          <CheckCircle className="w-5 h-5 shrink-0" />
          <span>{successBanner}</span>
        </div>
      )}

      {errorBanner && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 rounded-xl text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button onClick={() => setErrorBanner(null)} className="p-1 hover:opacity-75 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================================================= */}
      {/* STAGE 1: COURSE METADATA & THUMBNAIL              */}
      {/* ================================================= */}
      {!createdCourse ? (
        <form
          onSubmit={handleCreateCourse}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xs space-y-5"
        >
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
              Course Title * <span className="text-slate-400 font-normal lowercase">(min 5 chars)</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Backend Engineering with Node.js & PostgreSQL"
              className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
              Description * <span className="text-slate-400 font-normal lowercase">(min 20 chars)</span>
            </label>
            <textarea
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what students will learn and build in this course..."
              className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
              Price (NGN ₦) <span className="text-slate-400 font-normal lowercase">(0 = Free)</span>
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full sm:w-56 px-3.5 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Thumbnail Uploader */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
              Course Thumbnail <span className="text-slate-400 font-normal lowercase">(optional, max 2MB)</span>
            </label>

            {thumbnailPreview ? (
              <div className="relative w-full max-w-sm rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                <img
                  src={thumbnailPreview}
                  alt="Thumbnail preview"
                  className="w-full h-44 object-cover"
                />
                <button
                  type="button"
                  onClick={clearThumbnail}
                  className="absolute top-2 right-2 p-1.5 bg-slate-900/80 text-white rounded-lg hover:bg-rose-600 transition cursor-pointer"
                  aria-label="Remove thumbnail"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center w-full h-36 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                <Upload className="w-6 h-6 text-slate-400 mb-2" />
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Click to upload JPEG, PNG, or WEBP
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={creatingCourse}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold rounded-xl transition shadow-xs cursor-pointer"
            >
              {creatingCourse ? 'Saving Draft...' : 'Save Draft & Continue →'}
            </button>
          </div>
        </form>
      ) : (
        /* ================================================= */
        /* STAGE 2: ADD MODULES, LESSONS & PUBLISH           */
        /* ================================================= */
        <div className="space-y-6">
          {/* Draft Summary Banner */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {createdCourse.thumbnailUrl && (
                <img
                  src={createdCourse.thumbnailUrl}
                  alt={createdCourse.title}
                  className="w-20 h-14 object-cover rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                    {createdCourse.title}
                  </h2>
                  <span className="text-[10px] px-2 py-0.5 rounded-md font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    Draft
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {formatCurrency(createdCourse.price, { zeroAsFree: true })} • {modules.length} module(s) • {totalLessons} lesson(s)
                </p>
              </div>
            </div>
          </div>

          {/* Add Module Form */}
          <form
            onSubmit={handleAddModule}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              required
              value={newModuleTitle}
              onChange={(e) => setNewModuleTitle(e.target.value)}
              placeholder={`Module ${modules.length + 1} title (e.g., Getting Started)`}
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

          {/* Modules List & Inline Lesson Forms */}
          <div className="space-y-4">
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

                  {/* Existing Lessons in this Module */}
                  {mod.lessons?.length > 0 && (
                    <div className="space-y-1.5 pl-4 border-l-2 border-slate-200 dark:border-slate-800">
                      {mod.lessons.map((lesson) => (
                        <div
                          key={lesson.id}
                          className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 py-1"
                        >
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-medium">
                            Lesson {lesson.orderIndex}: {lesson.title}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add Lesson Inline Form */}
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
                </div>
              );
            })}
          </div>

          {/* Publish / Save Footer */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {canPublish
                ? 'Ready to publish! Published courses appear immediately in the student catalog.'
                : 'Add at least 1 module and 1 lesson to enable publishing.'}
            </p>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/instructor/dashboard')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold rounded-xl transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Save as Draft</span>
              </button>

              <button
                type="button"
                disabled={!canPublish || publishing}
                onClick={handlePublishCourse}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold rounded-xl transition cursor-pointer disabled:cursor-not-allowed"
              >
                <Rocket className="w-4 h-4" />
                <span>{publishing ? 'Publishing...' : 'Publish Course'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CreateCourse;