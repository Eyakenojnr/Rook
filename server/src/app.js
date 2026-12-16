import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import authRoutes from './routes/auth.routes.js';
import courseRoutes from './routes/course.routes.js';
import curriculumRoutes from './routes/curriculum.routes.js';
import progressRoutes from './routes/progress.routes.js';
import quizRoutes from './routes/quiz.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import userRoutes from './routes/user.routes.js';
import AppError from './utils/appError.js';
import notificationRoutes from './routes/notification.routes.js';


const app = express();

// Global Middlewares
app.use(cors());
app.use(morgan('dev'));  // HTTP request logger
app.use(express.json());  // Parse incoming JSON request bodies
app.use(express.urlencoded({ extended: true }));  // Parse incoming URL-encoded form data

// Health check route
app.get('/health', (req, res) => {
    res.status(200).json({
        status: 'success',
        message: 'Rook LMS API is running and healthy.',
        timestamp: new Date().toISOString(),
    });
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/courses', courseRoutes);
app.use('/api/v1', curriculumRoutes);
app.use('/api/v1', progressRoutes);
app.use('/api/v1', quizRoutes);
app.use('/api/v1', paymentRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/notifications', notificationRoutes);

// 404 Route handler (runs if no route match the request)
app.use((req, res, next) => {
    next(new AppError(`Route not found - ${req.originalUrl}`, 404));
});

// Global Error Handling middleware
app.use((err, req, res, next) => {
    // Use custom statusCode if present, otherwise default to 500 (Internal Server Error)
    const statusCode = err.statusCode || 500;

    res.status(statusCode).json({
        status: statusCode >= 500 ? 'error' : 'fail',  // 500 = system 'error', 400s = client 'fail'
        message: err.message || 'Internal Server Error',
        stack: process.env.NODE_ENV === 'production' ? null : err.stack,  // Never leak stack traces to the public in prod.
    });
});

export default app;
