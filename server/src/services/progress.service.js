import crypto from 'crypto';  // generate secure random verification codes
import { db } from '../config/db.js';
import AppError from '../utils/appError.js';
import { generateCertificatePDF } from '../utils/pdfGenerator.js';


// Enroll a student in a published course
export const enrollInCourse = async (studentId, courseId) => {
    const course = await db.course.findUnique({
        where: { id: parseInt(courseId) },
    });

    if (!course) {
        throw new AppError('Course not found.', 404);
    }

    if (!course.isPublished) {
        throw new AppError('Access denied. You cannot enroll in a draft course.', 403);
    }

    const existingEnrollment = await db.enrollment.findUnique({
        where: {
            studentId_courseId: {
                studentId,
                courseId: course.id,
            },
        },
    });

    if (existingEnrollment) {
        throw new AppError('You are already enrolled in this course.', 400);
    }

    // Create the enrollment
    return await db.enrollment.create({
        data: {
            studentId,
            courseId: course.id,
        },
    });
};

/**
 * Mark a lesson as complete for an enrolled student.
 * Enforces Sequential Locking: Students cannot skip ahead.
 * Triggers automated certificate generation upon reaching 100% course progress.
 */
export const completeLesson = async (studentId, lessonId) => {
    // Fetch the target lesson, its module ID, orderIndex, and parent course ID
    const lesson = await db.lesson.findUnique({
        where: { id: parseInt(lessonId) },
        include: {
            module: {
                select: { 
                    id: true,
                    orderIndex: true,
                    courseId: true,
                    course: {
                        select: {
                            id: true,
                            title: true,
                            isPublished: true,
                        },
                    }
                },
            },
        },
    });

    if (!lesson) {
        throw new AppError('Lesson not found.', 404);
    }

    const courseId = lesson.module.courseId;

    // Verify active enrollment
    const enrollment = await db.enrollment.findUnique({
        where: {
            studentId_courseId: {
                studentId,
                courseId,
            },
        },
    });

    if (!enrollment) {
        throw new AppError(
            'Access denied. You must be enrolled in this course to complete its lessons.',
            403
        );
    }

    // Cross-Module Sequential Locking Guard
    // Finds the first incomplete lesson in an earlier module OR earlier in the same module
    const firstIncompletePriorLesson = await db.lesson.findFirst({
        where: {
            OR: [
                {
                    module: {
                        courseId,
                        orderIndex: { lt: lesson.module.orderIndex },
                    },
                },
                {
                    moduleId: lesson.moduleId,
                    orderIndex: { lt: lesson.orderIndex },
                },
            ],
            progresses: {
                none: {
                    enrollmentId: enrollment.id,
                    isCompleted: true,
                },
            },
        },
        orderBy: [
            { module: { orderIndex: 'asc' } },
            { orderIndex: 'asc' },
        ],
        select: {
            id: true,
            title: true,
            module: {
                select: { title: true },
            },
        },
    });

    if (firstIncompletePriorLesson) {
        throw new AppError(
            `Access denied. You must complete the previous lesson "${firstIncompletePriorLesson.title}" in "${firstIncompletePriorLesson.module.title}" before starting this one.`,
            400
        );
    }

    // Assessment Gate Guard: Check if this lesson has a quiz attached to it
    const quiz = await db.quiz.findFirst({
        where: { lessonId: lesson.id },
    });

    // If a quiz exists and the instructor marked it as required:
    if (quiz && quiz.isRequired) {
        // Check if the student has a passing attempt recorded in the DB
        const passingAttempt = await db.quizAttempt.findFirst({
            where: {
                quizId: quiz.id,
                studentId,
                isPassed: true,
            },
        });

        if (!passingAttempt) {
            throw new AppError(
                `Access denied. You must pass the mandatory quiz "${quiz.title}" with at least ${quiz.passingScore}% before completing this lesson.`,
                400
            );
        }
    }

    // Check if this lesson has already been completed (prevent duplicate database logs)
    const existingProgress = await db.lessonProgress.findUnique({
        where: {
            enrollmentId_lessonId: {
                enrollmentId: enrollment.id,
                lessonId: lesson.id,
            },
        },
    });

    let progressRecord = existingProgress;

    if (!existingProgress) {
        // Mark the lesson complete in the database
        progressRecord = await db.lessonProgress.create({
            data: {
                enrollmentId: enrollment.id,
                lessonId: lesson.id,
                isCompleted: true,
            },
        });
    }

    const progressMetrics = await getCourseProgress(studentId, courseId);  // computes progress metrics

    // Automated certificate trigger (if 100%)
    let certificate = null;

    if (progressMetrics.progressPercentage === 100.0) {
        // Check if a certificate has already been issued for this enrollment (prevent duplicates)
        const existingCertificate = await db.certificate.findUnique({
            where: { enrollmentId: enrollment.id },
        });

        if (existingCertificate) {
            // Preserve certificates already earned before unpublishing
            certificate = existingCertificate;
        } else if (lesson.module.course.isPublished) {
            const student = await db.user.findUnique({
                where: { id: studentId },
                select: { name: true },
            });

            const certVerificationCode = crypto.randomBytes(6).toString('hex').toUpperCase();
            const certificateUrl = await generateCertificatePDF(
                student.name,
                lesson.module.course.title,
                certVerificationCode
            );

            certificate = await db.certificate.create({
                data: {
                    enrollmentId: enrollment.id,
                    certificateUrl,
                },
            });
        }
    }

    // Return the completed progress record alongside certificate metadata (if generated)
    return {
        progress: progressRecord,
        courseCompleted: progressMetrics.progressPercentage === 100.0,
        progressPercentage: progressMetrics.progressPercentage,
        certificate,
    };
};

// Calculate and retrieve the student's dynamic progress metadata for a course
export const getCourseProgress = async (studentId, courseId) => {
    // Verify active enrollment
    const enrollment = await db.enrollment.findUnique({
        where: {
            studentId_courseId: {
                studentId: parseInt(studentId),
                courseId: parseInt(courseId),
            },
        },
    });

    if (!enrollment) {
        throw new AppError('Access denied. You are not enrolled in this course.', 403);
    }

    // Execute parallel queries for aggregate calculations (Performance Optimization)
    const [totalLessons, completedRecords] = await Promise.all([
        // Count total lessons in this course
        db.lesson.count({
            where: {
                module: {
                    courseId: enrollment.courseId,
                },
            },
        }),
        // Fetch all completed lessons for this enrollment
        db.lessonProgress.findMany({
            where: {
                enrollmentId: enrollment.id,
                isCompleted: true,
            },
            select: {
                lessonId: true,
            },
        }),
    ]);

    const completedLessonsCount = completedRecords.length;
    const completedLessonIds = completedRecords.map((record) => record.lessonId);

    // Mathematically compute progress (protect against division-by-zero if course has no lessons yet)
    let progressPercentage = 0.0;
    if (totalLessons > 0) {
        const rawPercentage = (completedLessonsCount / totalLessons) * 100;
        progressPercentage = Math.round(rawPercentage * 100) / 100; // Round up to 2 decimal places
    }

    return {
        progressPercentage,
        totalLessons,
        completedLessonsCount,
        completedLessonIds,
    };
};
