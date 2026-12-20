import { db } from '../config/db.js';
import AppError from '../utils/appError.js';
import { notifyEnrolledStudents } from './notification.service.js';


/**
 * Create a new module within a course.
 * Locked once at least one student has enrolled.
 */
export const createModule = async (courseId, instructorId, title, orderIndex) => {
    const course = await db.course.findUnique({
        where: { id: parseInt(courseId) },
        select: {
            id: true,
            title: true,
            instructorId: true,
            _count: {
                select: { enrollments: true },
            }
        },
    });

    if (!course) {
        throw new AppError('Course not found.', 404);
    }

    // Strict ownership check
    if (course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own this course.', 403);
    }

    // Structural Lock: Prevent changing syllabus structure after students enroll
    if (course._count.enrollments > 0) {
        throw new AppError(
            "Cannot add modules after students have enrolled in this course. You can only edit existing course and lesson content.",
            400
        );
    }

    return await db.module.create({
        data: {
            courseId: parseInt(courseId),
            title,
            orderIndex: parseInt(orderIndex),
        },
    });
};

/**
 * Create a new lesson inside a module.
 * Locked once at least one student has enrolled in the parent course.
 */
export const createLesson = async (moduleId, instructorId, lessonData) => {
    const { title, content, videoUrl, orderIndex } = lessonData;

    // Fetch the module and its parent course's owner ID in a single DB roundtrip
    const targetModule = await db.module.findUnique({
        where: { id: parseInt(moduleId) },
        include: {
            course: {
                select: {
                    id: true,
                    title: true,
                    instructorId: true,
                    _count: {
                        select: { enrollments: true },
                    },
                },
            },
        },
    });

    if (!targetModule) {
        throw new AppError('Module not found.', 404);
    }

    // Verify that the instructor requesting the write owns the parent course of this module
    if (targetModule.course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own the parent course of this module.', 403);
    }

    // Structural Lock: Prevent changing syllabus structure after students enroll
    if (targetModule.course._count.enrollments > 0) {
        throw new AppError(
            'Cannot add lessons after students have enrolled in this course. You can only edit existing lesson content.',
            400
        );
    }

    return await db.lesson.create({
        data: {
            moduleId: parseInt(moduleId),
            title,
            content,
            videoUrl,
            orderIndex: parseInt(orderIndex),
        },
    });
};

/**
 * Updates an existing lesson's content fields (title, content, videourl).
 * Allowed even after students enroll; notifies enrolled students if course is published.
 */
export const updateLesson = async (lessonId, instructorId, updateData) => {
    const parsedLessonId = parseInt(lessonId);
    if (isNaN(parsedLessonId)) {
        throw new AppError('Invalid lesson ID.', 400);
    }

    const lesson = await db.lesson.findUnique({
        where: { id: parsedLessonId },
        include: {
            module: {
                select: {
                    course: {
                        select: {
                            id: true,
                            title: true,
                            instructorId: true,
                            isPublished: true,
                        }
                    }
                }
            }
        }
    });

    if (!lesson) {
        throw new AppError('Lesson not found.', 404);
    }

    if (lesson.module.course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own the parent course of this lesson.', 403);
    }

    // Mass-assignment protection: only allow editing content fields, never structure/order
    const allowedUpdates = {};
    if (updateData.title !== undefined) {
        if (typeof updateData.title !== 'string' || updateData.title.trim().length < 2) {
            throw new AppError('Lesson title must be at least 2 characters long.', 422);
        }
        allowedUpdates.title = updateData.title.trim();
    }
    if (updateData.content !== undefined) {
        allowedUpdates.content = updateData.content ? String(updateData.content).trim() : null;
    }
    if (updateData.videoUrl !== undefined) {
        allowedUpdates.videoUrl = updateData.videoUrl ? String(updateData).trim() : null;
    }

    if (Object.keys(allowedUpdates).length === 0) {
        throw new AppError('No valid fields provided for update.', 422);
    }

    const updatedLesson = await db.lesson.update({
        where: { id: parsedLessonId },
        data: allowedUpdates,
    });

    if (lesson.module.course.isPublished) {
        await notifyEnrolledStudents(
            lesson.module.course.id,
            'Lesson Updated',
            `The instructor updated "${updateLesson.title}" in "${lesson.module.course.title}".`
        );
    }

    return updatedLesson;
}