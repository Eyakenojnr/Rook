import { Router } from 'express';
import * as curriculumController from '../controllers/curriculum.controller.js';
import { protect } from '../middlewares/auth.middleware.js';
import { restrictTo } from '../middlewares/role.middleware.js';

const router = Router();

/**
 * @route   POST /api/v1/courses/:courseId/modules
 * @desc    Create a new module inside a course
 * @access  Private (Instructor who owns this course only)
 */
router.post(
    '/courses/:courseId/modules',
    protect,
    restrictTo('INSTRUCTOR'),
    curriculumController.createModule
);

/**
 * @route   POST /api/v1/modules/:moduleId/lessons
 * @desc    Create a new lesson inside a module
 * @access  Private (Instructor who owns the parent course only)
 */
router.post(
    '/modules/:moduleId/lessons',
    protect,
    restrictTo('INSTRUCTOR'),
    curriculumController.createLesson
);

/**
 * @route   PUT /api/v1/lessons/:lessonId
 * @desc    Update an existing lesson's title, content, or videoUrl
 * @access  Private (Course Owner Instructor only)
 */
router.put(
    '/lessons/:lessonId',
    protect,
    restrictTo('INSTRUCTOR'),
    curriculumController.updateLesson
);

router.put(
    '/modules/:moduleId',
    protect,
    restrictTo('INSTRUCTOR'),
    curriculumController.updateModule
);

router.delete(
    '/modules/:moduleId',
    protect,
    restrictTo('INSTRUCTOR'),
    curriculumController.deleteModule
);

router.patch(
    '/courses/:courseId/modules/reorder',
    protect,
    restrictTo('INSTRUCTOR'),
    curriculumController.reorderModules
);

router.delete(
    '/lessons/:lessonId',
    protect,
    restrictTo('INSTRUCTOR'),
    curriculumController.deleteLesson
);

router.patch(
    '/modules/:moduleId/lessons/reorder',
    protect,
    restrictTo('INSTRUCTOR'),
    curriculumController.reorderLessons
);

export default router;
