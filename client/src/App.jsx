import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import GuestRoute from './components/GuestRoute.jsx';
import Courses from './pages/Courses.jsx';
import CourseDetail from './pages/CourseDetail.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Profile from './pages/Profile.jsx';
import InstructorProfile from './pages/InstructorProfile.jsx';
import InstructorRoute from './components/InstructorRoute.jsx';
import InstructorLayout from './components/InstructorLayout.jsx';
import InstructorDashboard from './pages/InstructorDashboard.jsx';
import CreateCourse from './pages/CreateCourse.jsx';
import ManageCourse from './pages/ManageCourse.jsx';
import EditCourse from './pages/EditCourse.jsx';


// Temporary placeholders
const Placeholder = ({ title }) => (
  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8">
    <h1 className="text-xl font-bold text-slate-900 dark:text-white">{title}</h1>
    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Coming in Step 3.</p>
  </div>
);

function App() {
	return (
		<Router>
			<div className='min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans antialiased transition-colors duration-200'>
				<Navbar />
				<main>
					<Routes>
						<Route path="/" element={<Navigate to="/courses" replace />} />
						
						<Route path='/instructors/:id' element={<InstructorProfile />} />
						
						{/* Live course catalog route */}
						<Route path="/courses" element={<Courses />} />

						{/* Course detail / Learning player route */}
						<Route path='/courses/:id' element={<CourseDetail />} />

						{/* Authenticated-only routes (all roles) */}
						<Route element={<ProtectedRoute />}>
							<Route path='/profile' element={<Profile />} />
						</Route>

						{/* Instructor-only nested sidebar layout routes */}
						<Route element={<InstructorRoute />}>
							<Route path='/instructor' element={<InstructorLayout />}>
								<Route index element={<Navigate to="dashboard" replace />} />
								<Route path='dashboard' element={<InstructorDashboard />} />
								<Route path='courses/new' element={<CreateCourse />} />
								<Route path='courses/:id' element={<ManageCourse />} />
								<Route path='courses/:id/edit' element={<EditCourse />} />
								<Route path="earnings" element={<Placeholder title="Earnings & Withdrawals" />} />
								<Route path="profile" element={<Profile />} />
							</Route>
						</Route>

						{/* Guest-only routes: Authenticated users will be redirected to /courses */}
						<Route element={<GuestRoute />}>
							<Route path="/login" element={<Login />} />
							<Route path="/register" element={<Register />} />
						</Route>
						<Route path="*" element={<Navigate to="/courses" replace />} />
					</Routes>
				</main>
			</div>
		</Router>
	);
}

export default App;
