import jwt from 'jsonwebtoken';
import * as courseService from '../services/course.service.js';
import { db } from '../config/db.js';
import AppError from '../utils/appError.js';


// Handle HTTP requests to fetch all published courses (Paginated & Filtered)
export const getCourses = async (req, res, next) => {
    try {
        const { page = 1, limit = 10, search = '' } = req.query;
        const result = await courseService.getCourses(page, limit, search);

        res.status(200).json({
            status: 'success',
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Handle HTTP requests to fetch a course syllabus.
 * Implements Syllabus Protection to hide lesson video URLs from non-enrolled users.
 */
export const getCourseById = async (req, res, next) => {
    try {
        const { id } = req.params;

        const course = await courseService.getCourseById(id);
        if (!course) {
            throw new AppError('Course not found.', 404);
        }

        let isAuthorizedToViewContent = false;
        let isOwnerInstructor = false;

        if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
            try {
                const token = req.headers.authorization.split(' ')[1];
                const decoded = jwt.verify(token, process.env.JWT_SECRET);

                // Check if the user is the Instructor of this course
                if (decoded.id === course.instructor.id) {
                    isOwnerInstructor = true;
                    isAuthorizedToViewContent = true;
                } else {
                    // Check if the user is a student with an active enrollment in this course
                    const enrollment = await db.enrollment.findUnique({
                        where: {
                            studentId_courseId: {
                                studentId: decoded.id,
                                courseId: course.id,
                            },
                        },
                    });

                    if (enrollment) {
                        isAuthorizedToViewContent = true;
                    }
                }
            } catch (jwtError) {
                // If the token is expired/corrupt, ignore and treat the user as a public guest
                isAuthorizedToViewContent = false;
            }
        }

        // Draft/Unpublished Privacy Lock:
        //      Guests and unenrolled students cannot see unpublished courses.
        //      Owning instructors and already-enrolled students retain access.
        if (!course.isPublished && !isAuthorizedToViewContent) {
            throw new AppError('Course not found.', 404);
        }

        // Syllabus protection: Strip video URLs if the user is not authorized
        if (!isAuthorizedToViewContent) {
            course.modules.forEach((module) => {
                module.lessons.forEach((lesson) => {
                    lesson.videoUrl = null;  // Hide the protected lecture video link
                    lesson.content = null;
                });
            });
        }

        // Attach owner-only student stats; hinde internal counts from non-owners
        if (isOwnerInstructor) {
            const totalLessons = course.modules.reduce((sum, m) => sum + m.lessons.length, 0);
            course.studentStats = await courseService.getCourseStudentStats(
                course.id,
                totalLessons,
                course._count?.enrollments || 0
            );
        } else {
            delete course._count;
        }

        res.status(200).json({
            status: 'success',
            data: { course },
        });
    } catch (error) {
        next(error);
    }
};

// Handle HTTP requests to create a new course draft
export const createCourse = async (req, res, next) => {
    try {
        const { title, description, price, thumbnailUrl } = req.body;

        if (!title || !description) {
            throw new AppError('Course title and description are required.', 422);
        }

        if (title.length < 5) {
            throw new AppError('Course title must be at least 5 characters long.', 422);
        }

        // Extract instructor ID & Delegate to service layer
        const instructorId = req.user.id;
        const newCourse = await courseService.createCourse(
            instructorId,
            title,
            description,
            price,
            thumbnailUrl
        );

        res.status(201).json({
            status: 'success',
            data: { course: newCourse },
        });
    } catch (error) {
        next(error);
    }
};

// Handle HTTP request to update an existing course
export const updateCourse = async (req, res, next) => {
    try {
        const { id } = req.params;
        const instructorId = req.user.id;  // Enforced by auth middleware
        const updatedCourse = await courseService.updateCourse(id, instructorId, req.body);

        res.status(200).json({
            status: 'success',
            data: { course: updatedCourse },
        });
    } catch (error) {
        next(error);
    }
};


/**
 * Handles HTTP requests to toggle course publication status (Draft <-> Published).
 * Access: Private (Course owner Instructor only)
 */
export const togglePublishedCourse = async (req, res, next) => {
    try {
        const { id } = req.params;
        const instructorId = req.user.id;

        const course = await courseService.togglePublishCourse(id, instructorId);

        res.status(200).json({
            status: 'success',
            data: { course },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Handles HTTP requests to upload a course thumbnail image.
 * Access: Private (Course Owner Instructor only).
 */
export const uploadCourseThumbnail = async (req, res, next) => {
    try {
        const { id } = req.params;
        const instructorId = req.user.id;

        // Fail-early validation: ensures Multer processes a file
        if (!req.file || !req.file.buffer) {
            throw new AppError("Please select an image file to upload as thumbnail.", 400);
        }

        // Delegate to service layer
        const course = await courseService.uploadCourseThumbnail(
            id,
            instructorId,
            req.file.buffer
        );

        res.status(200).json({
            status: 'success',
            data: { course },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Handles fetching all courses (drafts and published) owned by the logged-in instructor.
 */
export const getInstructorCourses = async (req, res, next) => {
    try {
        const courses = await courseService.getInstructorCourses(req.user.id);

        res.status(200).json({
            status: 'success',
            data: { courses },
        });
    } catch (error) {
        next(error);
    }
};

export const deleteCourse = async (req, res, next) => {
    try {
        const result = await courseService.deleteCourse(req.params.id, req.user.id);
        res.status(200).json({ status: 'success', data: result });
    } catch (error) {
        next(error);
    }
};

export const saveFullCourse = async (req, res, next) => {
    try {
        const course = await courseService.saveFullCourse(
            req.params.id,
            req.user.id,
            req.body
        );

        res.status(200).json({
            status: 'success',
            data: { course },
        });
    } catch (error) {
        next(error);
    }
};