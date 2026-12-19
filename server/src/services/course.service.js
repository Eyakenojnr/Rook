import AppError from '../utils/appError.js';
import { db } from '../config/db.js';
import { uploadBufferToCloudinary } from '../utils/cloudinaryUploader.js';
import { notifyEnrolledStudents } from './notification.service.js';


/**
 * Fetches a paginated list of published courses
 * Supports search filtering on course
 */
export const getCourses = async (page=1, limit=10, search='') => {
    const skip = (page - 1) * limit;

    const queryConditions = {
        isPublished: true,  // Only browse publicly published courses
    };

    if (search) {
        queryConditions.title = {
            contains: search,
            mode: 'insensitive',  // Implement PostgreSQL-specific case-insensitive search
        };
    }

    // Run data fetch and the total count concurrently (execute parallel queries for performance)
    const [courses, totalCourses] = await Promise.all([
        db.course.findMany({
            where: queryConditions,
            skip: parseInt(skip),
            take: parseInt(limit),
            select: {
                id: true,
                title: true,
                description: true,
                price: true,
                thumbnailUrl: true,
                instructor: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
            },
            orderBy: { createdAt: 'desc' },  // Newest courses first
        }),
        db.course.count({ where: queryConditions }),
    ]);

    const totalPages = Math.ceil(totalCourses / limit);

    return {
        courses,
        pagination: {
            page: parseInt(page),
            limit: parseInt(limit),
            totalCourses,
            totalPages,
        },
    };
};

// Fetch a single course and its complete, sorted modules and lessons syllabus
export const getCourseById = async (id) => {
    return await db.course.findUnique({
        where: { id: parseInt(id) },
        select: {
            id: true,
            title: true,
            description: true,
            price: true,
            isPublished: true,
            thumbnailUrl: true,
            _count: {
                select: { enrollments: true },
            },
            instructor: {
                select: {
                    id: true,
                    name: true,
                },
            },
            modules: {
                orderBy: { orderIndex: 'asc' },  // Ensures modules are sorted chronologically
                select: {
                    id: true,
                    title: true,
                    orderIndex: true,
                    lessons: {
                        orderBy: { orderIndex: 'asc' },  // Ensure lessons are sorted chronologically
                        select: {
                            id: true,
                            title: true,
                            content: true,
                            orderIndex: true,
                            videoUrl: true,  // Handled/filtered in the controller based on authorization
                        },
                    },
                },
            },
        },
    });
};

// Create a new course draft
export const createCourse = async (instructorId, title, description, price, thumbnailUrl) => {
    return await db.course.create({
        data: {
            instructorId,
            title,
            description,
            price: price ? parseFloat(price): 0.0,
            thumbnailUrl,
        },
    });
};

/**
 * Updates an existing course.
 * Enforces ownership authorization checks before modifying data
 */
export const updateCourse = async (courseId, instructorId, updateData) => {
    const course = await db.course.findUnique({ where: { id: parseInt(courseId) } });

    if (!course) {
        throw new AppError('Course not found.', 404);
    }

    // Strict ownership check: prevents Instructor A from editing Intructor B's course
    if (course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own this course.', 403);
    }

    // Mass-assignment protection: only allow updating metadata fields
    const allowedUpdates = {};
    if (updateData.title !== undefined) {
        if (updateData.title.trim().length < 5) {
            throw new AppError('Course title must be at least 5 characters long.', 422);
        }
        allowedUpdates.title = updateData.title.trim();
    }
    if (updateData.description !== undefined) {
        if (updateData.description.trim().length < 20) {
            throw new AppError('Course description must be at least 20 characters long.', 422);
        }
        allowedUpdates.description = updateData.description.trim();
    }
    if (updateData.price !== undefined) {
        const parsedPrice = parseFloat(updateData.price);
        if (isNaN(parsedPrice) || parsedPrice < 0) {
            throw new AppError('Course price must be 0 or a positive number.', 422);
        }
        allowedUpdates.price = parsedPrice;
    }

    const updatedCourse = await db.course.update({
        where: { id: parseInt(courseId) },
        data: allowedUpdates,
    });

    // Notify enrolled students only if the course is already published
    if (updatedCourse.isPublished) {
        await notifyEnrolledStudents(
            updatedCourse.id,
            'Course Updated',
            `The instructor updated details for "${updatedCourse.title}".`
        );
    }

    return updateCourse;
};

/**
 * Toggles a course between Draft and Published states.
 * Enforces ownership and content completeness (must have at least 1 module with lessons)
 */
export const togglePublishCourse = async (courseId, instructorId) => {
    // Fetch course with modules and lessons to verify ownership & readiness
    const course = await db.course.findUnique({
        where: { id: parseInt(courseId) },
        include: {
            modules: {
                include: {
                    lessons: {
                        select: { id: true },
                    },
                },
            },
        },
    });

    if (!course) {
        throw new AppError('Course not found.', 404);
    }

    // Ownership check
    if (course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own this course.', 403);
    }

    // Business Rule Validation: If publishing (moving from false -> true), verify course has content
    const willPublish = !course.isPublished;

    if (willPublish) {
        const totalModules = course.modules.length;
        const totalLessons = course.modules.reduce((sum, mod) => sum + mod.lessons.length, 0);

        if (totalLessons === 0 || totalModules === 0) {
            throw new AppError(
                "Cannot publish an empty course. Add at least one module and one lesson before publishing.",
                400
            );
        }
    }

    // Toggle the publication state
    const updatedCourse = await db.course.update({
        where: { id: parseInt(courseId) },
        data: {
            isPublished: willPublish,
        },
        select: {
            id: true,
            title: true,
            isPublished: true,
            updatedAt: true,
        },
    });

    if (!willPublish) {
        await notifyEnrolledStudents(
            updatedCourse.id,
            'Course Unpublished',
            `"${updatedCourse.title}" has been unpublished by the Instructor. You still have access to its lessons, though certificates are paused while course is unpublished.`
        );
    }

    return updatedCourse;
};

/**
 * Uploads a course thumbnail image to Cloudinary and updates the database record.
 * Enforces course ownership and applies automatic 16:9 resizing.
 */
export const uploadCourseThumbnail = async (courseId, instructorId, fileBuffer) =>{
    // Fetch course to verify existence and ownership
    const course = await db.course.findUnique({
        where: { id: parseInt(courseId) },
    });

    if (!course) {
        throw new AppError('Course not found.', 404);
    }

    if (course.instructorId !== instructorId) {
        throw new AppError('Access denied. You not own this course.', 403);
    }

    // Stream buffer to Cloudinary with automatic 16:9 cropping and optimization
    const thumbnailUrl = await uploadBufferToCloudinary(fileBuffer, {
        folder: 'rook_lms/thumbnails',
        transformation: [
            { width: 1280, height: 720, crop: 'fill', gravity: 'auto' },
            { fetch_format: 'auto', quality: 'auto' },
        ],
    });

    // Update course record with the permanent Cloudinary HTTPS URL
    return await db.course.update({
        where: { id: parseInt(courseId) },
        data: { thumbnailUrl },
        select: {
            id: true,
            title: true,
            thumbnailUrl: true,
            updatedAt: true,
        },
    });
};

/**
 * Fetches all courses (drafts and published) owned by a specific instructor.
 */
export const getInstructorCourses = async (instructorId) => {
    return await db.course.findMany({
        where: { instructorId },
        select: {
            id: true,
            title: true,
            description: true,
            price: true,
            isPublished: true,
            thumbnailUrl: true,
            createdAt: true,
            updatedAt: true,
            _count: {
                select: {
                    enrollments: true,
                    modules: true,
                },
            },
        },
        orderBy: { createdAt: 'desc' },
    });
};