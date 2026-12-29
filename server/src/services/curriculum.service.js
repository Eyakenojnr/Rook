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

    const existingPosition = await db.module.findUnique({
        where: {
            courseId_orderIndex: {
                courseId: parseInt(courseId),
                orderIndex: parseInt(orderIndex),
            },
        },
    });

    if (existingPosition) {
        throw new AppError(`A module already exists at position ${orderIndex} in this course.`, 409);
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

    const existingPosition = await db.lesson.findUnique({
        where: {
            moduleId_orderIndex: {
                moduleId: parseInt(moduleId),
                orderIndex: parseInt(orderIndex),
            },
        },
    });

    if (existingPosition) {
        throw new AppError(`A lesson already exists at position ${orderIndex} in this module.`, 409);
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
        allowedUpdates.videoUrl = updateData.videoUrl ? String(updateData.videoUrl).trim() : null;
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
            `The instructor updated "${updatedLesson.title}" in "${lesson.module.course.title}".`
        );
    }

    return updatedLesson;
}

/**
 * Validates that orderedIds is an exact permutation of existingIds (no missing, duplicate, or foreign IDs).
 */
const validateExactOrderIds = (orderedIds, existingIds, entityLabel) => {
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
        throw new AppError(`orderedIds must be a non-empty array of ${entityLabel} IDs.`, 422);
    }

    const parsedIds = orderedIds.map((id) => parseInt(id));
    if (parsedIds.some((id) => isNaN(id))) {
        throw new AppError(`All ${entityLabel} IDs in orderedIds must be valid integers.`, 422);
    }

    const uniqueInput = new Set(parsedIds);
    const existingSet = new Set(existingIds);

    if (uniqueInput.size !== parsedIds.length || parsedIds.length !== existingIds.length) {
        throw new AppError(
            `orderedIds must contain the exact set of ${entityLabel} IDs with no duplicates.`,
            422
        );
    }

    for (const id of parsedIds) {
        if (!existingSet.has(id)) {
            throw new AppError(`Invalid ${entityLabel} ID ${id} in orderedIds.`, 422);
        }
    }

    return parsedIds;
};

/**
 * Update an existing module's title. Allowed even with enrolled students; notifies if published.
 */
export const updateModule = async (moduleId, instructorId, title) => {
    const parsedModuleId = parseInt(moduleId);
    if (isNaN(parsedModuleId)) {
        throw new AppError('Invalid module ID.', 400);
    }

    if (typeof title !== 'string' || title.trim().length < 2) {
        throw new AppError('Module title must be at least 2 characters long.', 422);
    }

    const targetModule = await db.module.findUnique({
        where: { id: parsedModuleId },
        include: {
            course: {
                select: { id: true, title: true, instructorId: true, isPublished: true },
            },
        },
    });

    if (!targetModule) {
        throw new AppError('Module not found.', 404);
    }

    if (targetModule.course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own the parent course of this module.', 403);
    }

    const updatedModule = await db.module.update({
        where: { id: parsedModuleId },
        data: { title: title.trim() },
    });

    if (targetModule.course.isPublished) {
        await notifyEnrolledStudents(
            targetModule.course.id,
            'Module Updated',
            `The instructor updated module "${updatedModule.title}" in "${targetModule.course.title}".`
        );
    }

    return updatedModule;
};

/**
 * Deletes a module (and cascades its lessons) only when enrollments === 0.
 * Re-indexes remaining sibling modules atomically to 1..N.
 */
export const deleteModule = async (moduleId, instructorId) => {
    const parsedModuleId = parseInt(moduleId);
    if (isNaN(parsedModuleId)) {
        throw new AppError('Invalid module ID.', 400);
    }

    const targetModule = await db.module.findUnique({
        where: { id: parsedModuleId },
        include: {
            course: {
                select: {
                    id: true,
                    isPublished: true,
                    instructorId: true,
                    _count: { select: { enrollments: true, modules: true } },
                    modules: {
                        orderBy: { orderIndex: 'asc' },
                        select: { id: true },
                    },
                },
            },
        },
    });

    if (!targetModule) {
        throw new AppError('Module not found.', 404);
    }

    if (targetModule.course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own the parent course of this module.', 403);
    }

    if (targetModule.course._count.enrollments > 0) {
        throw new AppError(
            'Cannot delete modules after students have enrolled in this course.',
            400
        );
    }

    if (targetModule.course.isPublished && targetModule.course._count.modules <= 1) {
        throw new AppError(
            'Cannot delete the last module of a published course. Unpublish the course first.',
            400
        );
    }

    const remainingIds = targetModule.course.modules
        .filter((m) => m.id !== parsedModuleId)
        .map((m) => m.id);

    // Batch array transaction: atomic delete + compact orderIndex to 1..N
    await db.$transaction([
        db.module.delete({ where: { id: parsedModuleId } }),
        ...remainingIds.map((id) =>
            db.module.update({ where: { id }, data: { orderIndex: -id } })
        ),
        ...remainingIds.map((id, idx) =>
            db.module.update({ where: { id }, data: { orderIndex: idx + 1 } })
        ),
    ]);

    return { message: 'Module deleted successfully.' };
};

/**
 * Reorders modules within a course. Locked once students have enrolled.
 */
export const reorderModules = async (courseId, instructorId, orderedIds) => {
    const parsedCourseId = parseInt(courseId);
    if (isNaN(parsedCourseId)) {
        throw new AppError('Invalid course ID.', 400);
    }

    const course = await db.course.findUnique({
        where: { id: parsedCourseId },
        select: {
            id: true,
            instructorId: true,
            _count: { select: { enrollments: true } },
            modules: { select: { id: true } },
        },
    });

    if (!course) { 
        throw new AppError('Course not found.', 404);
    }

    if (course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own this course.', 403);
    }

    if (course._count.enrollments > 0) {
        throw new AppError(
            'Cannot reorder modules after students have enrolled in this course.',
            400
        );
    }

    const existingIds = course.modules.map((m) => m.id);
    const validOrderedIds = validateExactOrderIds(orderedIds, existingIds, 'module');

    const txResults = await db.$transaction([
        ...validOrderedIds.map((id) =>
            db.module.update({ where: { id }, data: { orderIndex: -id } })
        ),
        ...validOrderedIds.map((id, idx) =>
            db.module.update({
                where: { id },
                data: { orderIndex: idx + 1 },
                select: { id: true, title: true, orderIndex: true },
            })
        ),
    ]);

    return txResults.slice(validOrderedIds.length);
}

/**
 * Delete a lesson only when enrollments === 0.
 * Prevents deleting the last lesson of a published course; re-indexes remaining lessons in its module.
 */
export const deleteLesson = async (lessonId, instructorId) => {
    const parsedLessonId = parseInt(lessonId);
    if (isNaN(parsedLessonId)) {
        throw new AppError('Invalid lesson ID.', 400);
    }

    const lesson = await db.lesson.findUnique({
        where: { id: parsedLessonId },
        include: {
            module: {
                select: {
                    id: true,
                    lessons: {
                        orderBy: { orderIndex: 'asc' },
                        select: { id: true },
                    },
                    course: {
                        select: {
                            id: true,
                            isPublished: true,
                            instructorId: true,
                            _count: { select: { enrollments: true } },
                        },
                    },
                },
            },
        },
    });

    if (!lesson) {
        throw new AppError('Lesson not found.', 404);
    }

    if (lesson.module.course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own the parent course of this lesson.', 403);
    }

    if (lesson.module.course._count.enrollments > 0) {
        throw new AppError(
            'Cannot delete lessons after students have enrolled in this course.',
            400
        );
    }

    if (lesson.module.course.isPublished) {
        const totalCourseLessons = await db.lesson.count({
            where: { module: { courseId: lesson.module.course.id } },
        });

        if (totalCourseLessons <= 1) {
            throw new AppError(
                'Cannot delete the last lesson of a published course. Unpublish the course first.',
                400
            );
        }
    }

    const remainingIds = lesson.module.lessons
        .filter((l) => l.id !== parsedLessonId)
        .map((l) => l.id);

    await db.$transaction([
        db.lesson.delete({ where: { id: parsedLessonId } }),
        ...remainingIds.map((id) =>
            db.lesson.update({ where: { id }, data: { orderIndex: -id } })
        ),
        ...remainingIds.map((id, idx) =>
            db.lesson.update({ where: { id }, data: { orderIndex: idx + 1 } })
        ),
    ]);

    return { message: 'Lesson deleted successfully.' };
};

/**
 * Reorders lessons within a module. Locked once students have enrolled.
 */
export const reorderLessons = async (moduleId, instructorId, orderedIds) => {
    const parsedModuleId = parseInt(moduleId);
    if (isNaN(parsedModuleId)) {
        throw new AppError('Invalid module ID.', 400);
    }

    const targetModule = await db.module.findUnique({
        where: { id: parsedModuleId },
        select: {
            id: true,
            lessons: { select: { id: true } },
            course: {
                select: {
                    instructorId: true,
                    _count: { select: { enrollments: true } },
                },
            },
        },
    });

    if (!targetModule) {
        throw new AppError('Module not found.', 404);
    }

    if (targetModule.course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own the parent course of this module.', 403);
    }

    if (targetModule.course._count.enrollments > 0) {
        throw new AppError(
            'Cannot reorder lessons after students have enrolled in this course.',
            400
        );
    }

    const existingIds = targetModule.lessons.map((l) => l.id);
    const validOrderedIds = validateExactOrderIds(orderedIds, existingIds, 'lesson');

    const txResults = await db.$transaction([
        ...validOrderedIds.map((id) =>
            db.lesson.update({ where: { id }, data: { orderIndex: -id } })
        ),
        ...validOrderedIds.map((id, idx) =>
            db.lesson.update({
                where: { id },
                data: { orderIndex: idx + 1 },
                select: { id: true, title: true, orderIndex: true },
            })
        ),
    ]);

    return txResults.slice(validOrderedIds.length);
};