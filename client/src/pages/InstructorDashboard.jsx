import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api.js';
import RookIcon from '../components/RookIcon.jsx';
import { formatCurrency } from '../utils/formatters.js';
import {
  PlusCircle,
  Users,
  Layers,
  AlertCircle,
  RefreshCw,
  BookOpen,
  Search,
  X,
} from 'lucide-react';


const InstructorDashboard = () => {
  const [courses, setCourses] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'published' | 'draft'
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchMyCourses = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await api.get('/courses/instructor/my-courses');
      setCourses(response.data.data.courses || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load your courses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMyCourses();
  }, [fetchMyCourses]);

  // Filter by search query first
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const searchedCourses = courses.filter((course) => {
    if (!normalizedQuery) return true;
    return (
      course.title.toLowerCase().includes(normalizedQuery) ||
      course.description.toLowerCase().includes(normalizedQuery)
    );
  });

	// Calculate tab counts and active tab list from search results
	const publishedCourses = searchedCourses.filter((c) => c.isPublished);
  const draftCourses = searchedCourses.filter((c) => !c.isPublished);

	const displayedCourses =
		filter === 'published'
			? publishedCourses
			: filter === 'draft'
			? draftCourses
			: searchedCourses;

  return (
    <div className="space-y-6">
      {/* Header Row with Search Field */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Instructor Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manage your created courses, track drafts, and inspect enrollments
          </p>
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-72 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search your courses..."
            className="w-full pl-9 pr-8 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-indigo-400 transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      {!loading && !error && courses.length > 0 && (
        <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              filter === 'all'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            All ({searchedCourses.length})
          </button>
          <button
            onClick={() => setFilter('published')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              filter === 'published'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Published ({publishedCourses.length})
          </button>
          <button
            onClick={() => setFilter('draft')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              filter === 'draft'
                ? 'bg-amber-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Drafts ({draftCourses.length})
          </button>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl text-rose-700 dark:text-rose-300 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={fetchMyCourses}
            className="flex items-center gap-1 font-medium hover:underline text-xs shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeletons */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(3)].map((_, i) => (
            <div
              key={i}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 animate-pulse space-y-4"
            >
              <div className="h-40 bg-slate-100 dark:bg-slate-800 rounded-lg" />
              <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded w-3/4" />
              <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-full" />
              <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : displayedCourses.length === 0 ? (
        /* Empty State */
        <div className="text-center py-16 px-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
          <BookOpen className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-200">
            {courses.length === 0
              ? 'No courses created yet'
              : searchQuery
              ? `No courses match "${searchQuery}"`
              : `No ${filter} courses`}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1">
            {courses.length === 0
              ? 'Start building your curriculum by creating your first course draft.'
              : searchQuery
              ? 'Try a different keyword or clear the search filter.'
              : 'Switch filters or create a new course.'}
          </p>
          {courses.length === 0 ? (
            <Link
              to="/instructor/courses/new"
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Create First Course</span>
            </Link>
          ) : (
            searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="mt-4 px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg transition cursor-pointer"
              >
                Clear Search
              </button>
            )
          )}
        </div>
      ) : (
        /* Courses Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {displayedCourses.map((course) => (
            <div
              key={course.id}
              className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition flex flex-col justify-between"
            >
              <div>
                {/* Thumbnail Header */}
                <div className="relative h-40 bg-gradient-to-br from-indigo-500/10 via-slate-100 to-indigo-500/5 dark:from-slate-800 dark:to-slate-900 flex items-center justify-center border-b border-slate-100 dark:border-slate-800 overflow-hidden">
                  {course.thumbnailUrl ? (
                    <img
                      src={course.thumbnailUrl}
                      alt={course.title}
                      className="w-full h-full object-cover group-hover:scale-102 transition duration-300"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1.5 text-slate-400 dark:text-slate-500">
                      <RookIcon className="w-9 h-9 stroke-[1.5]" />
                      <span className="text-[11px] font-medium tracking-wider uppercase">
                        No Thumbnail
                      </span>
                    </div>
                  )}

                  {/* Publication Status Badge (Top Left) */}
                  <span
                    className={`absolute top-3 left-3 px-2.5 py-0.5 text-[11px] font-semibold rounded-md border backdrop-blur-xs ${
                      course.isPublished
                        ? 'bg-emerald-50/90 text-emerald-700 border-emerald-200 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-800'
                        : 'bg-amber-50/90 text-amber-700 border-amber-200 dark:bg-amber-950/80 dark:text-amber-300 dark:border-amber-800'
                    }`}
                  >
                    {course.isPublished ? 'Published' : 'Draft'}
                  </span>

                  {/* Price Badge (Top Right) */}
                  <span className="absolute top-3 right-3 px-2.5 py-0.5 text-xs font-semibold rounded-md bg-white/90 dark:bg-slate-900/90 text-slate-900 dark:text-white border border-slate-200/50 dark:border-slate-700/50">
                    {formatCurrency(course.price, { zeroAsFree: true })}
                  </span>
                </div>

                {/* Metadata */}
                <div className="p-5">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition line-clamp-1">
                    {course.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                    {course.description}
                  </p>
                </div>
              </div>

              {/* Card Footer */}
              <div className="px-5 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1" title="Enrolled students">
                    <Users className="w-3.5 h-3.5" />
                    {course._count?.enrollments ?? 0}
                  </span>
                  <span className="inline-flex items-center gap-1" title="Modules">
                    <Layers className="w-3.5 h-3.5" />
                    {course._count?.modules ?? 0}
                  </span>
                </div>

                <Link
                  to={`/instructor/courses/${course.id}`}
                  className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Manage Course &rarr;
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default InstructorDashboard;