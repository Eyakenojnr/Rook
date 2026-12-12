import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';


/**
 * Role guard for Instructor-only routes.
 * Guests -> /login
 * Students -> /courses
 * Instructors -> renders child routes
 */
const InstructorRoute = () => {
    const { isAuthenticated, isInstructor, loading } = useAuth();

    if (loading) {
        return null;
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" replace />
    }

    if (!isInstructor) {
        return <Navigate to="/courses" replace />
    }

    return <Outlet />
};

export default InstructorRoute;