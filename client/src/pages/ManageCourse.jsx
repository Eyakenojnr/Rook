import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import api from '../services/api.js';
import RookIcon from '../components/RookIcon.jsx';
import { formatCurrency } from '../utils/formatters.js';
import {
  ArrowLeft,
  Eye,
  Pencil,
  Trash2,
  Rocket,
  Users,
  Clock,
  Award,
  Layers,
  FileText,
  Video,
  Lock,
  AlertCircle,
  CheckCircle,
  X,
} from 'lucide-react';

const ManageCourse = () => {
  const { id: courseId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState(null);
  const [successBanner, setSuccessBanner] = useState(location.state?.successMessage || null);

  // Confirmation modal state: 'unpublish' | 'deleteCourse' | null
  const [confirmType, setConfirmType] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const loadCourse = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);

    try {
      const res = await api.get(`/courses/${courseId}`);
      setCourse(res.data.data.course);
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to load course dashboard.');
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  // Clear router flash state so refreshing doesn't re-show the banner
  useEffect(() => {
    if (location.state?.successMessage) {
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  // Publish course directly (draft -> published)
  const handlePublish = async () => {
    setErrorBanner(null);
    setSuccessBanner(null);
    setActionLoading(true);

    try {
      const res = await api.patch(`/courses/${courseId}/publish`, {});
      const updated = res.data.data.course;
      setCourse((prev) => ({ ...prev, isPublished: updated.isPublished }));
      setSuccessBanner('Course is now published and live in the catalog.');
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Failed to publish course.');
    } finally {
      setActionLoading(false);
    }
  };

  // Handle confirmed Unpublish or Delete Course actions
  const handleConfirmAction = async () => {
    if (!confirmType) return;
    setErrorBanner(null);
    setSuccessBanner(null);
    setActionLoading(true);

    try {
      if (confirmType === 'unpublish') {
        const res = await api.patch(`/courses/${courseId}/publish`, {});
        const updated = res.data.data.course;
        setCourse((prev) => ({ ...prev, isPublished: updated.isPublished }));
        setSuccessBanner('Course unpublished. Enrolled students have been notified.');
      } else if (confirmType === 'deleteCourse') {
        await api.delete(`/courses/${courseId}`);
        navigate('/instructor/dashboard', { replace: true });
        return;
      }
    } catch (err) {
      setErrorBanner(err.response?.data?.message || 'Action failed. Please try again.');
    } finally {
      setActionLoading(false);
      setConfirmType(null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl space-y-6 animate-pulse">
        <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
        <div className="h-44 bg-slate-100 dark:bg-slate-800 rounded-2xl" />
        <div className="grid grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-24 bg-slate-100 dark:bg-slate-800 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
        <AlertCircle className="w-8 h-8 text-rose-500 mx-auto mb-2" />
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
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

  const modules = course.modules || [];
  const totalLessons = modules.reduce((sum, m) => sum + (m.lessons?.length || 0), 0);
  const stats = course.studentStats || {
    totalEnrolled: course._count?.enrollments || 0,
    inProgressCount: course._count?.enrollments || 0,
    completedCount: 0,
  };
  const paymentCount = course._count?.payments || 0;
  const canPublish = modules.length > 0 && totalLessons > 0;
  const canDeleteCourse = stats.totalEnrolled === 0 && paymentCount === 0;

  return (
    <div className="max-w-5xl space-y-6">
      {/* Top Breadcrumb */}
      <div>
        <Link
          to="/instructor/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </Link>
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

      {/* Course Overview Card + Primary Action Buttons */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col md:flex-row gap-6">
          {/* Thumbnail */}
          <div className="w-full md:w-56 h-36 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
            {course.thumbnailUrl ? (
              <img
                src={course.thumbnailUrl}
                alt={course.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-1 text-slate-400">
                <RookIcon className="w-8 h-8 stroke-[1.5]" />
                <span className="text-[10px] uppercase tracking-wider font-medium">
                  No Thumbnail
                </span>
              </div>
            )}
          </div>

          {/* Info & Action Buttons */}
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-md font-semibold border ${
                    course.isPublished
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                  }`}
                >
                  {course.isPublished ? 'Published' : 'Draft'}
                </span>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {formatCurrency(course.price, { zeroAsFree: true })}
                </span>
                <span className="text-xs text-slate-400">
                  {modules.length} {modules.length === 1 ? 'module' : 'modules'} • {totalLessons}{' '}
                  {totalLessons === 1 ? 'lesson' : 'lessons'}
                </span>
              </div>

              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {course.title}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-3">
                {course.description}
              </p>
            </div>

            {/* Action Bar: Preview | Modify | Publish/Unpublish | Delete */}
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Link
                to={`/courses/${course.id}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold rounded-xl transition"
              >
                <Eye className="w-4 h-4" />
                <span>Preview</span>
              </Link>

              <Link
                to={`/instructor/courses/${course.id}/edit`}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition shadow-xs"
              >
                <Pencil className="w-4 h-4" />
                <span>Modify</span>
              </Link>

              <button
                type="button"
                disabled={actionLoading || (!course.isPublished && !canPublish)}
                title={
                  !course.isPublished && !canPublish
                    ? 'Add at least 1 module and 1 lesson in Modify before publishing'
                    : undefined
                }
                onClick={() => {
                  if (course.isPublished) {
                    setConfirmType('unpublish');
                  } else {
                    handlePublish();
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
                  {actionLoading && !confirmType
                    ? 'Publishing...'
                    : course.isPublished
                    ? 'Unpublish'
                    : 'Publish'}
                </span>
              </button>

              <button
                type="button"
                disabled={!canDeleteCourse || actionLoading}
                title={
                  canDeleteCourse
                    ? 'Permanently delete this course'
                    : 'Cannot delete a course with enrollments or payment records. Unpublish it instead.'
                }
                onClick={() => setConfirmType('deleteCourse')}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold rounded-xl transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Student Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Users className="w-4 h-4 text-indigo-500" />
            <span>Total Enrolled</span>
          </div>
          <p className="text-3xl font-bold text-slate-900 dark:text-white mt-2">
            {stats.totalEnrolled}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Clock className="w-4 h-4 text-amber-500" />
            <span>In Progress</span>
          </div>
          <p className="text-3xl font-bold text-slate-900 dark:text-white mt-2">
            {stats.inProgressCount}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Award className="w-4 h-4 text-emerald-500" />
            <span>Completed</span>
          </div>
          <p className="text-3xl font-bold text-slate-900 dark:text-white mt-2">
            {stats.completedCount}
          </p>
        </div>
      </div>

      {/* Structural Lock Hint */}
      {stats.totalEnrolled > 0 && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2.5">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            Curriculum structure is locked because {stats.totalEnrolled}{' '}
            {stats.totalEnrolled === 1 ? 'student is' : 'students are'} enrolled. You can still use{' '}
            <strong>Modify</strong> to edit course details, module titles, and lesson content.
          </span>
        </div>
      )}

      {/* Read-Only Curriculum Outline */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Curriculum Overview
          </h2>
          <Link
            to={`/instructor/courses/${course.id}/edit`}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            Modify curriculum &rarr;
          </Link>
        </div>

        {modules.length === 0 ? (
          <div className="text-center py-10 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            <Layers className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              This course has no modules yet. Click <strong>Modify</strong> to build the curriculum.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {modules.map((mod) => (
              <div
                key={mod.id}
                className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      Module {mod.orderIndex}: {mod.title}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {mod.lessons?.length || 0} {mod.lessons?.length === 1 ? 'lesson' : 'lessons'}
                  </span>
                </div>

                {mod.lessons?.length > 0 ? (
                  <div className="space-y-1.5 pl-4 border-l-2 border-slate-100 dark:border-slate-800">
                    {mod.lessons.map((lesson) => (
                      <div
                        key={lesson.id}
                        className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 py-1"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">
                            Lesson {lesson.orderIndex}: {lesson.title}
                          </span>
                        </div>
                        {lesson.videoUrl && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-indigo-600 dark:text-indigo-400 shrink-0">
                            <Video className="w-3 h-3" />
                            Video
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 pl-6">No lessons in this module yet.</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal (Unpublish / Delete Course) */}
      {confirmType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div
                className={`flex items-center gap-2.5 ${
                  confirmType === 'unpublish'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                <AlertCircle className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {confirmType === 'unpublish' ? 'Unpublish Course?' : 'Delete Course?'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmType(null)}
                disabled={actionLoading}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {confirmType === 'unpublish' ? (
                <>
                  Are you sure you want to unpublish{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    "{course.title}"
                  </span>
                  ? It will be hidden from the public catalog and new students will not be able to
                  enroll.
                </>
              ) : (
                <>
                  Permanently delete{' '}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    "{course.title}"
                  </span>{' '}
                  and all of its modules, lessons, and quizzes? This cannot be undone.
                </>
              )}
            </p>

            {confirmType === 'unpublish' && stats.totalEnrolled > 0 && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                <strong>Note:</strong> {stats.totalEnrolled} enrolled{' '}
                {stats.totalEnrolled === 1 ? 'student' : 'students'} who already purchased this course
                will still have access to its content and will be notified (though new certificates
                cannot be issued while unpublished).
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmType(null)}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                disabled={actionLoading}
                className={`px-4 py-2 text-xs font-semibold rounded-xl text-white transition cursor-pointer disabled:opacity-60 ${
                  confirmType === 'unpublish'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {actionLoading
                  ? 'Processing...'
                  : confirmType === 'unpublish'
                  ? 'Confirm Unpublish'
                  : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ManageCourse;