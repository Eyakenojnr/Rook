import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import api from '../services/api.js';
import { formatName, getAvatarInitials } from '../utils/formatters.js';
import RookIcon from '../components/RookIcon.jsx';
import { Calendar, BookOpen, AlertCircle, ArrowLeft } from 'lucide-react';


const InstructorProfile = () => {
  const { id } = useParams();
  const [instructor, setInstructor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchInstructor = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await api.get(`/users/instructors/${id}`);
        setInstructor(response.data.data.instructor);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load instructor profile.');
      } finally {
        setLoading(false);
      }
    };
    fetchInstructor();
  }, [id]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center text-slate-500 animate-pulse">
        <div className="w-20 h-20 bg-slate-200 dark:bg-slate-800 rounded-full mx-auto mb-4" />
        <div className="h-6 bg-slate-200 dark:bg-slate-800 rounded w-48 mx-auto" />
      </div>
    );
  }

  if (error || !instructor) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center">
        <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-2" />
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Instructor Not Found</h2>
        <Link to="/courses" className="text-indigo-600 dark:text-indigo-400 mt-3 inline-block text-sm">
          &larr; Back to Courses
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="mb-6">
        <Link
          to="/courses"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Courses
        </Link>
      </div>

      {/* Instructor Banner Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 mb-10 shadow-xs flex items-center gap-5">
        <div className="w-20 h-20 rounded-full bg-indigo-600 dark:bg-indigo-500 text-white font-bold flex items-center justify-center text-2xl shadow-sm">
          {getAvatarInitials(instructor.name)}
        </div>
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {formatName(instructor.name)}
            </h1>
            <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              Instructor
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 mt-2">
            <span className="flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              Instructor since {new Date(instructor.createdAt).toLocaleDateString()}
            </span>
            <span className="flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5" />
              {instructor.courses.length} Published {instructor.courses.length === 1 ? 'Course' : 'Courses'}
            </span>
          </div>
        </div>
      </div>

      {/* Published Courses Grid */}
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-6">
          Courses Taught by {formatName(instructor.name)}
        </h2>

        {instructor.courses.length === 0 ? (
          <p className="text-sm text-slate-400">This instructor has no published courses at this time.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {instructor.courses.map((course) => (
              <div
                key={course.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="h-36 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                    {course.thumbnailUrl ? (
                      <img src={course.thumbnailUrl} alt={course.title} className="w-full h-full object-cover" />
                    ) : (
                      <RookIcon className="w-8 h-8 text-slate-400" />
                    )}
                  </div>
                  <div className="p-4">
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">
                      {course.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {course.description}
                    </p>
                  </div>
                </div>
                <div className="p-4 pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {Number(course.price) === 0 ? 'Free' : `$${Number(course.price).toFixed(2)}`}
                  </span>
                  <Link
                    to={`/courses/${course.id}`}
                    className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                  >
                    View Course &rarr;
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default InstructorProfile;