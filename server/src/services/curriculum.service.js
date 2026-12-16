import { db } from '../config/db.js';
import AppError from '../utils/appError.js';
import { notifyEnrolledStudents } from './notification.service.js';


/**
 * Create a new module within a course.
 * Enforces course ownership verification before insertion.
 */
export const createModule = async (courseId, instructorId, title, orderIndex) => {
    // Fetch the target course to verify existence and ownership
    const course = await db.course.findUnique({
        where: { id: parseInt(courseId) },
        select: { id: true, title: true, instructorId: true, isPublished: true },
    });

    if (!course) {
        throw new AppError('Course not found.', 404);
    }

    // Strict ownership check
    if (course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own this course.', 403);
    }

    const newModule = await db.module.create({
        data: {
            courseId: parseInt(courseId),
            title,
            orderIndex: parseInt(orderIndex),
        },
    });

    // Notify enrolled students if course is live
    if (course.isPublished) {
        await notifyEnrolledStudents(
            course.id,
            'New Module Added',
            `A new module "${title} was added to "${course.title}".`
        );
    }

    return newModule;
};

/**
 * Create a new lesson inside a module.
 * Enforces deep course ownership verification.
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
                    isPublished: true,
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

    const newLesson = await db.lesson.create({
        data: {
            moduleId: parseInt(moduleId),
            title,
            content,
            videoUrl,
            orderIndex: parseInt(orderIndex),
        },
    });

    // Notify enrolled students if course is live
    if (targetModule.course.isPublished) {
        await notifyEnrolledStudents(
            targetModule.course.id,
            'New Lesson Added',
            `A new lesson "${title}" was added to "${targetModule.course.title}".`
        );
    }

    return newLesson;
};