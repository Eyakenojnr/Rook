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
                select: {
                    enrollments: true,
                    payments: true,
                },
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

/**
 * Permanently delete a course only if it has zero enrollments and zero payment records.
 */
export const deleteCourse = async (courseId, instructorId) => {
    const parsedCourseId = parseInt(courseId);
    if (isNaN(parsedCourseId)) {
        throw new AppError('Invalid course ID.', 400);
    }

    const course = await db.course.findUnique({
        where: { id: parsedCourseId },
        select: {
            id: true,
            instructorId: true,
            _count: {
                select: {
                    enrollments: true,
                    payments: true,
                },
            },
        },
    });

    if (!course) {
        throw new AppError('Course not found.', 404);
    }

    if (course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own this course.', 403);
    }

    if (course._count.payments > 0) {
        throw new AppError(
            'Cannot delete a course that has payment records attached. Unpublish it instead.',
            400
        );
    }

    if (course._count.enrollments > 0) {
       throw new AppError(
         'Cannot delete a course with enrolled students. Unpublish it instead.',
         400
       );
     }

    await db.course.delete({ where: { id: parsedCourseId } });

    return { message: "Course deleted successfully." };
};

/**
 * Computes owner-only enrollment progress metrics using a single GROUP BY query.
 * Counts lesson_progress rather than certificates so completions on unpublished courses are accurate.
 */
export const getCourseStudentStats = async (courseId, totalLessons, totalEnrolled) => {
    if (totalEnrolled === 0) {
        return { totalEnrolled: 0, inProgressCount: 0, completedCount: 0 };
    }

    let completedCount = 0;
    if (totalLessons > 0) {
        const grouped = await db.lessonProgress.groupBy({
            by: ['enrollmentId'],
            where: {
                isCompleted: true,
                enrollment: { courseId: parseInt(courseId) },
            },
            _count: { lessonId: true },
        });

        completedCount = grouped.filter((row) => row._count.lessonId >= totalLessons).length;
    }

    return {
        totalEnrolled,
        inProgressCount: Math.max(totalEnrolled - completedCount, 0),
        completedCount,
    };
};

/**
 * Atomically saves course metadata, modules, and lessons in a single database transaction.
 * Enforces:
 * - Course ownership and anti-IDOR checks on submitted module/lesson IDs
 * - Structural lock when enrollments > 0 (no add, delete, reorder, or cross-module move)
 * - Published courses cannot be saved empty when enrollments === 0
 * - Single "Course Updated" notification if published
 */
export const saveFullCourse = async (courseId, instructorId, payload) => {
    const parsedCourseId = parseInt(courseId);
    if (isNaN(parsedCourseId)) {
        throw new AppError('Invalid course ID.', 400);
    }

    const { title, description, price, modules } = payload;

    // Fail-early validation on metadata
    if (typeof title !== 'string' || title.trim().length < 5) {
        throw new AppError('Course title must be at least 5 characters long.', 422);
    }
    if (typeof description !== 'string' || description.trim().length < 20) {
        throw new AppError('Course description must be at least 20 characters long.', 422);
    }

    const parsedPrice = parseFloat(price);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
        throw new AppError('Course price must be 0 or a positive number.', 422);
    }

    if (!Array.isArray(modules)) {
        throw new AppError('modules must be an array.', 422);
    }

    // Validate nested module and lesson fields before opening any DB transaction
    let totalSubmittedLessons = 0;
    for (const mod of modules) {
        if (typeof mod?.title !== 'string' || mod.title.trim().length < 2) {
            throw new AppError('Every module title must be at least 2 characters long.', 422);
        }
        if (!Array.isArray(mod.lessons)) {
            throw new AppError(`Module "${mod.title}" must include a lessons array.`, 422);
        }
        for (const lesson of mod.lessons) {
            if (typeof lesson?.title !== 'string' || lesson.title.trim().length < 2) {
                throw new AppError('Every lesson title must be at least 2 characters long.', 422);
            }
            totalSubmittedLessons += 1;
        }
    }

    // Load current course structure and verify ownership
    const course = await db.course.findUnique({
        where: { id: parsedCourseId },
        select: {
            id: true,
            title: true,
            description: true,
            price: true,
            instructorId: true,
            isPublished: true,
            _count: { select: { enrollments: true } },
            modules: {
                orderBy: { orderIndex: 'asc' },
                select: {
                    id: true,
                    title: true,
                    lessons: {
                        orderBy: { orderIndex: 'asc' },
                        select: {
                            id: true,
                            title: true,
                            content: true,
                            videoUrl: true,
                        },
                    },
                },
            },
        },
    });

    if (!course) {
        throw new AppError('Course not found.', 404);
    }

    if (course.instructorId !== instructorId) {
        throw new AppError('Access denied. You do not own this course.', 403);
    }

    const existingModuleIds = course.modules.map((m) => m.id);
    const existingModuleSet = new Set(existingModuleIds);
    const existingLessonToModule = new Map();
    course.modules.forEach((m) => {
        m.lessons.forEach((l) => existingLessonToModule.set(l.id, m.id));
    });

    // Anti-IDOR & duplicate ID checks on submitted IDs
    const submittedModuleIds = [];
    const submittedLessonIds = [];

    for (const mod of modules) {
        if (mod.id !== undefined && mod.id !== null) {
            const mId = parseInt(mod.id);
            if (isNaN(mId) || !existingModuleSet.has(mId)) {
                throw new AppError(`Invalid or unauthorized module ID: ${mod.id}.`, 422);
            }
            if (submittedModuleIds.includes(mId)) {
                throw new AppError(`Duplicate module ID in request: ${mId}.`, 422);
            }
            submittedModuleIds.push(mId);
        }

        for (const lesson of mod.lessons) {
            if (lesson.id !== undefined && lesson.id !== null) {
                const lId = parseInt(lesson.id);
                if (isNaN(lId) || !existingLessonToModule.has(lId)) {
                    throw new AppError(`Invalid or unauthorized lesson ID: ${lesson.id}.`, 422);
                }
                if (submittedLessonIds.includes(lId)) {
                    throw new AppError(`Duplicate lesson ID in request: ${lId}.`, 422);
                }
                submittedLessonIds.push(lId);
            }
        }
    }

    const isLocked = course._count.enrollments > 0;

    // Enforce Structural Lock when enrollments > 0
    if (isLocked) {
        const sameModuleOrder =
            submittedModuleIds.length === existingModuleIds.length &&
            modules.every((m, idx) => m.id !== undefined && m.id !== null && parseInt(m.id) === existingModuleIds[idx]);

        if (!sameModuleOrder) {
            throw new AppError(
                'Curriculum structure is locked because students are enrolled. You cannot add, remove, or reorder modules.',
                400
            );
        }

        for (let i = 0; i < course.modules.length; i++) {
            const existingLessons = course.modules[i].lessons.map((l) => l.id);
            const submittedLessons = modules[i].lessons;
            const sameLessonOrder =
                submittedLessons.length === existingLessons.length &&
                submittedLessons.every(
                    (l, idx) => l.id !== undefined && l.id !== null && parseInt(l.id) === existingLessons[idx]
                );

            if (!sameLessonOrder) {
                throw new AppError(
                    'Curriculum structure is locked because students are enrolled. You cannot add, remove, move, or reorder lessons.',
                    400
                );
            }
        }
    } else if (course.isPublished && (modules.length === 0 || totalSubmittedLessons === 0)) {
        throw new AppError(
            'Cannot leave a published course empty. Unpublish the course first or keep at least one module and one lesson.',
            400
        );
    }

    const cleanTitle = title.trim();
    const cleanDescription = description.trim();

    const beforeSnapshot = JSON.stringify({
        title: course.title,
        description: course.description,
        price: Number(course.price),
        modules: course.modules.map((m) => ({
            id: m.id,
            title: m.title,
            lessons: m.lessons.map((l) => ({
                id: l.id,
                title: l.title,
                content: l.content || null,
                videoUrl: l.videoUrl || null,
            })),
        })),
    });

    const afterSnapshot = JSON.stringify({
        title: cleanTitle,
        description: cleanDescription,
        price: parsedPrice,
        modules: modules.map((m) => ({
            id: m.id !== undefined && m.id !== null ? parseInt(m.id) : null,
            title: m.title.trim(),
            lessons: m.lessons.map((l) => ({
                id: l.id !== undefined && l.id !== null ? parseInt(l.id) : null,
                title: l.title.trim(),
                content: l.content ? String(l.content).trim() : null,
                videoUrl: l.videoUrl ? String(l.videoUrl).trim() : null,
            })),
        })),
    });

    const hasContentChanged = beforeSnapshot !== afterSnapshot;

    // Execute all writes + single notification atomically inside one transaction
    return await db.$transaction(
        async (tx) => {
            // Update course metadata (never mutates isPublished)
            await tx.course.update({
                where: { id: parsedCourseId },
                data: {
                    title: cleanTitle,
                    description: cleanDescription,
                    price: parsedPrice,
                },
            });

            // Delete removed modules & lessons (only allowed when enrollments === 0)
            if (!isLocked) {
                const modulesToDelete = existingModuleIds.filter((id) => !submittedModuleIds.includes(id));
                if (modulesToDelete.length > 0) {
                    await tx.module.deleteMany({ where: { id: { in: modulesToDelete } } });
                }

                const lessonsToDelete = Array.from(existingLessonToModule.keys()).filter(
                    (id) => !submittedLessonIds.includes(id)
                );
                if (lessonsToDelete.length > 0) {
                    await tx.lesson.deleteMany({ where: { id: { in: lessonsToDelete } } });
                }
            }

            // Place surviving modules/lessons at unique negative positions (-id)
            // Prevents PostgreSQL P2002 collisions during reordering or cross-module moves
            if (!isLocked) {
                if (submittedModuleIds.length > 0) {
                    await tx.$executeRaw`UPDATE modules SET order_index = -id WHERE course_id = ${parsedCourseId}`;
                }
                if (submittedLessonIds.length > 0) {
                    await tx.$executeRaw`
                        UPDATE lessons SET order_index = -id
                        WHERE module_id IN (SELECT id FROM modules WHERE course_id = ${parsedCourseId})
                    `;
                }
            }

            // Upsert/update modules and lessons sequentially preserving orderIndex
            for (let mIdx = 0; mIdx < modules.length; mIdx++) {
                const mod = modules[mIdx];
                const modOrder = mIdx + 1;
                let savedModuleId;

                if (mod.id !== undefined && mod.id !== null) {
                    savedModuleId = parseInt(mod.id);
                    await tx.module.update({
                        where: { id: savedModuleId },
                        data: { title: mod.title.trim(), orderIndex: modOrder },
                    });
                } else {
                    const createdMod = await tx.module.create({
                        data: {
                            courseId: parsedCourseId,
                            title: mod.title.trim(),
                            orderIndex: modOrder,
                        },
                    });
                    savedModuleId = createdMod.id;
                }

                for (let lIdx = 0; lIdx < mod.lessons.length; lIdx++) {
                    const lesson = mod.lessons[lIdx];
                    const lessonOrder = lIdx + 1;
                    const cleanContent = lesson.content ? String(lesson.content).trim() : null;
                    const cleanVideoUrl = lesson.videoUrl ? String(lesson.videoUrl).trim() : null;

                    if (lesson.id !== undefined && lesson.id !== null) {
                        await tx.lesson.update({
                            where: { id: parseInt(lesson.id) },
                            data: {
                                moduleId: savedModuleId,
                                title: lesson.title.trim(),
                                content: cleanContent,
                                videoUrl: cleanVideoUrl,
                                orderIndex: lessonOrder,
                            },
                        });
                    } else {
                        await tx.lesson.create({
                            data: {
                                moduleId: savedModuleId,
                                title: lesson.title.trim(),
                                content: cleanContent,
                                videoUrl: cleanVideoUrl,
                                orderIndex: lessonOrder,
                            },
                        });
                    }
                }
            }

            // Emit one notification if the course is published and content actually changes
            if (course.isPublished && hasContentChanged) {
                const enrollments = await tx.enrollment.findMany({
                    where: { courseId: parsedCourseId },
                    select: { studentId: true },
                });

                if (enrollments.length > 0) {
                    await tx.notification.createMany({
                        data: enrollments.map((e) => ({
                            userId: e.studentId,
                            courseId: parsedCourseId,
                            title: 'Course Updated',
                            message: `The instructor saved updates to "${cleanTitle}".`,
                        })),
                    });
                }
            }

            // Return the refreshed full course
            return await tx.course.findUnique({
                where: { id: parsedCourseId },
                select: {
                    id: true,
                    title: true,
                    description: true,
                    price: true,
                    isPublished: true,
                    thumbnailUrl: true,
                    _count: {
                        select: { enrollments: true, payments: true },
                    },
                    instructor: { select: { id: true, name: true } },
                    modules: {
                        orderBy: { orderIndex: 'asc' },
                        select: {
                            id: true,
                            title: true,
                            orderIndex: true,
                            lessons: {
                                orderBy: { orderIndex: 'asc' },
                                select: {
                                    id: true,
                                    title: true,
                                    content: true,
                                    orderIndex: true,
                                    videoUrl: true,
                                },
                            },
                        },
                    },
                },
            });
        },
        { maxWait: 5000, timeout: 10000 }
    );
};